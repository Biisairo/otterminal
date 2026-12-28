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
        let r = tokio::time::timeout(Duration::from_secs(5), get(&srv, &target))
            .await
            .expect("글을 건네지 않는다");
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
async fn open_turn_takes_user_texts_in_order() {
    for turn in ["working", "waiting"] {
        let env = env();
        let w = open(&env, "a").await;
        activity(&env, turn).await;
        env.srv.inbox.enqueue("p1", Queue::User, "하나");
        let first = w.await.unwrap();
        assert_eq!(text(&first), "하나");
        assert_eq!(first["offer"]["mid"], true);
        assert_eq!(first["offer"]["asUser"], true);
        let w = open(&env, "a").await;
        env.srv.inbox.enqueue("p1", Queue::User, "둘");
        env.srv.inbox.enqueue("p1", Queue::User, "셋");
        assert!(pending(&w).await);
        result(&env, &first, "entered").await;
        let second = w.await.unwrap();
        assert_eq!(text(&second), "둘\n\n셋");
        assert_eq!(second["offer"]["mid"], true);
        assert_eq!(second["offer"]["asUser"], true);
        result(&env, &second, "entered").await;
        activity(&env, "working").await;
        activity(&env, "done").await;
        assert_eq!(state(&env).await, "done", "{turn}");
    }
}

#[tokio::test]
async fn open_turn_takes_the_user_queue_first_and_never_mixes_the_two() {
    let env = env();
    activity(&env, "working").await;
    env.srv.inbox.mark_by_link("p1");
    send(&env, "에이전트").await;
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    let first = wait(&env, "a").await.unwrap();
    assert_eq!(text(&first), "사용자");
    assert_eq!(first["offer"]["asUser"], true);
    assert_eq!(first["offer"]["mid"], true);
    let w = open(&env, "a").await;
    result(&env, &first, "entered").await;
    let second = w.await.unwrap();
    assert!(text(&second).contains("에이전트") && !text(&second).contains("사용자"));
    assert_eq!(second["offer"]["asUser"], false);
    assert_eq!(second["offer"]["mid"], true);
}

#[tokio::test]
async fn missed_user_text_goes_first_when_that_turn_ends() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    let got = w.await.unwrap();
    let w = open(&env, "a").await;
    result(&env, &got, "missed").await;
    send(&env, "에이전트").await;
    assert!(pending(&w).await);
    activity(&env, "done").await;
    let again = w.await.unwrap();
    assert_eq!(text(&again), "사용자");
    assert_eq!(again["offer"]["asUser"], true);
    assert!(again["offer"]["mid"].is_null(), "{again}");
}

#[tokio::test]
async fn open_turn_takes_agent_messages_one_offer_at_a_time() {
    for turn in ["working", "waiting"] {
        let env = env();
        let w = open(&env, "a").await;
        activity(&env, turn).await;
        assert_eq!(send(&env, "하나").await, "queued");
        let first = w.await.unwrap();
        assert!(text(&first).contains("하나"));
        assert_eq!(first["offer"]["mid"], true);
        assert_eq!(first["offer"]["asUser"], false);
        let w = open(&env, "a").await;
        send(&env, "둘").await;
        send(&env, "셋").await;
        assert!(pending(&w).await);
        result(&env, &first, "entered").await;
        let second = w.await.unwrap();
        assert_eq!(second["offer"]["mid"], true);
        let t = text(&second);
        assert!(t.find("둘").unwrap() < t.find("셋").unwrap(), "{t}");
        result(&env, &second, "entered").await;
        activity(&env, "working").await;
        activity(&env, "done").await;
        assert_eq!(state(&env).await, "done", "{turn}");
    }
}

#[tokio::test]
async fn unread_count_waits_for_the_end_of_the_turn_others_enter() {
    let env = env();
    let mut w = open(&env, "a").await;
    activity(&env, "working").await;
    env.srv.inbox.set_unread("p1", 2, 1);
    assert!(pending(&w).await);
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    send(&env, "하나").await;
    for part in ["사용자", "하나"] {
        let got = w.await.unwrap();
        assert!(text(&got).contains(part), "{got}");
        assert!(!text(&got).contains("읽지 않은"), "{got}");
        w = open(&env, "a").await;
        result(&env, &got, "entered").await;
    }
    assert!(pending(&w).await);
    activity(&env, "done").await;
    let last = w.await.unwrap();
    assert!(text(&last).contains("읽지 않은"));
    assert!(last["offer"]["mid"].is_null(), "{last}");
}

