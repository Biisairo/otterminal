use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use http::{HeaderValue, StatusCode, header};
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use otter_shared_httpresp::{self as httpresp, Response};
use otter_shared_toolipc::ChatParams;
use otter_webserver_apierr as apierr;
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::Server;
use crate::chat_api::{chat_error, chat_restart};
use crate::httperr::code_fail;
use crate::multipart::{FormError, Spool, read_form};
use crate::req::Req;
use crate::tools_api::off_thread;

const FORM_SLACK: i64 = 64 << 10;
const CACHE: &str = "private, max-age=86400, immutable";

fn image_fail(code: &str) -> Response {
    let (status, wire) = chat_error(code);
    code_fail(status, wire, code)
}

impl Server {
    async fn chat_call<A: Serialize, T: DeserializeOwned>(
        &self,
        op: &str,
        args: &A,
    ) -> Result<T, Response> {
        let Some(d) = self.deps.chat_daemon.clone() else {
            return Err(chat_restart());
        };
        let p = ChatParams {
            op: op.to_owned(),
            args: RawMessage(json::marshal(args).unwrap_or_default()),
        };
        let res = match off_thread(move || {
            if d.chat_ready() {
                Some(d.chat(p))
            } else {
                None
            }
        })
        .await
        {
            Some(Some(Ok(res))) => res,
            Some(None) => return Err(chat_restart()),
            Some(Some(Err(e))) => {
                return Err(code_fail(
                    StatusCode::BAD_GATEWAY,
                    apierr::CODE_CHAT_UNREACHABLE,
                    &format!("daemon: {e}"),
                ));
            }
            None => {
                return Err(code_fail(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    apierr::CODE_INTERNAL,
                    "internal error",
                ));
            }
        };
        if let Some(e) = res.error {
            let (status, code) = chat_error(&e.code);
            return Err(code_fail(status, code, &e.message));
        }
        json::unmarshal(&res.result.0).map_err(|_| image_fail(ci::CODE_BAD))
    }

    pub(crate) async fn api_chat_image_put(&self, r: &mut Req) -> Response {
        let form = match read_form(r, ci::MAX_BYTES as i64 + FORM_SLACK).await {
            Ok(f) => f,
            Err(FormError::TooLarge) => return image_fail(ci::CODE_TOO_LARGE),
            Err(FormError::Bad) => {
                return code_fail(
                    StatusCode::BAD_REQUEST,
                    apierr::CODE_CHAT_BAD_REQUEST,
                    "no file in request",
                );
            }
        };
        let room = form.value("room");
        let thumb = form.value("thumb");
        let data = match form.file.data {
            Spool::Mem(v) => v,
            Spool::Disk(p) => match std::fs::read(&p.0) {
                Ok(v) => v,
                Err(_) => {
                    return code_fail(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        apierr::CODE_INTERNAL,
                        "read upload",
                    );
                }
            },
        };
        if let Err(e) = ci::probe(&data) {
            return image_fail(e.code());
        }
        let chunks: Vec<&[u8]> = data.chunks(ci::CHUNK).collect();
        let mut up = String::new();
        for (i, c) in chunks.iter().enumerate() {
            let last = i + 1 == chunks.len();
            let a = chatwire::ImagePutArgs {
                room: room.clone(),
                up: up.clone(),
                data: B64.encode(c),
                last,
                thumb: if last { thumb.clone() } else { String::new() },
            };
            let res: chatwire::ImagePutResult =
                match self.chat_call(chatwire::OP_IMAGE_PUT, &a).await {
                    Ok(v) => v,
                    Err(res) => return res,
                };
            if let Some(image) = res.image.filter(|_| last) {
                return crate::chat_api::raw_json(
                    StatusCode::OK,
                    &json::marshal(&image).unwrap_or_default(),
                );
            }
            up = res.up;
        }
        image_fail(ci::CODE_BAD)
    }

    pub(crate) async fn chat_image_bytes(
        &self,
        node: &str,
        id: &str,
    ) -> Result<(ci::ImageRef, Vec<u8>), Response> {
        if !ci::valid_id(id) {
            return Err(image_fail(ci::CODE_GONE));
        }
        let mut out: Vec<u8> = Vec::new();
        loop {
            let a = chatwire::ImageGetArgs {
                node: node.into(),
                id: id.into(),
                off: out.len() as u64,
            };
            let res: chatwire::ImageGetResult = self.chat_call(chatwire::OP_IMAGE_GET, &a).await?;
            let data = B64
                .decode(res.data.as_bytes())
                .map_err(|_| image_fail(ci::CODE_BAD))?;
            if res.off != out.len() as u64 || data.is_empty() || res.total > ci::MAX_BYTES as u64 {
                return Err(image_fail(ci::CODE_BAD));
            }
            out.extend_from_slice(&data);
            if out.len() as u64 >= res.total {
                return Ok((res.image, out));
            }
        }
    }

    pub(crate) async fn api_chat_image_get(&self, r: &mut Req) -> Response {
        let (image, bytes) = match self.chat_image_bytes(&r.q("node"), &r.q("id")).await {
            Ok(v) => v,
            Err(res) => return res,
        };
        let mime = if ci::MIMES.contains(&image.mime.as_str()) {
            image.mime
        } else {
            return image_fail(ci::CODE_BAD);
        };
        let mut res = http::Response::new(httpresp::full(bytes));
        let h = res.headers_mut();
        if let Ok(v) = HeaderValue::from_str(&mime) {
            h.insert(header::CONTENT_TYPE, v);
        }
        h.insert(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        );
        h.insert(header::CACHE_CONTROL, HeaderValue::from_static(CACHE));
        res
    }
}
