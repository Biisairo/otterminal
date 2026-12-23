//! ISSUE_TREE_CHAT_SRS FR-TGT-6·9·10 — 토픽의 단추와 글을 방으로 받는다.

use super::*;
use crate::bridge::chatrig::*;
use crate::bridge::mirror::{JOIN_PREFIX, LEAVE_PREFIX, PEOPLE_PREFIX};
use crate::bridge::{ChatPerson, ChatPost, ChatRoom, Item};
use crate::client::{CallbackQuery, Chat, Message, Update, User};
use crate::texts::KO;
use serde_json::{Value, json};

const OTHER: i64 = 77;
const AGENT: &str = "fpA-a7";
const BOT2: &str = "fpA-a8";
const THREAD: i64 = THREAD_BASE + 1;

fn room_with(joined: bool) -> ChatRoom {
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
            ChatPerson {
                id: BOT2.into(),
                name: "빌드봇".into(),
                human: false,
            },
        ],
        ..room("r1", "설계", joined)
    }
}

async fn ready(joined: bool) -> Rig {
    let r = rig().await;
    r.set_rooms(Some(vec![room_with(joined)]));
    r.sync().await;
    r.reset();
    let _ = r.queued();
    r
}

fn msg(from: i64, thread: i64, text: &str) -> Message {
    Message {
        message_id: 900,
        from: Some(User {
            id: from,
            ..User::default()
        }),
        chat: Chat {
            id: from,
            kind: "private".into(),
        },
        text: text.into(),
        message_thread_id: thread,
        ..Message::default()
    }
}

impl Rig {
    async fn tg_msg(&self, m: Message) {
        self.b
            .handle_update(Update {
                message: Some(m),
                ..Update::default()
            })
            .await;
    }
    async fn tg_press(&self, from: i64, data: &str) {
        self.b
            .handle_update(Update {
                callback_query: Some(CallbackQuery {
                    id: "cb".into(),
                    from: User {
                        id: from,
                        ..User::default()
                    },
                    data: data.into(),
                    message: Some(Message {
                        message_id: 2,
                        chat: Chat {
                            id: from,
                            kind: "private".into(),
                        },
                        message_thread_id: THREAD,
                        ..Message::default()
                    }),
                }),
                ..Update::default()
            })
            .await;
    }
    fn joins(&self) -> Vec<(String, bool)> {
        self.host.joins.lock().unwrap().clone()
    }
    fn sends(&self) -> Vec<(String, String, Vec<String>)> {
        self.host.sends.lock().unwrap().clone()
    }
    fn answer(&self) -> String {
        let c = self.calls();
        let a = c
            .iter()
            .rev()
            .find(|c| c.method == "answerCallbackQuery")
            .expect("버튼에 답하지 않았다");
        a.body["text"].as_str().unwrap().to_owned()
    }
    fn replies(&self) -> Vec<Value> {
        self.calls()
            .into_iter()
            .filter(|c| c.method == "sendMessage")
            .map(|c| c.body)
            .collect()
    }
}

/// FR-TGT-6: `[들어가기]`·`[나가기]` 는 사람 참가자의 join·leave 다. 처리한 뒤 거울을 다시 맞추게 한다.
#[tokio::test]
async fn buttons_join_and_leave() {
    let r = ready(false).await;
    r.tg_press(ME, &format!("{JOIN_PREFIX}{THREAD}")).await;
    assert_eq!(r.joins(), vec![("r1".to_string(), true)]);
    assert_eq!(r.answer(), KO.joined_answer);
    assert_eq!(r.queued(), 1, "맞추기를 넣지 않았다");
    r.tg_press(ME, &format!("{LEAVE_PREFIX}{THREAD}")).await;
    assert_eq!(r.joins()[1], ("r1".to_string(), false));
    assert_eq!(r.answer(), KO.left_answer);
}

