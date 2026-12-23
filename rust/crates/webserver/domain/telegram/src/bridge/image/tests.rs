use super::*;
use crate::bridge::chatrig::*;
use crate::bridge::{ChatImage, ChatPerson, ChatPost, ChatRoom, Item};
use crate::client::{Chat, Document, Message, PhotoSize, Update, User};
use serde_json::Value;

const AGENT: &str = "fpA-a7";
const THREAD: i64 = THREAD_BASE + 1;
const AT_MS: i64 = 1_700_000_000_123;

fn png(w: u32, h: u32, pad: usize) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
    b.extend_from_slice(b"IHDR");
    b.extend_from_slice(&w.to_be_bytes());
    b.extend_from_slice(&h.to_be_bytes());
    b.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    b.extend(std::iter::repeat_n(7u8, pad));
    b
}

fn gif() -> Vec<u8> {
    let mut b = b"GIF89a".to_vec();
    b.extend_from_slice(&[2, 0, 1, 0, 0, 0, 0]);
    b
}

fn room_with() -> ChatRoom {
    ChatRoom {
        people: vec![
            ChatPerson {
                id: ME_ID.into(),
                name: ME_NAME.into(),
                human: false,
            },
            ChatPerson {
                id: AGENT.into(),
                name: "빌드".into(),
                human: false,
            },
        ],
        ..room("r1", "설계", true)
    }
}

async fn ready() -> Rig {
    let r = rig().await;
    r.set_rooms(Some(vec![room_with()]));
    r.sync().await;
    r.reset();
    let _ = r.queued();
    *r.b.sleep.lock().unwrap() = Arc::new(|_| Box::pin(async {}));
    r
}

fn post(text: &str, ids: &[&str]) -> ChatPost {
    ChatPost {
        room: "r1".into(),
        from: AGENT.into(),
        from_label: "mac/빌드".into(),
        text: text.into(),
        at_ms: AT_MS,
        images: ids
            .iter()
            .map(|id| ChatImage {
                node: "fpB".into(),
                id: (*id).into(),
            })
            .collect(),
        ..ChatPost::default()
    }
}

impl Rig {
    fn put_image(&self, id: &str, mime: &str, b: Vec<u8>) {
        self.host
            .images
            .lock()
            .unwrap()
            .insert(("fpB".into(), id.into()), (mime.into(), b));
    }
    fn put_file(&self, id: &str, b: Vec<u8>) {
        self.tg.lock().unwrap().files.insert(id.into(), b);
    }
    fn of(&self, method: &str) -> Vec<Value> {
        self.calls()
            .into_iter()
            .filter(|c| c.method == method)
            .map(|c| c.body)
            .collect()
    }
    async fn tg_media(&self, m: Message) {
        self.b
            .handle_update(Update {
                message: Some(m),
                ..Update::default()
            })
            .await;
    }
    async fn drain(&self) {
        let mut rx = self.b.chat_rx.lock().unwrap().take().unwrap();
        while let Ok(Some(it)) =
            tokio::time::timeout(std::time::Duration::from_millis(300), rx.recv()).await
        {
            self.b.process(it).await;
        }
        *self.b.chat_rx.lock().unwrap() = Some(rx);
    }
    fn sent_images(&self) -> Vec<Vec<Vec<u8>>> {
        self.host.sent_images.lock().unwrap().clone()
    }
    fn room_sends(&self) -> Vec<(String, String, Vec<String>)> {
        self.host.sends.lock().unwrap().clone()
    }
}

fn file_len(v: &Value, name: &str) -> u64 {
    v[name]["len"]
        .as_u64()
        .unwrap_or_else(|| panic!("{name} 파일이 없다: {v}"))
}

#[tokio::test]
async fn one_image_is_send_photo_with_caption() {
    let r = ready().await;
    let b = png(2, 1, 100);
    r.put_image("i1", "image/png", b.clone());
    r.b.process(Item::ChatPost(post("스크린숏 *봐*", &["i1"])))
        .await;
    let photos = r.of("sendPhoto");
    assert_eq!(photos.len(), 1, "{:?}", r.methods());
    let p = &photos[0];
    assert_eq!(p["chat_id"], json!(ME.to_string()));
    assert_eq!(p["message_thread_id"], json!(THREAD.to_string()));
    assert_eq!(p["parse_mode"], json!("HTML"));
    let cap = p["caption"].as_str().unwrap();
    assert!(cap.starts_with("<b>빌드</b>"), "{cap}");
    assert!(cap.contains("스크린숏"), "{cap}");
    assert_eq!(file_len(p, "photo"), b.len() as u64);
    assert_eq!(p["photo"]["mime"], json!("image/png"));
    assert!(r.of("sendMessage").is_empty(), "글을 따로 보내지 않는다");
}

