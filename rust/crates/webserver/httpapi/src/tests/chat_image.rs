use std::sync::{Arc, Mutex};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use otter_shared_toolipc::{ChatParams, ChatResult};

use super::fsenv::{req, upload};
use super::support;
use crate::{ChatDaemon, Deps};

#[derive(Default)]
struct ImgDaemon {
    ops: Mutex<Vec<String>>,
    buf: Mutex<Vec<u8>>,
    stored: Mutex<Option<(ci::ImageRef, Vec<u8>)>>,
    fail: Option<&'static str>,
    sent: Mutex<Vec<chatwire::SendArgs>>,
}

fn ok<T: serde::Serialize>(v: &T) -> ChatResult {
    ChatResult {
        result: RawMessage(json::marshal(v).unwrap()),
        ..ChatResult::default()
    }
}

impl ChatDaemon for ImgDaemon {
    fn chat_ready(&self) -> bool {
        true
    }

    fn chat(&self, p: ChatParams) -> Result<ChatResult, String> {
        self.ops.lock().unwrap().push(p.op.clone());
        if let Some(code) = self.fail {
            return Ok(ChatResult {
                error: Some(chatwire::Error {
                    code: code.into(),
                    message: code.into(),
                }),
                ..ChatResult::default()
            });
        }
        Ok(match p.op.as_str() {
            chatwire::OP_IMAGE_PUT => {
                let a: chatwire::ImagePutArgs = json::unmarshal(&p.args.0).unwrap();
                self.buf.lock().unwrap().extend(B64.decode(a.data).unwrap());
                if !a.last {
                    return Ok(ok(&chatwire::ImagePutResult {
                        up: "u1".into(),
                        image: None,
                    }));
                }
                let b = std::mem::take(&mut *self.buf.lock().unwrap());
                let r = ci::make_ref(&"a".repeat(32), "n", &b, &a.thumb).unwrap();
                *self.stored.lock().unwrap() = Some((r.clone(), b));
                ok(&chatwire::ImagePutResult {
                    up: "u1".into(),
                    image: Some(r),
                })
            }
            chatwire::OP_IMAGE_GET => {
                let a: chatwire::ImageGetArgs = json::unmarshal(&p.args.0).unwrap();
                let (r, b) = self.stored.lock().unwrap().clone().unwrap();
                let off = a.off as usize;
                let end = (off + ci::CHUNK).min(b.len());
                ok(&chatwire::ImageGetResult {
                    image: r,
                    off: a.off,
                    total: b.len() as u64,
                    data: B64.encode(&b[off..end]),
                })
            }
            chatwire::OP_SEND => {
                self.sent
                    .lock()
                    .unwrap()
                    .push(json::unmarshal(&p.args.0).unwrap());
                ok(&chatwire::Ok { ok: true })
            }
            _ => ok(&chatwire::Ok { ok: true }),
        })
    }
}

fn png(len: usize) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
    b.extend_from_slice(b"IHDR");
    b.extend_from_slice(&9u32.to_be_bytes());
    b.extend_from_slice(&4u32.to_be_bytes());
    while b.len() < len {
        b.push((b.len() % 247) as u8);
    }
    b
}

fn server(d: Arc<ImgDaemon>) -> (tempfile::TempDir, Arc<crate::Server>) {
    let dir = tempfile::tempdir().unwrap();
    let srv = support::server(
        dir.path(),
        Deps {
            chat_daemon: Some(d as Arc<dyn ChatDaemon>),
            ..Deps::default()
        },
    );
    (dir, srv)
}

#[tokio::test]
async fn image_upload_and_download_in_chunks() {
    let d = Arc::new(ImgDaemon::default());
    let (_dir, srv) = server(d.clone());
    let bytes = png(ci::CHUNK * 2 + 10);
    let thumb = "data:image/webp;base64,AAAA";
    let r = upload(
        &srv,
        "/api/chat/image",
        "a.png",
        &bytes,
        &[("room", "r1"), ("thumb", thumb)],
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.text());
    let got: ci::ImageRef = json::unmarshal(&r.body).unwrap();
    assert_eq!(got.size, bytes.len() as u64);
    assert_eq!(got.thumb, thumb);
    assert_eq!(
        d.ops
            .lock()
            .unwrap()
            .iter()
            .filter(|o| *o == chatwire::OP_IMAGE_PUT)
            .count(),
        3
    );
    let r = req(
        &srv,
        "GET",
        &format!("/api/chat/image?node={}&id={}", got.node, got.id),
        "",
        Vec::new(),
    )
    .await;
    assert_eq!(r.status, 200);
    assert_eq!(r.body, bytes);
    assert_eq!(r.header("Content-Type"), "image/png");
    assert_eq!(r.header("X-Content-Type-Options"), "nosniff");
    assert_eq!(
        r.header("Cache-Control"),
        "private, max-age=86400, immutable"
    );
}

