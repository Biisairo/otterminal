use std::sync::{Arc, Mutex};
use std::time::Duration;

use otter_gocompat::json::RawMessage;
use otter_shared_chatwire as chatwire;
use otter_shared_toolipc::{ChatParams, ChatResult};
use otter_webserver_domain_telegram::Host;
use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::attnenv::*;
use super::support::*;
use crate::ChatDaemon;
use crate::telegram_api::TelegramHost;

const NOTE: &str = "note";

#[derive(Default)]
struct Room {
    got: Mutex<Vec<ChatParams>>,
    refuse: bool,
    images: usize,
}

impl ChatDaemon for Room {
    fn chat_ready(&self) -> bool {
        true
    }
    fn chat(&self, p: ChatParams) -> Result<ChatResult, String> {
        let args: Value = serde_json::from_slice(&p.args.0).unwrap_or_default();
        let op = p.op.clone();
        self.got.lock().unwrap().push(p);
        if self.refuse && op == chatwire::OP_SEND {
            return Ok(ChatResult {
                error: Some(chatwire::Error {
                    code: "not_in_room".into(),
                    message: "g1".into(),
                }),
                ..Default::default()
            });
        }
        let v = match op.as_str() {
            chatwire::OP_STATE => json!({"me": {"id": "n1-u1", "kind": "user"}, "rooms": [
                {"id": "g1", "kind": "group", "people": [
                    {"id": "n1-u1", "kind": "user"},
                    {"id": "n1-a1", "kind": "agent", "tool": "p1"},
                    {"id": "n1-a2", "kind": "agent", "tool": "p2"},
                    {"id": "n2-a9", "kind": "agent"}]},
                {"id": "g2", "kind": "group", "people": [
                    {"id": "n1-u1", "kind": "user"},
                    {"id": "n1-a3", "kind": "agent", "tool": "p3"}]}]}),
            chatwire::OP_SEND => json!({"ok": true, "msg": {
                "id": "m1", "room": args["room"], "from": "n1-u1", "fromKind": "user",
                "text": args["text"], "call": args.get("call").cloned().unwrap_or(json!([])),
                "images": vec![json!({"id": "i", "node": "n1"}); self.images]}}),
            _ => json!({"ok": true}),
        };
        Ok(ChatResult {
            result: RawMessage(v.to_string().into_bytes()),
            ..Default::default()
        })
    }
}

impl Room {
    fn notes(&self) -> Vec<Value> {
        self.got
            .lock()
            .unwrap()
            .iter()
            .filter(|p| p.op == NOTE)
            .map(|p| serde_json::from_slice(&p.args.0).unwrap())
            .collect()
    }
}

fn env(room: Room) -> (Env, Arc<Room>) {
    let room = Arc::new(room);
    let d = room.clone();
    let env = tracked_with(&["p1", "p2", "p3"], move |deps| deps.chat_daemon = Some(d));
    (env, room)
}

async fn settle() {
    tokio::time::sleep(Duration::from_millis(60)).await;
}

async fn open(env: &Env, tool: &str) -> JoinHandle<Value> {
    let srv = env.srv.clone();
    let target = format!("/api/tools/prompt/wait?id={tool}&link=a");
    let h = tokio::spawn(async move { get(&srv, &target).await.json() });
    settle().await;
    h
}

async fn say(env: &Env, body: Value) -> u16 {
    post(&env.srv, "/api/chat/send", &body.to_string())
        .await
        .status
}

