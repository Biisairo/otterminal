use crate::bridge::Item;
use crate::bridge::chatrig::*;
use crate::bridge::menu::ChatOnline;
use crate::client::{CallbackQuery, Chat, KeyButton, Keyboard, Message, Update, User};
use crate::texts::KO;
use serde_json::Value;

const TAB: &str = "tool-A";
const AGENT: &str = "fpA-a7";
const ALARM_ID: i64 = 31;
const ROOM: &str = "d-fpA-a7";
const GREETING: &str = "여기에 쓰면 「빌드」 의 에이전트가 읽습니다.";
const THREAD_GONE: &str =
    r#"{"ok":false,"error_code":400,"description":"Bad Request: message thread not found"}"#;

fn agent(id: &str, tool: &str, name: &str) -> ChatOnline {
    ChatOnline {
        id: id.into(),
        name: name.into(),
        node: "mac".into(),
        tool: tool.into(),
        ..ChatOnline::default()
    }
}

fn set_online(r: &Rig, list: Vec<ChatOnline>) {
    *r.host.online.lock().unwrap() = Some(list);
}

async fn ready() -> Rig {
    let r = rig().await;
    r.set_rooms(Some(Vec::new()));
    set_online(&r, vec![agent(AGENT, TAB, "빌드")]);
    r
}

async fn alarm(r: &Rig, reason: &str) {
    r.b.process(Item::Attention {
        tool: TAB.into(),
        reason: reason.into(),
    })
    .await;
}

async fn press_as(r: &Rig, from: i64, data: &str, shown: &[&str]) {
    let row = shown
        .iter()
        .map(|d| KeyButton {
            callback_data: (*d).to_owned(),
        })
        .collect();
    r.b.handle_update(Update {
        callback_query: Some(CallbackQuery {
            id: "cb".into(),
            from: User {
                id: from,
                ..User::default()
            },
            data: data.into(),
            message: Some(Message {
                message_id: ALARM_ID,
                chat: Chat {
                    id: ME,
                    kind: "private".into(),
                },
                reply_markup: Some(Keyboard {
                    inline_keyboard: vec![row],
                }),
                ..Message::default()
            }),
        }),
        ..Update::default()
    })
    .await;
}

async fn press_talk(r: &Rig) {
    press_as(r, ME, "t:tool-A", &["r:tool-A", "t:tool-A"]).await;
}

fn bodies(r: &Rig, method: &str) -> Vec<Value> {
    r.calls()
        .into_iter()
        .filter(|c| c.method == method)
        .map(|c| c.body)
        .collect()
}

fn data_of(body: &Value) -> Vec<String> {
    body["reply_markup"]["inline_keyboard"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|row| row.as_array().cloned().unwrap_or_default())
        .map(|b| b["callback_data"].as_str().unwrap_or_default().to_owned())
        .collect()
}

