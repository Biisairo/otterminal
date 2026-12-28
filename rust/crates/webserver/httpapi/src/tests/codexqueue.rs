use std::time::Duration;

use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::attnenv::*;
use super::support::*;
use crate::inbox::{ChatRef, Queue};
use otter_shared_toolhub::TurnNote;

const WAIT: &str = "/api/tools/prompt/wait";
const RESULT: &str = "/api/tools/prompt/result";

fn env() -> Env {
    let env = tracked(&["p1"]);
    env.io.set_foreground("p1", "codex");
    env
}

async fn open(env: &Env) -> JoinHandle<Value> {
    let srv = env.srv.clone();
    let h = tokio::spawn(async move {
        let target = format!("{WAIT}?id=p1&link=a&queue=1");
        let r = tokio::time::timeout(Duration::from_secs(5), get(&srv, &target))
            .await
            .expect("글을 건네지 않는다");
        assert_eq!(r.status, 200, "{}", r.body);
        r.json()["offer"].clone()
    });
    tokio::time::sleep(Duration::from_millis(60)).await;
    h
}

async fn pending(h: &JoinHandle<Value>) -> bool {
    tokio::time::sleep(Duration::from_millis(60)).await;
    !h.is_finished()
}

async fn send(env: &Env, msg: &str) -> String {
    let body = json!({"to": "p1", "from": "p1", "message": msg}).to_string();
    let r = post(&env.srv, "/api/tools/message", &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(env.io.pastes.lock().unwrap().is_empty(), "입력창에 넣었다");
    r.json()["delivery"].as_str().unwrap().to_owned()
}

async fn report(env: &Env, session: &str, state: &str, extra: Value) {
    let mut body = json!({"toolId": "p1", "agent": "codex", "sessionId": session, "state": state});
    body.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    let r = post(&env.srv, "/api/tools/activity/set", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn prompt(env: &Env, session: &str, text: &str) {
    report(env, session, "working", json!({"detail": text})).await;
}

async fn done(env: &Env, session: &str) {
    report(env, session, "done", json!({})).await;
}

async fn interrupt(env: &Env, session: &str) {
    report(env, session, "idle", json!({"interruptSource": "other"})).await;
}

async fn result(env: &Env, offer: &Value, result: &str) {
    let body = json!({"id": "p1", "link": "a", "offer": offer["id"], "result": result});
    let r = post(&env.srv, RESULT, &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

fn text(v: &Value) -> &str {
    v["text"].as_str().unwrap_or_default()
}

async fn linked(env: &Env) -> bool {
    let r = get(&env.srv, "/api/tools/activity/get?id=p1").await;
    r.json()["linked"] == json!(true)
}

async fn started(env: &Env) -> JoinHandle<Value> {
    let w = open(env).await;
    prompt(env, "s1", "첫 말").await;
    done(env, "s1").await;
    w
}

#[tokio::test]
async fn message_waits_for_the_first_turn() {
    let env = env();
    let w = open(&env).await;
    assert_eq!(send(&env, "하나").await, "held");
    report(&env, "s1", "idle", json!({})).await;
    assert!(pending(&w).await, "세션이 저장되기 전에 건넸다");
    assert!(!linked(&env).await);
    prompt(&env, "s1", "첫 말").await;
    let got = w.await.unwrap();
    assert!(text(&got).contains("하나"), "{got}");
    assert_eq!(got["session"], "s1");
    assert!(linked(&env).await);
}

#[tokio::test]
async fn messages_go_at_once_and_the_rest_after_the_turn() {
    let env = env();
    let w = started(&env).await;
    prompt(&env, "s1", "둘째 말").await;
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    assert!(pending(&w).await, "턴 도중에 사용자 글을 넣었다");
    assert_eq!(send(&env, "하나").await, "queued");
    let first = w.await.unwrap();
    assert!(text(&first).contains("하나") && !text(&first).contains("사용자"));
    let w = open(&env).await;
    result(&env, &first, "queued").await;
    done(&env, "s1").await;
    assert!(pending(&w).await, "앞 글이 들어가기 전에 다음 글을 넣었다");
    prompt(&env, "s1", text(&first)).await;
    assert!(pending(&w).await);
    done(&env, "s1").await;
    assert_eq!(text(&w.await.unwrap()), "사용자");
}

#[tokio::test]
async fn prompt_seen_before_the_result_counts_as_entered() {
    let env = env();
    let w = started(&env).await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    let w = open(&env).await;
    prompt(&env, "s1", text(&first)).await;
    result(&env, &first, "queued").await;
    done(&env, "s1").await;
    send(&env, "둘").await;
    let got = w.await.unwrap();
    assert!(
        text(&got).contains("둘") && !text(&got).contains("하나"),
        "{got}"
    );
}

#[tokio::test]
async fn interrupt_holds_until_the_next_turn_ends() {
    let env = env();
    let w = started(&env).await;
    prompt(&env, "s1", "둘째 말").await;
    interrupt(&env, "s1").await;
    assert_eq!(send(&env, "하나").await, "held");
    assert!(pending(&w).await, "멈춘 codex 의 큐에 넣었다");
    prompt(&env, "s1", "셋째 말").await;
    done(&env, "s1").await;
    assert!(text(&w.await.unwrap()).contains("하나"));
}

#[tokio::test]
async fn refused_message_returns_and_is_tried_after_the_next_turn() {
    let env = env();
    let w = started(&env).await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    let w = open(&env).await;
    result(&env, &first, "dropped").await;
    assert_eq!(send(&env, "둘").await, "held");
    assert!(pending(&w).await);
    prompt(&env, "s1", "말").await;
    done(&env, "s1").await;
    let got = w.await.unwrap();
    assert!(
        text(&got).contains("하나") && text(&got).contains("둘"),
        "{got}"
    );
}

#[tokio::test]
async fn queued_message_is_not_given_twice_to_the_same_session() {
    let env = env();
    let w = started(&env).await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    result(&env, &first, "queued").await;
    report(&env, "s1", "ended", json!({})).await;
    let w = open(&env).await;
    prompt(&env, "s1", "이어서").await;
    done(&env, "s1").await;
    assert!(pending(&w).await, "큐에 든 글을 또 건넸다");
    prompt(&env, "s1", text(&first)).await;
    done(&env, "s1").await;
    send(&env, "둘").await;
    let got = w.await.unwrap();
    assert!(!text(&got).contains("하나"), "{got}");
}

#[tokio::test]
async fn queued_message_follows_to_a_new_session() {
    let env = env();
    let w = started(&env).await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    result(&env, &first, "queued").await;
    let w = open(&env).await;
    report(&env, "s2", "idle", json!({})).await;
    prompt(&env, "s2", "새 대화").await;
    let got = w.await.unwrap();
    assert!(text(&got).contains("하나"), "{got}");
    assert_eq!(got["session"], "s2");
}

#[tokio::test]
async fn unseen_prompt_stops_blocking_after_two_turns() {
    let env = env();
    let w = started(&env).await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    result(&env, &first, "queued").await;
    let w = open(&env).await;
    send(&env, "둘").await;
    done(&env, "s1").await;
    assert!(pending(&w).await);
    done(&env, "s1").await;
    let got = w.await.unwrap();
    assert!(
        text(&got).contains("둘") && !text(&got).contains("하나"),
        "{got}"
    );
}

const CHAT: &str = "[otterminal 채팅] 뭐 해?";

async fn chat_entered(env: &Env) -> JoinHandle<Value> {
    let w = started(env).await;
    let chat = ChatRef {
        room: "r1".to_owned(),
        id: "m1".to_owned(),
    };
    let _ = env.srv.inbox.enqueue_chat("p1", CHAT, chat);
    let offer = w.await.unwrap();
    assert_eq!(text(&offer), CHAT);
    let w = open(env).await;
    result(env, &offer, "queued").await;
    prompt(env, "s1", CHAT).await;
    w
}

fn end(env: &Env) -> Vec<ChatRef> {
    let note = TurnNote::default();
    let heard = env.srv.inbox.on_activity("p1", "done", &note, true);
    heard.unanswered
}

async fn answer(env: &Env, room: &str) {
    let body = json!({"id": "p1", "answered": room});
    let r = post(&env.srv, RESULT, &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

#[tokio::test]
async fn unanswered_chat_is_reminded_once_and_then_told() {
    let env = env();
    let w = chat_entered(&env).await;
    assert!(end(&env).is_empty());
    let reminder = w.await.unwrap();
    assert!(
        text(&reminder).contains(r#"room="r1", reply_to="m1""#),
        "{reminder}"
    );
    let w = open(&env).await;
    result(&env, &reminder, "queued").await;
    prompt(&env, "s1", text(&reminder)).await;
    let told = end(&env);
    assert_eq!(told.len(), 1);
    assert_eq!((told[0].room.as_str(), told[0].id.as_str()), ("r1", "m1"));
    assert!(end(&env).is_empty());
    assert!(pending(&w).await, "두 번 알렸다");
}

#[tokio::test]
async fn answered_or_stopped_chat_is_not_reminded() {
    let env1 = env();
    let w = chat_entered(&env1).await;
    answer(&env1, "r1").await;
    assert!(end(&env1).is_empty());
    assert!(pending(&w).await);
    let env2 = env();
    let w = chat_entered(&env2).await;
    interrupt(&env2, "s1").await;
    prompt(&env2, "s1", "이어서").await;
    assert!(end(&env2).is_empty());
    assert!(pending(&w).await);
}

#[tokio::test]
async fn answer_to_another_room_does_not_count() {
    let env = env();
    let w = chat_entered(&env).await;
    answer(&env, "r2").await;
    assert!(end(&env).is_empty());
    assert!(text(&w.await.unwrap()).contains("r1"));
}

#[tokio::test]
async fn late_answer_takes_the_waiting_reminder_back() {
    let env = env();
    let w = chat_entered(&env).await;
    w.abort();
    let _ = w.await;
    assert!(end(&env).is_empty());
    answer(&env, "r1").await;
    let w = open(&env).await;
    assert!(pending(&w).await, "답한 글을 다시 알렸다");
}

#[tokio::test]
async fn failed_turn_tells_at_once() {
    let env = env();
    let w = chat_entered(&env).await;
    let note = TurnNote {
        failed: true,
        ..TurnNote::default()
    };
    let heard = env.srv.inbox.on_activity("p1", "done", &note, false);
    assert_eq!(heard.unanswered.len(), 1);
    assert!(pending(&w).await);
}

#[tokio::test]
async fn todo_change_goes_through_the_queue() {
    let env = env();
    let w = started(&env).await;
    let v = super::todos::add(&env, "", "일").await;
    assert_eq!(v["delivery"], "queued", "{v}");
    assert!(text(&w.await.unwrap()).contains("[otterminal todo]"));
    assert!(env.io.pastes.lock().unwrap().is_empty());
}

#[tokio::test]
async fn known_session_is_used_when_the_server_comes_back() {
    let env = env();
    env.srv.note_session("p1", "codex", "s1");
    let w = open(&env).await;
    assert_eq!(send(&env, "하나").await, "queued");
    assert_eq!(w.await.unwrap()["session"], "s1");
}

#[tokio::test]
async fn codex_without_hooks_is_still_pasted() {
    let env = env();
    let body = json!({"toolId": "p1", "agent": "codex", "state": "done"}).to_string();
    post(&env.srv, "/api/tools/activity/set", &body).await;
    let body = json!({"to": "p1", "from": "p1", "message": "하나"}).to_string();
    let r = post(&env.srv, "/api/tools/message", &body).await;
    assert_eq!(r.json()["delivery"], "pasted");
}
