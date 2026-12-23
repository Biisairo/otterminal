use std::time::Duration;

use serde_json::{Value, json};
use tokio::task::JoinHandle;

use super::attnenv::*;
use super::support::*;
use crate::inbox::Queue;

const WAIT: &str = "/api/tools/prompt/wait";
const RESULT: &str = "/api/tools/prompt/result";

fn env() -> Env {
    tracked(&["p1"])
}

fn wait(env: &Env, link: &str) -> JoinHandle<Value> {
    let srv = env.srv.clone();
    let target = format!("{WAIT}?id=p1&link={link}");
    tokio::spawn(async move {
        let r = get(&srv, &target).await;
        assert_eq!(r.status, 200, "{}", r.body);
        r.json()
    })
}

async fn pending(h: &JoinHandle<Value>) -> bool {
    tokio::time::sleep(Duration::from_millis(60)).await;
    !h.is_finished()
}

async fn open(env: &Env, link: &str) -> JoinHandle<Value> {
    let h = wait(env, link);
    assert!(pending(&h).await);
    h
}

async fn send(env: &Env, msg: &str) -> String {
    let body = json!({"to": "p1", "from": "p1", "message": msg}).to_string();
    let r = post(&env.srv, "/api/tools/message", &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
    r.json()["delivery"].as_str().unwrap().to_owned()
}

async fn report(env: &Env, extra: Value) {
    let mut body = json!({"toolId": "p1", "agent": "claude"});
    body.as_object_mut()
        .unwrap()
        .extend(extra.as_object().unwrap().clone());
    let r = post(&env.srv, "/api/tools/activity/set", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn activity(env: &Env, state: &str) {
    report(env, json!({"state": state})).await;
}

async fn interrupt(env: &Env, reason: &str) {
    report(
        env,
        json!({"state": "idle", "interruptSource": "user", "interruptReason": reason, "promptId": "q1"}),
    )
    .await;
}

async fn result(env: &Env, offer: &Value, result: &str) {
    let body = json!({"id": "p1", "link": "a", "offer": offer["offer"]["id"], "result": result, "reason": "r"});
    let r = post(&env.srv, RESULT, &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn state(env: &Env) -> String {
    let r = get(&env.srv, "/api/tools/activity/get?id=p1").await;
    r.json()["state"].as_str().unwrap_or_default().to_owned()
}

fn text(v: &Value) -> &str {
    v["offer"]["text"].as_str().unwrap_or_default()
}

fn no_paste(env: &Env) {
    assert!(env.io.pastes.lock().unwrap().is_empty());
}

#[tokio::test]
async fn idle_tool_gets_message_as_agent_prompt() {
    let env = env();
    let w = open(&env, "a").await;
    assert_eq!(send(&env, "하나").await, "queued");
    let got = w.await.unwrap();
    assert!(text(&got).starts_with("[OTTERMINAL-AGENT-MSG from=p1 to=p1 "));
    assert_eq!(got["offer"]["asUser"], false);
    no_paste(&env);
}

#[tokio::test]
async fn open_turn_holds_and_end_joins_in_order() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "하나").await;
    send(&env, "둘").await;
    assert!(pending(&w).await);
    activity(&env, "done").await;
    let got = w.await.unwrap();
    let parts: Vec<&str> = text(&got).split("\n\n[OTTERMINAL-AGENT-MSG").collect();
    assert_eq!(parts.len(), 2, "{got}");
    assert!(parts[0].contains("하나") && parts[1].contains("둘"));
}

#[tokio::test]
async fn user_queue_goes_first_and_agent_queue_after_that_turn() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "에이전트").await;
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    activity(&env, "done").await;
    let first = w.await.unwrap();
    assert_eq!(text(&first), "사용자");
    assert_eq!(first["offer"]["asUser"], true);
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    result(&env, &first, "entered").await;
    assert!(pending(&w).await);
    activity(&env, "done").await;
    let second = w.await.unwrap();
    assert!(text(&second).contains("에이전트"));
    assert_eq!(second["offer"]["asUser"], false);
}

#[tokio::test]
async fn request_cannot_choose_the_user_queue() {
    let env = env();
    let w = open(&env, "a").await;
    let body = json!({"to": "p1", "from": "p1", "message": "x", "asUser": true, "queue": "user"});
    post(&env.srv, "/api/tools/message", &body.to_string()).await;
    assert_eq!(w.await.unwrap()["offer"]["asUser"], false);
}

#[tokio::test]
async fn nothing_more_is_handed_before_the_result() {
    let env = env();
    let w = open(&env, "a").await;
    send(&env, "하나").await;
    let first = w.await.unwrap();
    let w = open(&env, "a").await;
    send(&env, "둘").await;
    assert!(pending(&w).await);
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert!(pending(&w).await);
    result(&env, &first, "entered").await;
    assert!(text(&w.await.unwrap()).contains("둘"));
}

#[tokio::test]
async fn handed_message_keeps_tool_working_until_its_turn_ends() {
    let env = env();
    activity(&env, "working").await;
    activity(&env, "done").await;
    let w = open(&env, "a").await;
    send(&env, "하나").await;
    let got = w.await.unwrap();
    assert_eq!(state(&env).await, "working");
    result(&env, &got, "entered").await;
    assert_eq!(state(&env).await, "working");
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert_eq!(state(&env).await, "done");
}

#[tokio::test]
async fn dropped_message_returns_to_front_and_waits_for_next_turn_end() {
    let env = env();
    let w = open(&env, "a").await;
    send(&env, "하나").await;
    let got = w.await.unwrap();
    let w = open(&env, "a").await;
    result(&env, &got, "dropped").await;
    assert_eq!(send(&env, "둘").await, "held");
    assert!(pending(&w).await);
    activity(&env, "working").await;
    activity(&env, "done").await;
    let again = w.await.unwrap();
    let t = text(&again);
    assert!(t.find("하나").unwrap() < t.find("둘").unwrap(), "{t}");
    let w = open(&env, "a").await;
    result(&env, &again, "dropped").await;
    assert!(pending(&w).await);
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert_eq!(text(&w.await.unwrap()), t);
}

#[tokio::test]
async fn user_interrupt_holds_both_queues_until_next_turn_ends() {
    for reason in ["stop", "permission_denied"] {
        let env = env();
        let w = open(&env, "a").await;
        activity(&env, "working").await;
        interrupt(&env, reason).await;
        assert_eq!(send(&env, "에이전트").await, "held");
        env.srv.inbox.enqueue("p1", Queue::User, "사용자");
        assert!(pending(&w).await, "{reason}");
        activity(&env, "working").await;
        activity(&env, "done").await;
        assert_eq!(text(&w.await.unwrap()), "사용자", "{reason}");
    }
}

#[tokio::test]
async fn newer_link_closes_older_for_good() {
    let env = env();
    let old = open(&env, "a").await;
    let new = open(&env, "b").await;
    assert_eq!(old.await.unwrap()["closed"], true);
    assert_eq!(wait(&env, "a").await.unwrap()["closed"], true);
    assert!(pending(&new).await);
    send(&env, "하나").await;
    assert!(text(&new.await.unwrap()).contains("하나"));
}

#[tokio::test]
async fn lost_link_requeues_unless_the_turn_started() {
    for started in [false, true] {
        let env = env();
        let w = open(&env, "a").await;
        send(&env, "하나").await;
        w.await.unwrap();
        if started {
            activity(&env, "working").await;
            activity(&env, "done").await;
        }
        let w = wait(&env, "b");
        assert_eq!(pending(&w).await, started);
        w.abort();
    }
}

#[tokio::test]
async fn new_session_drops_messages_but_keeps_link() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "옛 글").await;
    activity(&env, "ended").await;
    activity(&env, "idle").await;
    assert!(pending(&w).await);
    assert_eq!(send(&env, "새 글").await, "queued");
    let got = w.await.unwrap();
    assert!(text(&got).contains("새 글") && !text(&got).contains("옛 글"));
}

#[tokio::test]
async fn status_shows_link_and_waiting_messages() {
    let env = env();
    let read = || async {
        let v = get(&env.srv, "/api/tools/activity/get?id=p1").await.json();
        (v["linked"].as_bool(), v["queued"].as_u64())
    };
    assert_eq!(read().await, (None, None));
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "하나").await;
    env.srv.inbox.enqueue("p1", Queue::User, "둘");
    assert_eq!(read().await, (Some(true), Some(2)));
    w.abort();
}

#[tokio::test]
async fn unknown_offer_and_tool() {
    let env = env();
    result(&env, &json!({"offer": {"id": "none"}}), "entered").await;
    let r = get(&env.srv, &format!("{WAIT}?id=nobody&link=a")).await;
    assert_eq!(r.status, 404, "{}", r.body);
    let r = get(&env.srv, &format!("{WAIT}?id=p1")).await;
    assert_eq!(r.status, 400, "{}", r.body);
}
