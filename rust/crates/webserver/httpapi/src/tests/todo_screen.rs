use std::time::Duration;

use serde_json::{Value, json};

use super::attnenv::*;
use super::fakes::FakeWork;
use super::state_topics::{drain, sub};
use super::todos::{add, change, env, list, offer, report, settle};

const SETTLE: Duration = Duration::from_millis(400);
const TOPIC: &str = "todo:p1";

fn last(frames: &[Value]) -> Option<Value> {
    frames
        .iter()
        .rev()
        .find(|f| f["t"] == "full")
        .map(|f| f["data"].clone())
}

#[tokio::test]
async fn an_open_screen_follows_every_change() {
    let env = env();
    let out = sub(&env.srv, TOPIC).await;
    let first = last(&drain(&env.srv, &out)).expect("처음 상태가 오지 않았다");
    assert_eq!(first["items"], json!([]));
    assert_eq!(first["auto"], true);

    add(&env, "p1", "에이전트가 넣은 일").await;
    tokio::time::sleep(SETTLE).await;
    let v = last(&drain(&env.srv, &out)).expect("도구의 변경이 오지 않았다");
    assert_eq!(v["items"][0]["title"], "에이전트가 넣은 일");
    assert_eq!(v, list(&env).await, "GET 과 다르다");

    let off = json!({"id": "p1", "from": "p1", "on": false}).to_string();
    assert_eq!(post(&env.srv, "/api/todos/auto", &off).await.status, 200);
    tokio::time::sleep(SETTLE).await;
    let v = last(&drain(&env.srv, &out)).expect("자동 진행의 변경이 오지 않았다");
    assert_eq!(v["auto"], false);
}

#[tokio::test]
async fn another_todos_change_is_not_sent() {
    let env = env();
    let out = sub(&env.srv, TOPIC).await;
    drain(&env.srv, &out);
    let (status, _) = change(
        &env,
        json!({"id": "p2", "from": "p2", "op": "add", "title": "남의 일"}),
    )
    .await;
    assert_eq!(status, 200);
    tokio::time::sleep(SETTLE).await;
    assert!(last(&drain(&env.srv, &out)).is_none());
}

#[tokio::test]
async fn the_screen_of_a_missing_tool_is_told_it_is_gone() {
    let env = env();
    let out = sub(&env.srv, "todo:none").await;
    assert_eq!(last(&drain(&env.srv, &out)), Some(Value::Null));
}

#[tokio::test]
async fn the_view_says_why_a_change_waits() {
    let env = env();
    report(&env, "idle", "").await;
    assert_eq!(list(&env).await["waiting"], "");
    add(&env, "", "연결 전").await;
    assert_eq!(list(&env).await["waiting"], "unlinked");
    let o = offer(&env).await.expect("건네지 않았다");
    settle(&env, &o, "entered").await;
    assert_eq!(list(&env).await["waiting"], "");

    report(&env, "working", r#","promptId":"a""#).await;
    add(&env, "", "일하는 중").await;
    assert_eq!(list(&env).await["waiting"], "turn");
    report(
        &env,
        "idle",
        r#","promptId":"a","interruptSource":"user","interruptReason":"stop""#,
    )
    .await;
    assert_eq!(list(&env).await["waiting"], "stopped");
}

#[tokio::test]
async fn an_open_tab_follows_the_todo_to_the_next_session() {
    let blob = r#"{"windows":[{"id":"w","layout":{"type":"pane","id":"n","tabs":[{"id":"t","type":"todo","todoOf":"p1"},{"id":"u","type":"todo","todoOf":"p3"}]}}]}"#;
    let work = std::sync::Arc::new(FakeWork::with(blob, 1));
    let given = work.clone();
    let env = tracked_with(&["p1", "p2"], move |d| d.work = Some(given));
    add(&env, "", "남은 일").await;
    let body = json!({"from": "p1", "to": "p2"}).to_string();
    let r = post(&env.srv, "/api/todos/hand-over", &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
    let now: Value = serde_json::from_slice(&work.raw.lock().unwrap()).unwrap();
    let tabs = &now["windows"][0]["layout"]["tabs"];
    assert_eq!(tabs[0]["todoOf"], "p2");
    assert_eq!(tabs[1]["todoOf"], "p3");
}

#[tokio::test]
async fn the_overview_follows_every_agents_change() {
    let env = env();
    let out = sub(&env.srv, "todos").await;
    let first = last(&drain(&env.srv, &out)).expect("처음 상태가 오지 않았다");
    assert_eq!(first, json!({"todos": []}));
    for tool in ["p1", "p2"] {
        let (status, _) = change(
            &env,
            json!({"id": tool, "from": tool, "op": "add", "title": "일"}),
        )
        .await;
        assert_eq!(status, 200);
    }
    tokio::time::sleep(SETTLE).await;
    let v = last(&drain(&env.srv, &out)).expect("변경이 오지 않았다");
    assert_eq!(v["todos"][0]["toolId"], "p1");
    assert_eq!(v["todos"][1]["total"], 1);
}

#[tokio::test]
async fn a_screen_opened_again_shows_what_changed_while_it_was_closed() {
    let env = env();
    for topic in [TOPIC, "todos"] {
        let out = sub(&env.srv, topic).await;
        drain(&env.srv, &out);
        env.srv.topics.unsubscribe(1, topic);
    }
    add(&env, "p1", "닫은 사이의 일").await;
    tokio::time::sleep(SETTLE).await;
    let one = sub(&env.srv, TOPIC).await;
    let v = last(&drain(&env.srv, &one)).expect("목록이 오지 않았다");
    assert_eq!(v["items"][0]["title"], "닫은 사이의 일");
    let all = sub(&env.srv, "todos").await;
    let v = last(&drain(&env.srv, &all)).expect("모아 보기가 오지 않았다");
    assert_eq!(v["todos"][0]["total"], 1);
}