async fn unread(env: &Env, total: i64, called: i64) {
    let body = json!({"id": "p1", "total": total, "called": called}).to_string();
    let r = post(&env.srv, "/api/tools/chat/unread", &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn activity(env: &Env, extra: Value) {
    let mut body = json!({"toolId": "p1", "agent": "claude"});
    body.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    let r = post(&env.srv, "/api/tools/activity/set", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn working(env: &Env) {
    activity(env, json!({"state": "working"})).await;
}

async fn done(env: &Env) {
    activity(env, json!({"state": "done"})).await;
}

async fn esc(env: &Env) {
    activity(
        env,
        json!({"state": "idle", "interruptSource": "user", "interruptReason": "stop", "promptId": "q1"}),
    )
    .await;
}

async fn result(env: &Env, offer: &Value, result: &str) {
    let body = json!({"id": "p1", "link": "a", "offer": offer["offer"]["id"], "result": result});
    let r = post(&env.srv, "/api/tools/prompt/result", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn offered(h: JoinHandle<Value>) -> Value {
    tokio::time::timeout(Duration::from_secs(3), h)
        .await
        .expect("글을 건네지 않는다")
        .unwrap()
}

fn text(v: &Value) -> &str {
    v["offer"]["text"].as_str().unwrap_or_default()
}

#[tokio::test]
async fn open_message_reaches_every_local_agent_of_the_room_as_user() {
    let (env, _) = env(Room::default());
    let (a, b, other) = (
        open(&env, "p1").await,
        open(&env, "p2").await,
        open(&env, "p3").await,
    );
    assert_eq!(
        say(&env, json!({"room": "g1", "text": "/clear 해 줘"})).await,
        200
    );
    for w in [a, b] {
        let got = offered(w).await;
        assert_eq!(got["offer"]["asUser"], true);
        let (head, body) = text(&got).split_once('\n').unwrap();
        assert_eq!(body, "/clear 해 줘");
        assert!(!head.starts_with('/'));
        for part in ["g1", "m1", "chat_send", "reply_to"] {
            assert!(head.contains(part), "{head}");
        }
    }
    settle().await;
    assert!(!other.is_finished());
    other.abort();
}

#[tokio::test]
async fn called_message_reaches_only_the_called_agent() {
    let (env, _) = env(Room::default());
    let (a, b) = (open(&env, "p1").await, open(&env, "p2").await);
    say(
        &env,
        json!({"room": "g1", "text": "너만", "call": ["n1-a2"]}),
    )
    .await;
    assert!(text(&offered(b).await).ends_with("너만"));
    settle().await;
    assert!(!a.is_finished());
    a.abort();
}

#[tokio::test]
async fn refused_message_is_not_submitted() {
    let (env, _) = env(Room {
        refuse: true,
        ..Room::default()
    });
    let a = open(&env, "p1").await;
    assert_ne!(say(&env, json!({"room": "g1", "text": "x"})).await, 200);
    settle().await;
    assert!(!a.is_finished());
    a.abort();
}

#[tokio::test]
async fn image_count_goes_with_the_text() {
    let (env, _) = env(Room {
        images: 2,
        ..Room::default()
    });
    let a = open(&env, "p1").await;
    say(&env, json!({"room": "g1", "text": "봐"})).await;
    let got = offered(a).await;
    assert!(text(&got).contains("봐"));
    assert!(text(&got).contains("이미지 2장") && text(&got).contains("chat_read"));
}

#[tokio::test]
async fn telegram_topic_message_takes_the_same_way() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    let host = TelegramHost(Arc::downgrade(&env.srv));
    tokio::task::spawn_blocking(move || host.chat_send("g1", "토픽 글", &[], "", &[]))
        .await
        .unwrap()
        .unwrap();
    let got = offered(a).await;
    assert_eq!(got["offer"]["asUser"], true);
    assert!(text(&got).ends_with("토픽 글"));
}

#[tokio::test]
async fn chat_and_telegram_messages_enter_the_open_turn() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    working(&env).await;
    say(&env, json!({"room": "g1", "text": "웹 글"})).await;
    let web = offered(a).await;
    assert!(text(&web).ends_with("웹 글"));
    let a = open(&env, "p1").await;
    result(&env, &web, "entered").await;
    let host = TelegramHost(Arc::downgrade(&env.srv));
    tokio::task::spawn_blocking(move || host.chat_send("g1", "토픽 글", &[], "", &[]))
        .await
        .unwrap()
        .unwrap();
    let topic = offered(a).await;
    assert!(text(&topic).ends_with("토픽 글"));
    for got in [web, topic] {
        assert_eq!(got["offer"]["asUser"], true);
        assert_eq!(got["offer"]["mid"], true);
    }
}

#[tokio::test]
async fn unread_count_goes_as_agent_prompt_with_the_latest_numbers() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    working(&env).await;
    unread(&env, 1, 0).await;
    unread(&env, 3, 2).await;
    settle().await;
    assert!(!a.is_finished());
    done(&env).await;
    let got = offered(a).await;
    assert_eq!(got["offer"]["asUser"], false);
    assert_eq!(text(&got).matches("[otterminal chat]").count(), 1);
    assert!(text(&got).contains("3건") && text(&got).contains("2건"));
}

#[tokio::test]
async fn unread_count_is_dropped_when_everything_was_read() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    working(&env).await;
    unread(&env, 1, 1).await;
    unread(&env, 0, 0).await;
    done(&env).await;
    settle().await;
    assert!(!a.is_finished());
    a.abort();
}

#[tokio::test]
async fn refused_unread_count_comes_back_after_the_next_turn() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    unread(&env, 2, 0).await;
    let first = offered(a).await;
    let a = open(&env, "p1").await;
    result(&env, &first, "dropped").await;
    working(&env).await;
    done(&env).await;
    assert_eq!(text(&offered(a).await), text(&first));
}

#[tokio::test]
async fn user_text_goes_before_the_unread_count() {
    let (env, _) = env(Room::default());
    let a = open(&env, "p1").await;
    working(&env).await;
    unread(&env, 1, 0).await;
    say(&env, json!({"room": "g1", "text": "먼저"})).await;
    done(&env).await;
    let got = offered(a).await;
    assert!(text(&got).ends_with("먼저") && !text(&got).contains("[otterminal chat]"));
}

#[tokio::test]
async fn deferred_message_is_told_once_until_it_enters() {
    let (env, room) = env(Room::default());
    let a = open(&env, "p1").await;
    working(&env).await;
    esc(&env).await;
    say(
        &env,
        json!({"room": "g1", "text": "하나", "call": ["n1-a1"]}),
    )
    .await;
    say(&env, json!({"room": "g1", "text": "둘", "call": ["n1-a1"]})).await;
    settle().await;
    let notes = room.notes();
    assert_eq!(notes.len(), 1, "{notes:?}");
    assert_eq!(
        (&notes[0]["tool"], &notes[0]["room"], &notes[0]["reply"]),
        (&json!("p1"), &json!("g1"), &json!("m1"))
    );
    assert!(!notes[0]["text"].as_str().unwrap().is_empty());
    working(&env).await;
    done(&env).await;
    let got = offered(a).await;
    assert!(text(&got).contains("하나") && text(&got).contains("둘"));
    result(&env, &got, "entered").await;
    working(&env).await;
    esc(&env).await;
    say(&env, json!({"room": "g1", "text": "셋", "call": ["n1-a1"]})).await;
    settle().await;
    assert_eq!(room.notes().len(), 2);
}

#[tokio::test]
async fn message_caught_by_esc_or_refused_is_told() {
    for result_first in [false, true] {
        let (env, room) = self::env(Room::default());
        let a = open(&env, "p1").await;
        working(&env).await;
        say(
            &env,
            json!({"room": "g1", "text": "대기", "call": ["n1-a1"]}),
        )
        .await;
        let got = offered(a).await;
        assert!(room.notes().is_empty());
        if result_first {
            result(&env, &got, "missed").await;
            esc(&env).await;
        } else {
            esc(&env).await;
            result(&env, &got, "missed").await;
        }
        settle().await;
        assert_eq!(room.notes().len(), 1, "{result_first}");
    }

    let (env, room) = self::env(Room::default());
    let a = open(&env, "p1").await;
    say(
        &env,
        json!({"room": "g1", "text": "거절", "call": ["n1-a1"]}),
    )
    .await;
    let got = offered(a).await;
    result(&env, &got, "dropped").await;
    settle().await;
    assert_eq!(room.notes().len(), 1);
}

#[tokio::test]
async fn unread_for_unknown_tool_is_refused() {
    let (env, _) = env(Room::default());
    let r = post(
        &env.srv,
        "/api/tools/chat/unread",
        r#"{"id":"nobody","total":1}"#,
    )
    .await;
    assert_eq!(r.status, 404, "{}", r.body);
}

#[tokio::test]
async fn message_for_a_tab_without_link_is_told_once_and_kept() {
    let (env, room) = env(Room::default());
    say(
        &env,
        json!({"room": "g1", "text": "하나", "call": ["n1-a1"]}),
    )
    .await;
    say(&env, json!({"room": "g1", "text": "둘", "call": ["n1-a1"]})).await;
    settle().await;
    let notes = room.notes();
    assert_eq!(notes.len(), 1, "{notes:?}");
    assert!(notes[0]["text"].as_str().unwrap().contains("연결"));
    let got = offered(open(&env, "p1").await).await;
    assert!(text(&got).contains("하나") && text(&got).contains("둘"));
    assert!(env.io.pastes.lock().unwrap().is_empty());
}

#[test]
fn chat_head_is_the_line_the_mod_reads() {
    let mod_test = include_str!("../../../../shared/runtime/tests/agentmod/register.test.ts");
    let m = chatwire::Message {
        room: "r1".into(),
        id: "m1".into(),
        ..chatwire::Message::default()
    };
    let text = crate::chat_api::user_chat_text(&m);
    let head = text.lines().next().unwrap();
    assert!(
        mod_test.contains(&format!("const HEAD = '{head}'")),
        "{head}"
    );
}

#[tokio::test]
async fn unanswered_chat_is_told_as_a_reply_and_changes_nothing() {
    let (env, room) = env(Room::default());
    let a = open(&env, "p1").await;
    done(&env).await;
    let body = json!({"id": "p1", "link": "a", "unanswered": {"room": "g1", "id": "m1"}});
    let r = post(&env.srv, "/api/tools/prompt/result", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
    settle().await;
    let notes = room.notes();
    assert_eq!(notes.len(), 1, "{notes:?}");
    assert_eq!(
        (&notes[0]["tool"], &notes[0]["room"], &notes[0]["reply"]),
        (&json!("p1"), &json!("g1"), &json!("m1"))
    );
    assert!(notes[0]["text"].as_str().unwrap().contains("답하지 않고"));
    say(
        &env,
        json!({"room": "g1", "text": "다음", "call": ["n1-a1"]}),
    )
    .await;
    assert!(text(&offered(a).await).contains("다음"));
}