fn notify_button(b: &Value) -> Option<(String, String)> {
    let btn = &b["reply_markup"]["inline_keyboard"][1][0];
    Some((
        btn["text"].as_str()?.to_owned(),
        btn["callback_data"].as_str()?.to_owned(),
    ))
}

#[tokio::test]
async fn notify_button_cycles_levels() {
    let r = rig().await;
    r.set_rooms(Some(vec![room("r1", "설계", true)]));
    r.sync().await;
    let data = format!("cn:{THREAD}");
    let pin = r.replies().pop().unwrap();
    assert_eq!(
        notify_button(&pin),
        Some(("알림: 나에게 온 글".to_owned(), data.clone()))
    );
    for (level, label) in [
        ("off", "알림: 끔"),
        ("all", "알림: 모든 글"),
        ("called", "알림: 나에게 온 글"),
    ] {
        r.reset();
        let _ = r.queued();
        r.tg_press(ME, &data).await;
        assert_eq!(r.answer(), label);
        assert_eq!(r.b.host.chat_view().unwrap().rooms[0].notify, level);
        assert_eq!(r.queued(), 1, "맞추기를 넣지 않았다");
        r.sync().await;
        let edit = r.calls().pop().unwrap();
        assert_eq!(edit.method, "editMessageText");
        assert_eq!(
            notify_button(&edit.body),
            Some((label.to_owned(), data.clone()))
        );
    }
    r.reset();
    r.sync().await;
    assert!(r.methods().is_empty(), "바뀐 것이 없는데 고쳤다");
}

#[tokio::test]
async fn notify_button_only_while_joined() {
    let r = rig().await;
    r.set_rooms(Some(vec![room("r1", "설계", false)]));
    r.sync().await;
    assert_eq!(notify_button(&r.replies().pop().unwrap()), None);
    let data = format!("cn:{THREAD}");
    r.tg_press(ME, &data).await;
    assert_eq!(r.answer(), KO.button_failed);
    r.tg_press(ME, "cn:9999").await;
    assert_eq!(r.answer(), KO.unsupported_button);
    r.set_rooms(Some(vec![room("r1", "설계", true)]));
    *r.host.fail.lock().unwrap() = true;
    r.tg_press(ME, &data).await;
    assert_eq!(r.answer(), KO.button_failed);
}

#[tokio::test]
async fn old_pin_gains_notify_button() {
    let r = rig().await;
    r.set_rooms(Some(vec![room("r1", "설계", true)]));
    r.sync().await;
    let mut t = r.b.topics.get("r1").unwrap();
    t.pin_notify = String::new();
    r.b.topics.set("r1", t).unwrap();
    r.reset();
    r.sync().await;
    assert_eq!(r.methods(), ["editMessageText"]);
}

/// 처리하지 못하면 그렇게 답하고, 모르는 토픽·꺼진 채팅 토픽의 단추는 지원하지 않는다고 답한다.
#[tokio::test]
async fn button_failures() {
    let r = ready(false).await;
    *r.host.fail.lock().unwrap() = true;
    r.tg_press(ME, &format!("{JOIN_PREFIX}{THREAD}")).await;
    assert_eq!(r.answer(), KO.button_failed);
    *r.host.fail.lock().unwrap() = false;
    r.tg_press(ME, &format!("{JOIN_PREFIX}999")).await;
    assert_eq!(r.answer(), "지원하지 않는 버튼입니다.");
    r.tg_press(ME, &format!("{JOIN_PREFIX}x")).await;
    assert_eq!(r.answer(), "지원하지 않는 버튼입니다.");
    r.st.set_chat_topics(false).unwrap();
    r.tg_press(ME, &format!("{JOIN_PREFIX}{THREAD}")).await;
    assert_eq!(r.answer(), "지원하지 않는 버튼입니다.");
    assert!(r.joins().is_empty());
}