#[tokio::test]
async fn two_to_four_images_are_a_media_group() {
    let r = ready().await;
    for id in ["i1", "i2", "i3"] {
        r.put_image(id, "image/png", png(2, 1, 10));
    }
    r.b.process(Item::ChatPost(post("셋", &["i1", "i2", "i3"])))
        .await;
    let g = r.of("sendMediaGroup");
    assert_eq!(g.len(), 1, "{:?}", r.methods());
    let media: Value = serde_json::from_str(g[0]["media"].as_str().unwrap()).unwrap();
    let media = media.as_array().unwrap();
    assert_eq!(media.len(), 3);
    for (i, m) in media.iter().enumerate() {
        assert_eq!(m["type"], json!("photo"));
        assert_eq!(m["media"], json!(format!("attach://f{i}")));
        assert!(file_len(&g[0], &format!("f{i}")) > 0);
    }
    assert!(media[0]["caption"].as_str().unwrap().contains("셋"));
    assert!(media[1].get("caption").is_none());
    assert!(r.of("sendMessage").is_empty());
}

#[tokio::test]
async fn gif_and_rejected_photo_go_as_documents() {
    let r = ready().await;
    r.put_image("p", "image/png", png(2, 1, 0));
    r.put_image("g", "image/gif", gif());
    r.b.process(Item::ChatPost(post("움짤", &["p", "g"]))).await;
    assert_eq!(r.methods(), vec!["sendPhoto", "sendDocument"]);
    let d = &r.of("sendDocument")[0];
    assert_eq!(d["document"]["mime"], json!("image/gif"));
    assert!(d.get("caption").is_none(), "설명은 첫 장에만 싣는다");
    r.reset();
    r.fail(
        "sendPhoto",
        400,
        r#"{"ok":false,"error_code":400,"description":"Bad Request: PHOTO_INVALID_DIMENSIONS"}"#,
    );
    r.b.process(Item::ChatPost(post("큰 그림", &["p"]))).await;
    assert_eq!(r.methods(), vec!["sendPhoto", "sendDocument"]);
    let d = &r.of("sendDocument")[0];
    assert!(d["caption"].as_str().unwrap().contains("큰 그림"));
    assert_eq!(d["document"]["mime"], json!("image/png"));
}

#[tokio::test]
async fn long_text_goes_after_images() {
    let r = ready().await;
    r.put_image("i1", "image/png", png(2, 1, 0));
    let long = "가".repeat(CAPTION_TEXT_MAX + 1);
    r.b.process(Item::ChatPost(post(&long, &["i1"]))).await;
    assert_eq!(r.methods(), vec!["sendPhoto", "sendMessage"]);
    assert!(r.of("sendPhoto")[0].get("caption").is_none());
    let m = &r.of("sendMessage")[0];
    assert!(m["text"].as_str().unwrap().starts_with("<b>빌드</b>"));
    assert_eq!(m["disable_notification"], json!(true), "소리는 첫 글에만");
}

#[tokio::test]
async fn missing_image_sends_text_with_note() {
    let r = ready().await;
    r.b.process(Item::ChatPost(post("봐 주세요", &["gone"])))
        .await;
    assert_eq!(r.methods(), vec!["sendMessage"]);
    let t = r.of("sendMessage")[0]["text"].as_str().unwrap().to_owned();
    assert!(
        t.contains("봐 주세요") && t.contains(IMAGE_LOST_TEXT),
        "{t}"
    );
}

fn photo_msg(thread: i64, file: &str, size: i64, caption: &str, group: &str) -> Message {
    Message {
        message_id: 900,
        from: Some(User {
            id: ME,
            ..User::default()
        }),
        chat: Chat {
            id: ME,
            kind: "private".into(),
        },
        message_thread_id: thread,
        caption: caption.into(),
        media_group_id: group.into(),
        photo: vec![
            PhotoSize {
                file_id: format!("{file}-small"),
                width: 90,
                height: 90,
                file_size: 10,
            },
            PhotoSize {
                file_id: file.into(),
                width: 1280,
                height: 720,
                file_size: size,
            },
        ],
        ..Message::default()
    }
}