#[tokio::test]
async fn missed_message_is_handed_when_that_turn_ends() {
    for done_first in [false, true] {
        let env = env();
        let w = open(&env, "a").await;
        activity(&env, "working").await;
        send(&env, "하나").await;
        let got = w.await.unwrap();
        let w = open(&env, "a").await;
        if done_first {
            activity(&env, "done").await;
            assert_eq!(state(&env).await, "working");
            assert!(pending(&w).await);
            result(&env, &got, "missed").await;
        } else {
            result(&env, &got, "missed").await;
            activity(&env, "working").await;
            assert_eq!(send(&env, "둘").await, "queued");
            assert!(pending(&w).await);
            activity(&env, "done").await;
        }
        let again = w.await.unwrap();
        assert!(text(&again).starts_with(text(&got)), "{again}");
        assert!(again["offer"]["mid"].is_null(), "{again}");
        assert_eq!(state(&env).await, "working");
        activity(&env, "working").await;
        result(&env, &again, "entered").await;
        let w = open(&env, "a").await;
        send(&env, "셋").await;
        assert_eq!(w.await.unwrap()["offer"]["mid"], true);
    }
}

#[tokio::test]
async fn interrupted_turn_returns_its_mid_message_until_the_next_turn_ends() {
    for (reason, outcome) in [("stop", "dropped"), ("permission_denied", "missed")] {
        for result_first in [false, true] {
            let env = env();
            let w = open(&env, "a").await;
            activity(&env, "working").await;
            send(&env, "하나").await;
            let got = w.await.unwrap();
            let w = open(&env, "a").await;
            if result_first {
                result(&env, &got, outcome).await;
                interrupt(&env, reason).await;
            } else {
                interrupt(&env, reason).await;
                result(&env, &got, outcome).await;
            }
            assert_eq!(state(&env).await, "idle", "{reason}");
            assert!(pending(&w).await, "{reason}");
            activity(&env, "working").await;
            assert!(pending(&w).await, "{reason}");
            activity(&env, "done").await;
            assert_eq!(text(&w.await.unwrap()), text(&got), "{reason}");
        }
    }
}

#[tokio::test]
async fn mid_message_that_opened_a_turn_keeps_the_tool_working() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "하나").await;
    let got = w.await.unwrap();
    activity(&env, "done").await;
    result(&env, &got, "entered").await;
    assert_eq!(state(&env).await, "working");
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert_eq!(state(&env).await, "done");
}

#[tokio::test]
async fn lost_link_requeues_a_mid_message_though_the_turn_works_on() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "하나").await;
    let got = w.await.unwrap();
    activity(&env, "working").await;
    let again = wait(&env, "b").await.unwrap();
    assert_eq!(text(&again), text(&got));
    assert_eq!(again["offer"]["mid"], true);
}

#[tokio::test]
async fn user_queue_goes_first_and_agent_queue_after_that_turn() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    interrupt(&env, "stop").await;
    send(&env, "에이전트").await;
    env.srv.inbox.enqueue("p1", Queue::User, "사용자");
    activity(&env, "working").await;
    activity(&env, "done").await;
    let first = w.await.unwrap();
    assert_eq!(text(&first), "사용자");
    assert_eq!(first["offer"]["asUser"], true);
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    assert!(pending(&w).await);
    result(&env, &first, "entered").await;
    let second = w.await.unwrap();
    assert!(text(&second).contains("에이전트"));
    assert_eq!(second["offer"]["asUser"], false);
    assert_eq!(second["offer"]["mid"], true);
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
async fn new_session_keeps_messages_and_link() {
    let env = env();
    let w = open(&env, "a").await;
    activity(&env, "working").await;
    send(&env, "옛 글").await;
    let old = w.await.unwrap();
    assert_eq!(old["offer"]["mid"], true);
    let w = open(&env, "a").await;
    activity(&env, "ended").await;
    result(&env, &old, "missed").await;
    assert!(pending(&w).await);
    activity(&env, "idle").await;
    let got = w.await.unwrap();
    assert!(text(&got).contains("옛 글"));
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
    env.srv.inbox.enqueue("p1", Queue::User, "하나");
    env.srv.inbox.enqueue("p1", Queue::User, "둘");
    env.srv.inbox.enqueue("p1", Queue::User, "셋");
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