/// FR-TGT-10: 허용 계정이 아닌 단추와 글은 무시한다.
#[tokio::test]
async fn strangers_are_ignored() {
    let r = ready(true).await;
    r.tg_press(OTHER, &format!("{JOIN_PREFIX}{THREAD}")).await;
    r.tg_msg(msg(OTHER, THREAD, "hi")).await;
    assert!(r.calls().is_empty(), "{:?}", r.methods());
    assert!(r.joins().is_empty() && r.sends().is_empty());
}

/// FR-TGT-9: 들어가 있는 방의 토픽 글은 그 방에 사람 글로 오른다. 본문의 `@이름`(긴 이름 먼저)과 답장한 글의
/// 보낸 이를 부른다. 나는 부르지 않는다.
#[tokio::test]
async fn topic_message_goes_to_room() {
    let r = ready(true).await;
    r.tg_msg(msg(ME, THREAD, "그냥 글")).await;
    r.tg_msg(msg(ME, THREAD, "@빌드봇 확인 @빌드 그리고 @나 메일a@빌드"))
        .await;
    assert_eq!(
        r.sends(),
        vec![
            ("r1".to_string(), "그냥 글".to_string(), vec![]),
            (
                "r1".to_string(),
                "@빌드봇 확인 @빌드 그리고 @나 메일a@빌드".to_string(),
                vec![BOT2.to_string(), AGENT.to_string()]
            ),
        ]
    );
    assert!(r.replies().is_empty(), "{:?}", r.replies());
}

/// FR-TGT-9: 토픽에 올린 글에 답장하면 그 글의 보낸 이를 부른다. CHAT_COLLAB_SRS FR-CCB-71: 원글 id 를 reply 로 싣는다.
#[tokio::test]
async fn reply_calls_original_sender() {
    let r = ready(true).await;
    r.b.process(Item::ChatPost(ChatPost {
        room: "r1".into(),
        from: AGENT.into(),
        from_label: "mac/빌드".into(),
        text: "질문".into(),
        id: "op1".into(),
        ..ChatPost::default()
    }))
    .await;
    // 가짜 서버의 message_id 는 호출 차례다.
    let sent_id = r.calls().len() as i64;
    let mut m = msg(ME, THREAD, "답");
    m.reply_to_message = Some(Box::new(Message {
        message_id: sent_id,
        ..Message::default()
    }));
    r.tg_msg(m).await;
    let mut topic = msg(ME, THREAD, "토픽 첫 글에 단 답");
    topic.reply_to_message = Some(Box::new(Message {
        message_id: 99_999,
        ..Message::default()
    }));
    r.tg_msg(topic).await;
    assert_eq!(r.sends()[0].2, vec![AGENT.to_string()]);
    assert!(r.sends()[1].2.is_empty());
    assert_eq!(
        *r.host.sent_replies.lock().unwrap(),
        vec!["op1".to_string(), String::new()]
    );
}

/// FR-TGT-9: 들어가 있지 않으면 올리지 않고 토픽에 안내한다. 보내지 못하면 그렇게 알린다.
#[tokio::test]
async fn not_joined_or_failed_send_replies() {
    let r = ready(false).await;
    r.tg_msg(msg(ME, THREAD, "hi")).await;
    assert!(r.sends().is_empty());
    let rep = r.replies();
    assert_eq!(rep.len(), 1);
    assert_eq!(rep[0]["message_thread_id"], THREAD);
    assert_eq!(rep[0]["chat_id"], ME);
    assert!(!rep[0]["text"].as_str().unwrap().contains("고정 글"));
    let r = ready(true).await;
    *r.host.fail.lock().unwrap() = true;
    r.tg_msg(msg(ME, THREAD, "hi")).await;
    assert_eq!(r.replies()[0]["text"], KO.send_failed);
}

fn from_tg(thread: i64, extra: Value) -> Message {
    let mut v = json!({"message_id": 901, "from": {"id": ME}, "chat": {"id": ME, "type": "private"},
        "message_thread_id": thread});
    for (k, x) in extra.as_object().unwrap() {
        v[k] = x.clone();
    }
    otter_gocompat::json::unmarshal(v.to_string().as_bytes()).unwrap()
}