#[tokio::test]
async fn image_upload_rejects_before_daemon() {
    let d = Arc::new(ImgDaemon::default());
    let (_dir, srv) = server(d.clone());
    let r = upload(
        &srv,
        "/api/chat/image",
        "a.svg",
        b"<svg xmlns='http://www.w3.org/2000/svg'/>",
        &[("room", "r1")],
    )
    .await;
    assert_eq!(r.status, 415);
    assert_eq!(r.header("X-Error-Code"), "chat_image_unsupported");
    let r = upload(
        &srv,
        "/api/chat/image",
        "a.png",
        &png(ci::MAX_BYTES + 1),
        &[("room", "r1")],
    )
    .await;
    assert_eq!(r.status, 413);
    assert_eq!(r.header("X-Error-Code"), "chat_image_too_large");
    assert!(d.ops.lock().unwrap().is_empty());
}

#[tokio::test]
async fn image_errors_map_to_http() {
    for (code, status, wire) in [
        (ci::CODE_GONE, 404, "chat_image_gone"),
        (ci::CODE_TIMEOUT, 504, "chat_image_timeout"),
        (ci::CODE_BAD, 502, "chat_image_bad"),
        ("not_in_room", 409, "chat_not_in_room"),
    ] {
        let d = Arc::new(ImgDaemon {
            fail: Some(code),
            ..ImgDaemon::default()
        });
        let (_dir, srv) = server(d);
        let r = req(
            &srv,
            "GET",
            &format!("/api/chat/image?node=n&id={}", "b".repeat(32)),
            "",
            Vec::new(),
        )
        .await;
        assert_eq!(r.status, status, "{code}");
        assert_eq!(r.header("X-Error-Code"), wire);
    }
    let d = Arc::new(ImgDaemon::default());
    let (_dir, srv) = server(d.clone());
    let r = req(&srv, "GET", "/api/chat/image?id=nothex", "", Vec::new()).await;
    assert_eq!(r.status, 404);
    assert!(d.ops.lock().unwrap().is_empty());
}

#[tokio::test]
async fn telegram_host_sends_and_fetches_images() {
    use otter_webserver_domain_telegram::Host;
    let d = Arc::new(ImgDaemon::default());
    let (_dir, srv) = server(d.clone());
    let host = crate::telegram_api::TelegramHost(Arc::downgrade(&srv));
    let bytes = png(ci::CHUNK + 5);
    assert_eq!(
        host.chat_send("r1", "", &[], "", std::slice::from_ref(&bytes)),
        Ok(String::new())
    );
    let ops = d.ops.lock().unwrap().clone();
    assert_eq!(
        ops.iter().filter(|o| *o == chatwire::OP_IMAGE_PUT).count(),
        2
    );
    let sent = d.sent.lock().unwrap().clone();
    assert_eq!(sent.len(), 1);
    assert_eq!(sent[0].images, Some(vec!["a".repeat(32)]));
    assert_eq!(sent[0].text, "");
    assert_eq!(
        host.chat_image("n", &"a".repeat(32)),
        Some(("image/png".to_owned(), bytes))
    );
    let gone = Arc::new(ImgDaemon {
        fail: Some(ci::CODE_GONE),
        ..ImgDaemon::default()
    });
    let (_dir2, srv2) = server(gone);
    let host2 = crate::telegram_api::TelegramHost(Arc::downgrade(&srv2));
    assert_eq!(host2.chat_image("n", &"a".repeat(32)), None);
    assert_eq!(
        host2.chat_send("r1", "x", &[], "", &[png(100)]),
        Err(ci::CODE_GONE.to_owned())
    );
}