fn answer(r: &Rig) -> String {
    let a = bodies(r, "answerCallbackQuery");
    a.last().expect("버튼에 답하지 않았다")["text"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn greetings(r: &Rig) -> Vec<Value> {
    bodies(r, "sendMessage")
        .into_iter()
        .filter(|b| b["text"] == GREETING)
        .collect()
}

#[tokio::test]
async fn agent_alarms_carry_the_button() {
    let r = ready().await;
    for reason in [
        "done",
        "turn_failed",
        "waiting",
        "interrupted",
        "idle",
        "todo_stalled",
    ] {
        alarm(&r, reason).await;
        let b = bodies(&r, "sendMessage").pop().unwrap();
        assert_eq!(data_of(&b), ["r:tool-A", "t:tool-A"], "{reason}");
        assert_eq!(
            b["reply_markup"]["inline_keyboard"][0][1]["text"],
            "이어서 대화"
        );
    }
    for reason in ["cmd_done:5000", "cmd_failed:5000", "signaled", "text:끝"] {
        alarm(&r, reason).await;
        let b = bodies(&r, "sendMessage").pop().unwrap();
        assert_eq!(data_of(&b), ["r:tool-A"], "{reason}");
    }
}

#[tokio::test]
async fn no_button_without_topics() {
    let r = rig_with(false).await;
    alarm(&r, "done").await;
    let b = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(data_of(&b), ["r:tool-A"]);
}

#[tokio::test]
async fn press_opens_the_topic_with_a_sounding_greeting() {
    let r = ready().await;
    press_talk(&r).await;
    assert_eq!(*r.host.directs.lock().unwrap(), [AGENT]);
    assert_eq!(*r.host.attends.lock().unwrap(), ["tool-A|seen"]);
    assert_eq!(answer(&r), KO.direct_opened);
    let ed = bodies(&r, "editMessageReplyMarkup");
    assert_eq!(ed.len(), 1);
    assert_eq!(ed[0]["message_id"], ALARM_ID);
    assert_eq!(data_of(&ed[0]), ["t:tool-A"]);
    assert_eq!(r.queued(), 1, "맞추기를 넣지 않았다");

    r.set_rooms(Some(vec![room(ROOM, "빌드", true)]));
    r.reset();
    r.sync().await;
    assert_eq!(
        r.methods(),
        ["createForumTopic", "sendMessage", "sendMessage"]
    );
    let g = greetings(&r);
    assert_eq!(g.len(), 1);
    assert_eq!(g[0]["message_thread_id"], THREAD_BASE + 1);
    assert!(g[0].get("disable_notification").is_none(), "{}", g[0]);
    r.reset();
    r.sync().await;
    assert!(r.methods().is_empty(), "안내를 되풀이했다");
}

#[tokio::test]
async fn second_press_greets_in_the_same_topic() {
    let r = ready().await;
    r.set_rooms(Some(vec![room(ROOM, "빌드", true)]));
    press_talk(&r).await;
    r.sync().await;
    r.reset();
    press_as(&r, ME, "t:tool-A", &["t:tool-A"]).await;
    assert!(
        bodies(&r, "editMessageReplyMarkup").is_empty(),
        "바뀌지 않는 단추를 고쳤다"
    );
    r.sync().await;
    assert!(bodies(&r, "createForumTopic").is_empty());
    assert_eq!(greetings(&r).len(), 1);
}

#[tokio::test]
async fn the_agent_is_found_when_pressed() {
    let r = ready().await;
    alarm(&r, "done").await;
    set_online(
        &r,
        vec![
            agent("fpA-a1", "tool-B", "다른 탭"),
            agent("fpA-a9", TAB, "빌드"),
        ],
    );
    press_talk(&r).await;
    assert_eq!(*r.host.directs.lock().unwrap(), ["fpA-a9"]);
}

#[tokio::test]
async fn failures_say_why_and_change_nothing() {
    let r = ready().await;
    let check = |want: &str| {
        assert_eq!(answer(&r), want);
        assert!(r.host.attends.lock().unwrap().is_empty(), "{want}");
        assert!(bodies(&r, "editMessageReplyMarkup").is_empty(), "{want}");
    };
    for list in [
        Vec::new(),
        vec![agent(AGENT, "", "빌드")],
        vec![agent(AGENT, "tool-B", "빌드")],
    ] {
        set_online(&r, list);
        press_talk(&r).await;
        check("이 탭에 접속한 에이전트가 없습니다. PC 에서 에이전트를 다시 띄우세요.");
    }
    *r.host.online.lock().unwrap() = None;
    press_talk(&r).await;
    check(KO.direct_failed);
    set_online(&r, vec![agent(AGENT, TAB, "빌드")]);
    for (code, want) in [
        (
            "bad_request",
            "방이 너무 많습니다. 쓰지 않는 방에서 나간 뒤 다시 누르세요.",
        ),
        ("no_such_participant", KO.talk_gone),
        ("daemon_unavailable", KO.direct_failed),
    ] {
        *r.host.direct_error.lock().unwrap() = Some(code.into());
        press_talk(&r).await;
        check(want);
    }
    *r.host.direct_error.lock().unwrap() = None;
    r.st.set_chat_topics(false).unwrap();
    press_talk(&r).await;
    check("채팅 토픽이 꺼져 있습니다. PC 의 설정 ▸ Telegram 에서 켜세요.");
    assert!(r.host.directs.lock().unwrap().is_empty());
}

#[tokio::test]
async fn stranger_cannot_press() {
    let r = ready().await;
    press_as(&r, 77, "t:tool-A", &["t:tool-A"]).await;
    assert!(r.host.directs.lock().unwrap().is_empty());
    assert!(r.calls().is_empty());
}

#[tokio::test]
async fn read_and_clear_keep_the_button() {
    let r = ready().await;
    press_as(&r, ME, "r:tool-A", &["r:tool-A", "t:tool-A"]).await;
    let ed = bodies(&r, "editMessageReplyMarkup");
    assert_eq!(data_of(&ed[0]), ["t:tool-A"]);
    r.reset();
    alarm(&r, "done").await;
    alarm(&r, "cmd_done:5000").await;
    r.b.process(Item::Clear(TAB.into())).await;
    let mut left: Vec<Vec<String>> = bodies(&r, "editMessageReplyMarkup")
        .iter()
        .map(data_of)
        .collect();
    left.sort();
    assert_eq!(left, [Vec::<String>::new(), vec!["t:tool-A".to_owned()]]);
}

#[tokio::test]
async fn greeting_waits_for_the_topic() {
    let r = ready().await;
    r.set_rooms(Some(vec![room(ROOM, "빌드", true)]));
    press_talk(&r).await;
    r.fail(
        "createForumTopic",
        400,
        r#"{"ok":false,"error_code":400,"description":"Bad Request: nope"}"#,
    );
    r.sync().await;
    assert!(greetings(&r).is_empty());
    r.sync().await;
    assert_eq!(greetings(&r).len(), 1);
}

#[tokio::test]
async fn greeting_reopens_a_deleted_topic() {
    let r = ready().await;
    r.set_rooms(Some(vec![room(ROOM, "빌드", true)]));
    r.sync().await;
    press_talk(&r).await;
    r.reset();
    r.fail("sendMessage", 400, THREAD_GONE);
    r.sync().await;
    assert_eq!(bodies(&r, "createForumTopic").len(), 1);
    let g = greetings(&r);
    assert_eq!(g.len(), 2);
    assert_ne!(g[0]["message_thread_id"], g[1]["message_thread_id"]);
}

#[tokio::test]
async fn greeting_is_dropped_with_its_room() {
    let r = ready().await;
    press_talk(&r).await;
    r.sync().await;
    r.set_rooms(Some(vec![room(ROOM, "빌드", true)]));
    r.sync().await;
    assert!(greetings(&r).is_empty());
}