fn press_data(rep: &Value) -> String {
    let b = &rep["reply_markup"]["inline_keyboard"][0][0];
    assert_eq!(b["text"], "들어가서 보내기", "{rep}");
    b["callback_data"].as_str().unwrap().to_owned()
}

/// V-URT-21 (FR-URT-42): 방에 보낼 수 없는 종류에는 그렇게 답한다.
#[tokio::test]
async fn unsupported_kinds_are_answered() {
    let kinds = [
        json!({"voice": {"file_id": "v", "duration": 3}}),
        json!({"video": {"file_id": "v", "width": 1}}),
        json!({"video_note": {"file_id": "v"}}),
        json!({"sticker": {"file_id": "s", "emoji": "👍"}}),
        json!({"audio": {"file_id": "a"}}),
        json!({"location": {"latitude": 1.5, "longitude": 2.5}}),
        json!({"contact": {"first_name": "x"}}),
        json!({"poll": {"id": "p"}}),
        json!({"dice": {"value": 3}}),
    ];
    let r = ready(true).await;
    for joined in [true, false] {
        r.set_rooms(Some(vec![room_with(joined)]));
        for k in &kinds {
            r.reset();
            r.tg_msg(from_tg(THREAD, k.clone())).await;
            assert!(r.sends().is_empty(), "{k}");
            let rep = r.replies();
            assert_eq!(rep.len(), 1, "{k}");
            assert_eq!(rep[0]["text"], "글과 이미지만 보낼 수 있습니다.", "{k}");
            assert_eq!(rep[0]["message_thread_id"], THREAD);
            assert!(rep[0].get("reply_markup").is_none(), "{k}");
        }
        r.reset();
        let pdf = json!({"document": {"file_id": "d", "mime_type": "application/pdf"}});
        r.tg_msg(from_tg(THREAD, pdf)).await;
        assert!(r.sends().is_empty());
        let rep = r.replies();
        assert_eq!(rep.len(), 1);
        assert_eq!(rep[0]["text"], KO.image_type);
    }
}

/// V-URT-21 (FR-URT-42): 설명 글은 방에 보내고 첨부가 빠졌다고 알린다. 보내지 못하면 실패만 알린다.
#[tokio::test]
async fn unsupported_with_caption_sends_text() {
    let kinds = [
        json!({"video": {"file_id": "v"}, "caption": "@빌드 이거"}),
        json!({"animation": {"file_id": "g"}, "document": {"file_id": "g", "mime_type": "video/mp4"}, "caption": "@빌드 이거"}),
        json!({"document": {"file_id": "d", "mime_type": "application/pdf"}, "caption": "@빌드 이거"}),
    ];
    let r = ready(true).await;
    for k in &kinds {
        r.reset();
        r.host.sends.lock().unwrap().clear();
        r.tg_msg(from_tg(THREAD, k.clone())).await;
        assert_eq!(
            r.sends(),
            vec![(
                "r1".to_string(),
                "@빌드 이거".to_string(),
                vec![AGENT.to_string()]
            )],
            "{k}"
        );
        let rep = r.replies();
        assert_eq!(rep.len(), 1, "{k}");
        assert!(
            rep[0]["text"].as_str().unwrap().contains("첨부는 빠지고"),
            "{k}"
        );
    }
    r.reset();
    *r.host.fail.lock().unwrap() = true;
    r.tg_msg(from_tg(THREAD, kinds[0].clone())).await;
    let rep = r.replies();
    assert_eq!(rep.len(), 1);
    assert_eq!(rep[0]["text"], KO.send_failed);
}