#[tokio::test]
async fn topic_photo_goes_to_room() {
    let r = ready().await;
    let b = png(3, 2, 50);
    r.put_file("big", b.clone());
    r.tg_media(photo_msg(THREAD, "big", b.len() as i64, "@빌드 이거", ""))
        .await;
    assert_eq!(r.of("getFile")[0]["file_id"], json!("big"));
    assert_eq!(
        r.room_sends(),
        vec![(
            "r1".to_string(),
            "@빌드 이거".to_string(),
            vec![AGENT.to_string()]
        )]
    );
    assert_eq!(r.sent_images(), vec![vec![b]]);
}

#[tokio::test]
async fn topic_image_document_and_refusals() {
    let r = ready().await;
    let b = png(3, 2, 0);
    r.put_file("doc", b.clone());
    let mut m = photo_msg(THREAD, "x", 1, "", "");
    m.photo.clear();
    m.document = Some(Document {
        file_id: "doc".into(),
        file_name: "a.png".into(),
        mime_type: "image/png".into(),
        file_size: b.len() as i64,
    });
    r.tg_media(m.clone()).await;
    assert_eq!(r.sent_images(), vec![vec![b]]);
    r.reset();
    m.document = Some(Document {
        file_id: "pdf".into(),
        file_name: "a.pdf".into(),
        mime_type: "application/pdf".into(),
        file_size: 10,
    });
    r.tg_media(m.clone()).await;
    assert!(r.of("getFile").is_empty());
    assert_eq!(r.of("sendMessage")[0]["text"], json!(IMAGE_TYPE_REPLY));
    r.reset();
    r.tg_media(photo_msg(THREAD, "huge", (10 << 20) + 1, "", ""))
        .await;
    assert!(r.of("getFile").is_empty());
    assert_eq!(r.of("sendMessage")[0]["text"], json!(IMAGE_SIZE_REPLY));
    r.reset();
    r.put_file("svg", b"<svg/>".to_vec());
    r.tg_media(photo_msg(THREAD, "svg", 6, "", "")).await;
    assert_eq!(r.of("sendMessage")[0]["text"], json!(IMAGE_TYPE_REPLY));
    assert_eq!(r.sent_images().len(), 1);
}

#[tokio::test]
async fn album_is_gathered_and_split_by_four() {
    let r = ready().await;
    for i in 0..5 {
        r.put_file(&format!("a{i}"), png(2, 1, i));
    }
    for i in 0..5 {
        let cap = if i == 0 { "앨범" } else { "" };
        r.tg_media(photo_msg(THREAD, &format!("a{i}"), 40, cap, "g1"))
            .await;
    }
    assert!(r.room_sends().is_empty(), "모으는 동안은 보내지 않는다");
    r.drain().await;
    let sent = r.sent_images();
    assert_eq!(sent.iter().map(Vec::len).collect::<Vec<_>>(), vec![4, 1]);
    assert_eq!(sent[0][1], png(2, 1, 1));
    let texts: Vec<String> = r.room_sends().into_iter().map(|s| s.1).collect();
    assert_eq!(texts, vec!["앨범".to_string(), String::new()]);
}

#[tokio::test]
async fn image_answer_is_a_reply_or_a_quote() {
    let r = ready().await;
    r.b.posts.remember("r1", 77, "op1", AGENT);
    r.host.originals.lock().unwrap().insert(
        "op1".into(),
        ChatPost {
            text: "질문".into(),
            ..post("", &[])
        },
    );
    r.put_image("a", "image/png", vec![1]);
    r.put_image("b", "image/png", vec![2]);
    let answer = |ids: &[&str]| ChatPost {
        reply: "op1".into(),
        ..post("답", ids)
    };
    r.b.process(Item::ChatPost(answer(&["a", "b"]))).await;
    let g = &r.of("sendMediaGroup")[0];
    assert_eq!(g["reply_parameters"], r#"{"message_id":77}"#);
    r.fail(
        "sendPhoto",
        400,
        r#"{"ok":false,"error_code":400,"description":"Bad Request: message to be replied not found"}"#,
    );
    r.b.process(Item::ChatPost(answer(&["a"]))).await;
    let ph = r.of("sendPhoto");
    assert_eq!(ph.len(), 2);
    assert_eq!(ph[0]["reply_parameters"], r#"{"message_id":77}"#);
    assert!(ph[1].get("reply_parameters").is_none());
    assert!(
        ph[1]["caption"]
            .as_str()
            .unwrap()
            .contains("<blockquote>빌드: 질문</blockquote>\n답")
    );
    assert!(r.of("sendDocument").is_empty());
}
