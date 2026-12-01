use std::sync::Arc;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use otter_shared_toolipc::ChatParams;
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::ChatDaemon;
use crate::telegram_api::TelegramHost;

const CHAT_UNAVAILABLE: &str = chatwire::CODE_DAEMON_UNAVAILABLE;

fn call<A: Serialize, T: DeserializeOwned>(
    d: &Arc<dyn ChatDaemon>,
    op: &str,
    args: &A,
) -> Result<T, String> {
    let raw = json::marshal(args).map_err(|e| e.to_string())?;
    let res = d.chat(ChatParams {
        op: op.to_owned(),
        args: RawMessage(raw),
    })?;
    if let Some(e) = res.error {
        return Err(e.code);
    }
    json::unmarshal(&res.result.0).map_err(|_| ci::CODE_BAD.to_owned())
}

impl TelegramHost {
    fn daemon(&self) -> Result<Arc<dyn ChatDaemon>, String> {
        let s = self.0.upgrade().ok_or(CHAT_UNAVAILABLE)?;
        let d = s.deps.chat_daemon.clone().ok_or(CHAT_UNAVAILABLE)?;
        if !d.chat_ready() {
            return Err(CHAT_UNAVAILABLE.to_owned());
        }
        Ok(d)
    }

    pub(crate) fn image_put(&self, room: &str, b: &[u8]) -> Result<ci::ImageRef, String> {
        let d = self.daemon()?;
        let chunks: Vec<&[u8]> = b.chunks(ci::CHUNK).collect();
        let mut up = String::new();
        for (i, c) in chunks.iter().enumerate() {
            let last = i + 1 == chunks.len();
            let a = chatwire::ImagePutArgs {
                room: room.to_owned(),
                up: up.clone(),
                data: B64.encode(c),
                last,
                thumb: String::new(),
            };
            let res: chatwire::ImagePutResult = call(&d, chatwire::OP_IMAGE_PUT, &a)?;
            if last {
                return res.image.ok_or_else(|| ci::CODE_BAD.to_owned());
            }
            up = res.up;
        }
        Err(ci::CODE_BAD.to_owned())
    }

    pub(crate) fn image_get(&self, node: &str, id: &str) -> Result<(String, Vec<u8>), String> {
        let d = self.daemon()?;
        let node = if node.is_empty() {
            let st: chatwire::State = call(&d, chatwire::OP_STATE, &json::RawMessage::default())?;
            st.me.node
        } else {
            node.to_owned()
        };
        let mut out: Vec<u8> = Vec::new();
        loop {
            let a = chatwire::ImageGetArgs {
                node: node.clone(),
                id: id.to_owned(),
                off: out.len() as u64,
            };
            let res: chatwire::ImageGetResult = call(&d, chatwire::OP_IMAGE_GET, &a)?;
            let data = B64
                .decode(res.data.as_bytes())
                .map_err(|_| ci::CODE_BAD.to_owned())?;
            if res.off != out.len() as u64 || data.is_empty() || res.total > ci::MAX_BYTES as u64 {
                return Err(ci::CODE_BAD.to_owned());
            }
            out.extend_from_slice(&data);
            if out.len() as u64 >= res.total {
                let ok = out.len() as u64 == res.total
                    && ci::MIMES.contains(&res.image.mime.as_str())
                    && ci::sha256_hex(&out) == res.image.sha256;
                return if ok {
                    Ok((res.image.mime, out))
                } else {
                    Err(ci::CODE_BAD.to_owned())
                };
            }
        }
    }
}