/// FR-URT-42: 토픽 이름 바꾸기 같은 서비스 글에는 답하지 않는다.
#[tokio::test]
async fn service_messages_stay_silent() {
    let r = ready(true).await;
    r.tg_msg(from_tg(
        THREAD,
        json!({"forum_topic_edited": {"name": "x"}}),
    ))
    .await;
    r.tg_msg(from_tg(
        THREAD,
        json!({"pinned_message": {"message_id": 3}, "video": null}),
    ))
    .await;
    assert!(r.replies().is_empty(), "{:?}", r.replies());
}

/// V-URT-21 (FR-URT-43): `[들어가서 보내기]` 는 들어간 뒤 그 글을 보내고 단추를 걷는다. 두 번 보내지 않는다.
#[tokio::test]
async fn join_and_send() {
    let r = ready(false).await;
    r.tg_msg(msg(ME, THREAD, "@빌드 안녕")).await;
    let data = press_data(&r.replies()[0]);
    assert!(data.len() <= 64, "{data}");
    r.reset();
    r.tg_press(ME, &data).await;
    assert_eq!(r.joins(), vec![("r1".to_string(), true)]);
    assert_eq!(
        r.sends(),
        vec![(
            "r1".to_string(),
            "@빌드 안녕".to_string(),
            vec![AGENT.to_string()]
        )]
    );
    assert_eq!(r.answer(), "들어가서 보냈습니다");
    assert!(r.methods().contains(&"editMessageReplyMarkup".to_string()));
    r.tg_press(ME, &data).await;
    assert_eq!(r.sends().len(), 1);
    assert_eq!(r.joins().len(), 1);
    assert_eq!(r.answer(), "보관한 글이 없습니다. 다시 써 주세요");
}

/// V-URT-21 (FR-URT-43): 10분이 지나면 들어가지도 보내지도 않는다. 그 전이면 보낸다.
#[tokio::test]
async fn pending_expires_after_ten_minutes() {
    let r = ready(false).await;
    for (secs, total) in [(600, 0), (599, 1)] {
        r.reset();
        r.tg_msg(msg(ME, THREAD, "안녕")).await;
        let data = press_data(&r.replies()[0]);
        r.advance(secs);
        r.tg_press(ME, &data).await;
        assert_eq!(r.sends().len(), total, "{secs}");
        assert_eq!(r.joins().len(), total, "{secs}");
    }
}

/// V-URT-21 (FR-URT-43): 들어가기나 보내기에 실패하면 글을 두고, 다시 누르면 보낸다.
#[tokio::test]
async fn pending_survives_failure() {
    let r = ready(false).await;
    r.tg_msg(msg(ME, THREAD, "안녕")).await;
    let data = press_data(&r.replies()[0]);
    *r.host.fail.lock().unwrap() = true;
    r.tg_press(ME, &data).await;
    assert_eq!(r.answer(), KO.button_failed);
    assert!(r.sends().is_empty());
    *r.host.fail.lock().unwrap() = false;
    r.tg_press(ME, &data).await;
    assert_eq!(r.sends().len(), 1);
}

/// FR-URT-43: 보관 시간이 지나면 작업자가 글을 메모리에서 지운다. 그사이 새로 둔 글은 지우지 않는다.
#[tokio::test]
async fn pending_is_dropped_from_memory() {
    let r = ready(false).await;
    r.tg_msg(msg(ME, THREAD, "안녕")).await;
    r.b.process(Item::Unhold {
        thread: THREAD,
        id: 1,
    })
    .await;
    assert_eq!(r.b.lock().pending.len(), 1);
    r.b.process(Item::Unhold {
        thread: THREAD,
        id: 900,
    })
    .await;
    assert!(r.b.lock().pending.is_empty());
}

/// FR-URT-43: 토픽마다 마지막 글 하나만 둔다. 앞 글의 단추는 다른 글을 보내지 않는다.
#[tokio::test]
async fn pending_keeps_last_only() {
    let r = ready(false).await;
    let mut first = msg(ME, THREAD, "하나");
    first.message_id = 899;
    r.tg_msg(first).await;
    r.tg_msg(msg(ME, THREAD, "둘")).await;
    let rep = r.replies();
    r.tg_press(ME, &press_data(&rep[0])).await;
    assert!(r.sends().is_empty() && r.joins().is_empty());
    r.tg_press(ME, &press_data(&rep[1])).await;
    assert_eq!(r.sends()[0].1, "둘");
}

/// FR-URT-43: 앨범은 글 하나다 — 안내는 한 번이고, 누르면 모두 보낸다.
#[tokio::test]
async fn pending_album_is_one_post() {
    let r = ready(false).await;
    for i in 0..2 {
        r.tg_msg(from_tg(
            THREAD,
            json!({"message_id": 910 + i, "media_group_id": "g", "photo": [{"file_id": format!("p{i}"), "width": 1, "height": 1}]}),
        ))
        .await;
    }
    let rep = r.replies();
    assert_eq!(rep.len(), 1);
    r.tg_press(ME, &press_data(&rep[0])).await;
    assert_eq!(r.b.lock().albums["g"].msgs.len(), 2);
}

/// FR-URT-43: 모르는 토픽과 남의 단추는 처리하지 않는다. 설명 없는 첨부도 그대로 지킨다.
#[tokio::test]
async fn join_and_send_rejects_unknown() {
    let r = ready(false).await;
    r.tg_msg(msg(ME, THREAD, "안녕")).await;
    let data = press_data(&r.replies()[0]);
    r.tg_press(OTHER, &data).await;
    r.tg_press(ME, "cs:4242:900").await;
    assert_eq!(r.answer(), KO.unsupported_button);
    r.tg_press(ME, "cs:x").await;
    assert_eq!(r.answer(), KO.unsupported_button);
    assert!(r.sends().is_empty() && r.joins().is_empty());
}

/// 모르는 토픽의 글은 지금처럼 안내만 한다. 토픽 밖의 글은 메뉴 키보드로 답한다(CHAT_TELEGRAM_UX_SRS FR-CTU-21).
/// 빈 글(사진 등)은 방에 올리지 않는다.
#[tokio::test]
async fn other_messages_keep_old_reply() {
    let r = ready(true).await;
    r.tg_msg(msg(ME, 0, "hi")).await;
    r.tg_msg(msg(ME, 4242, "hi")).await;
    r.tg_msg(msg(ME, THREAD, "")).await;
    assert!(r.sends().is_empty());
    let texts: Vec<Value> = r.replies().iter().map(|b| b["text"].clone()).collect();
    assert_eq!(texts, vec![KO.menu_text, "이 봇은 알림만 보냅니다."]);
}

/// NFR-ITH-4: 채팅 토픽이 꺼져 있으면 토픽 글도 지금처럼 안내만 한다.
#[tokio::test]
async fn off_keeps_old_reply() {
    let r = ready(true).await;
    r.st.set_chat_topics(false).unwrap();
    r.tg_msg(msg(ME, THREAD, "hi")).await;
    assert!(r.sends().is_empty());
    assert_eq!(r.replies()[0]["text"], "이 봇은 알림만 보냅니다.");
    assert!(r.replies()[0].get("message_thread_id").is_none());
}

#[test]
fn calls_in_rules() {
    let people = room_with(true).people;
    assert_eq!(calls_in("@빌드", &people, ME_ID), vec![AGENT.to_string()]);
    assert_eq!(calls_in("@빌드봇", &people, ME_ID), vec![BOT2.to_string()]);
    assert!(calls_in("a@빌드 @나", &people, ME_ID).is_empty());
    assert_eq!(
        calls_in("@빌드 @빌드\n@빌드봇", &people, ME_ID),
        vec![AGENT.to_string(), BOT2.to_string()]
    );
}

fn people_room() -> ChatRoom {
    ChatRoom {
        people: vec![
            ChatPerson {
                id: AGENT.into(),
                name: "빌드".into(),
                human: false,
            },
            ChatPerson {
                id: "fpB-u2".into(),
                name: "linux › User".into(),
                human: true,
            },
            ChatPerson {
                id: ME_ID.into(),
                name: ME_NAME.into(),
                human: true,
            },
        ],
        ..room("r1", "설계", true)
    }
}

/// CHAT_TELEGRAM_UX_SRS V-CTU-71: `[참가자]` 는 그 토픽에 목록을 보낸다. 내 노드 먼저, 사람 먼저, 나는 (나).
#[tokio::test]
async fn people_button_lists_members() {
    let r = rig().await;
    r.set_rooms(Some(vec![people_room()]));
    r.sync().await;
    r.reset();
    r.tg_press(ME, &format!("{PEOPLE_PREFIX}{THREAD}")).await;
    let s = r.replies();
    assert_eq!(s.len(), 1, "{s:?}");
    assert_eq!(s[0]["message_thread_id"], THREAD);
    assert_eq!(s[0]["disable_notification"], true);
    let text = s[0]["text"].as_str().unwrap();
    assert_eq!(
        text,
        format!(
            "<b>참가자 3명</b>\n• {ME_NAME} (나) · 사람\n• 빌드 · 에이전트\n• linux › User · 사람"
        )
    );
    assert_eq!(r.answer(), KO.people);
}

/// CHAT_TELEGRAM_UX_SRS V-CTU-72: 모르는 토픽이나 방 보기 없음은 실패로 답하고 글을 보내지 않는다.
#[tokio::test]
async fn people_button_failures() {
    let r = rig().await;
    r.set_rooms(Some(vec![people_room()]));
    r.sync().await;
    r.reset();
    r.tg_press(ME, &format!("{PEOPLE_PREFIX}4242")).await;
    assert!(r.replies().is_empty());
    assert_eq!(r.answer(), KO.unsupported_button);
    r.set_rooms(None);
    r.tg_press(ME, &format!("{PEOPLE_PREFIX}{THREAD}")).await;
    assert!(r.replies().is_empty());
    assert_eq!(r.answer(), KO.button_failed);
}

fn reply_to(id: i64, text: &str) -> Message {
    let mut m = msg(ME, THREAD, text);
    m.reply_to_message = Some(Box::new(Message {
        message_id: id,
        ..Message::default()
    }));
    m
}

fn agent_post(id: &str, text: &str) -> ChatPost {
    ChatPost {
        room: "r1".into(),
        from: AGENT.into(),
        from_label: "mac/빌드".into(),
        text: text.into(),
        id: id.into(),
        ..ChatPost::default()
    }
}

#[tokio::test]
async fn pairs_survive_restart_without_text() {
    let r = ready(true).await;
    r.b.process(Item::ChatPost(agent_post("op1", "비밀 질문")))
        .await;
    let sent_id = r.calls().len() as i64;
    let b = crate::bridge::Bridge::new(
        r.st.clone(),
        r.host.clone(),
        &r.srv.url,
        std::sync::Arc::new(time::OffsetDateTime::now_utc),
    );
    b.handle_update(Update {
        message: Some(reply_to(sent_id, "답")),
        ..Update::default()
    })
    .await;
    assert_eq!(r.sends()[0].2, vec![AGENT.to_string()]);
    assert_eq!(*r.host.sent_replies.lock().unwrap(), vec!["op1"]);
    let raw = std::fs::read_to_string(r.dir.path().join("telegram-posts.json")).unwrap();
    assert!(raw.contains("op1") && !raw.contains("비밀"), "{raw}");
    assert!(!raw.contains("답"), "{raw}");
}

#[tokio::test]
async fn my_posts_are_paired_but_not_replied() {
    let r = ready(true).await;
    r.tg_msg(msg(ME, THREAD, "휴대폰에서")).await;
    assert_eq!(r.b.posts.message("r1", "sent1"), Some(900));
    r.b.process(Item::ChatPost(ChatPost {
        mine: true,
        from: ME_ID.into(),
        ..agent_post("web1", "PC 에서")
    }))
    .await;
    let web = r.b.posts.message("r1", "web1").unwrap();
    r.tg_msg(reply_to(web, "이어서")).await;
    assert!(r.sends()[1].2.is_empty());
    assert_eq!(r.host.sent_replies.lock().unwrap()[1], "");
}

#[tokio::test]
async fn gone_room_forgets_pairs() {
    let r = ready(true).await;
    r.b.process(Item::ChatPost(agent_post("op1", "x"))).await;
    assert!(r.b.posts.message("r1", "op1").is_some());
    r.set_rooms(Some(vec![]));
    r.sync().await;
    assert!(r.b.posts.message("r1", "op1").is_none());
}

impl Rig {
    async fn tg_edit(&self, m: Message) {
        self.b
            .handle_update(Update {
                edited_message: Some(m),
                ..Update::default()
            })
            .await;
    }
}

#[tokio::test]
async fn edited_message_is_answered_once() {
    let r = ready(true).await;
    r.tg_msg(msg(ME, THREAD, "처음")).await;
    r.tg_edit(msg(ME, THREAD, "고침")).await;
    r.tg_edit(msg(ME, THREAD, "또 고침")).await;
    assert_eq!(r.sends().len(), 1, "고친 글을 방에 보냈다");
    let rep = r.replies();
    assert_eq!(rep.len(), 1, "{rep:?}");
    assert_eq!(
        rep[0]["text"],
        "고친 내용은 방에 반영되지 않습니다. 새 글로 보내세요"
    );
    assert_eq!(rep[0]["message_thread_id"], THREAD);
    assert_eq!(rep[0]["reply_parameters"]["message_id"], 900);
    let mut other = msg(ME, THREAD, "다른 글");
    other.message_id = 901;
    r.tg_edit(other).await;
    assert_eq!(r.replies().len(), 2);
}

#[tokio::test]
async fn edits_elsewhere_are_ignored() {
    let r = ready(true).await;
    r.tg_edit(msg(OTHER, THREAD, "남")).await;
    r.tg_edit(msg(ME, 0, "일반 대화")).await;
    r.tg_edit(msg(ME, 9999, "모르는 토픽")).await;
    r.st.set_chat_topics(false).unwrap();
    r.tg_edit(msg(ME, THREAD, "꺼짐")).await;
    assert!(r.calls().is_empty(), "{:?}", r.methods());
}

/// UX_RUN_TELEGRAM_SRS FR-URT-44: 방에 닿은 글에는 반응을 단다. 닿지 못한 글에는 달지 않는다.
#[tokio::test]
async fn delivered_message_gets_reaction() {
    let r = ready(true).await;
    r.tg_msg(msg(ME, THREAD, "안녕")).await;
    let got: Vec<Value> = r
        .calls()
        .into_iter()
        .filter(|c| c.method == "setMessageReaction")
        .map(|c| c.body)
        .collect();
    assert_eq!(
        got,
        [json!({"chat_id": ME, "message_id": 900, "reaction": [{"type": "emoji", "emoji": "👀"}]})]
    );
}

/// UX_RUN_TELEGRAM_SRS FR-URT-44: 반응을 달지 못해도 전송은 성공이고 토픽에 답하지 않는다.
#[tokio::test]
async fn failed_reaction_stays_silent() {
    let r = ready(true).await;
    r.fail(
        "setMessageReaction",
        400,
        r#"{"ok":false,"error_code":400,"description":"Bad Request: REACTION_INVALID"}"#,
    );
    r.tg_msg(msg(ME, THREAD, "안녕")).await;
    assert!(r.methods().iter().any(|m| m == "setMessageReaction"));
    assert!(r.replies().is_empty());
}
