use std::time::Duration;

use otter_webserver_domain_run as run;
use serde_json::{Value, json};

use super::attnenv::*;
use super::support::*;

const CHANGE: &str = "/api/todos/change";

pub(super) fn env() -> Env {
    tracked(&["p1", "p2"])
}

async fn from_screen(env: &Env, body: &Value) -> Resp {
    let headers = [
        ("Content-Type", "application/json"),
        ("Origin", TEST_ORIGIN),
    ];
    call(&env.srv, "POST", CHANGE, &headers, &body.to_string(), LOCAL).await
}

pub(super) async fn change(env: &Env, body: Value) -> (u16, Value) {
    let r = from_screen(env, &body).await;
    (r.status, r.json())
}

pub(super) async fn add(env: &Env, from: &str, title: &str) -> Value {
    let (status, v) = change(
        env,
        json!({"id": "p1", "from": from, "op": "add", "title": title}),
    )
    .await;
    assert_eq!(status, 200, "{v}");
    v
}

pub(super) async fn list(env: &Env) -> Value {
    let r = get(&env.srv, "/api/todos?id=p1").await;
    assert_eq!(r.status, 200, "{}", r.body);
    r.json()
}

pub(super) async fn report(env: &Env, state: &str, extra: &str) {
    let r = post(
        &env.srv,
        "/api/tools/activity/set",
        &format!(r#"{{"toolId":"p1","state":"{state}","agent":"claude"{extra}}}"#),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}

pub(super) async fn offer(env: &Env) -> Option<Value> {
    let wait = get(&env.srv, "/api/tools/prompt/wait?id=p1&link=a");
    let r = tokio::time::timeout(Duration::from_millis(300), wait)
        .await
        .ok()?;
    assert_eq!(r.status, 200, "{}", r.body);
    Some(r.json()["offer"].clone())
}

pub(super) async fn settle(env: &Env, offer: &Value, result: &str) {
    let body = json!({"id": "p1", "link": "a", "offer": offer["id"], "result": result});
    let r = post(&env.srv, "/api/tools/prompt/result", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
}

pub(super) fn text(offer: &Value) -> &str {
    offer["text"].as_str().unwrap_or_default()
}

#[tokio::test]
async fn an_unknown_todo_is_an_empty_list() {
    let env = env();
    let v = list(&env).await;
    assert_eq!(v["items"], json!([]));
    assert_eq!(v["undelivered"], false);
}

#[tokio::test]
async fn a_user_edit_reaches_an_idle_claude_as_the_user() {
    let env = env();
    report(&env, "idle", "").await;
    let v = add(&env, "", "로그인 고치기").await;
    assert_eq!(v["delivery"], "held");
    assert_eq!(v["undelivered"], true);
    assert_eq!(v["items"][0]["title"], "로그인 고치기");
    let o = offer(&env).await.expect("건네지 않았다");
    assert_eq!(o["asUser"], true);
    assert!(text(&o).contains("사용자가 추가: 로그인 고치기"), "{o}");
    settle(&env, &o, "entered").await;
    assert_eq!(list(&env).await["undelivered"], false);
    report(&env, "working", "").await;
    report(&env, "done", "").await;
    let next = offer(&env).await.expect("이어 가게 하지 않았다");
    assert!(!text(&next).contains("추가: 로그인 고치기"), "두 번 건넸다");
}

#[tokio::test]
async fn another_agents_edit_weighs_the_same_but_names_the_agent() {
    let env = env();
    report(&env, "idle", "").await;
    add(&env, "p2", "동료가 맡긴 일").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert_eq!(o["asUser"], true);
    assert!(
        text(&o).contains("에이전트(p2)가 추가: 동료가 맡긴 일"),
        "{o}"
    );
    assert!(!text(&o).contains("사용자가 추가"), "{o}");
}

#[tokio::test]
async fn the_owners_own_edit_is_not_sent_back() {
    let env = env();
    report(&env, "idle", "").await;
    let v = add(&env, "p1", "내 일").await;
    assert_eq!(v["delivery"], "none");
    assert!(offer(&env).await.is_none());
}

#[tokio::test]
async fn edits_during_a_turn_arrive_once_when_it_ends() {
    let env = env();
    report(&env, "working", "").await;
    let v = add(&env, "", "처음").await;
    let item = v["items"][0].clone();
    let (status, v) = change(
        &env,
        json!({"id": "p1", "op": "edit", "item": item["id"], "rev": item["rev"], "patch": {"title": "나중"}}),
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert!(offer(&env).await.is_none(), "일하는 중에 건넸다");
    assert_eq!(list(&env).await["items"][0]["title"], "나중");
    report(&env, "done", "").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert_eq!(text(&o).matches("- 사용자가").count(), 1, "{o}");
    assert!(text(&o).contains("추가: 나중"), "{o}");
}

#[tokio::test]
async fn a_dropped_edit_waits_for_the_next_turn() {
    let env = env();
    report(&env, "idle", "").await;
    add(&env, "", "일").await;
    let o = offer(&env).await.expect("건네지 않았다");
    settle(&env, &o, "dropped").await;
    assert_eq!(list(&env).await["undelivered"], true);
    assert!(offer(&env).await.is_none(), "곧바로 되풀이했다");
    report(&env, "working", "").await;
    report(&env, "done", "").await;
    assert!(offer(&env).await.is_some());
}

#[tokio::test]
async fn an_edit_after_a_user_interrupt_is_deferred() {
    let env = env();
    report(&env, "working", r#","promptId":"a""#).await;
    report(
        &env,
        "idle",
        r#","promptId":"a","interruptSource":"user","interruptReason":"stop""#,
    )
    .await;
    assert_eq!(add(&env, "", "일").await["delivery"], "held");
    assert!(offer(&env).await.is_none(), "멈춘 에이전트를 깨웠다");
    report(&env, "working", r#","promptId":"b""#).await;
    report(&env, "done", r#","promptId":"b""#).await;
    assert!(offer(&env).await.is_some());
}

#[tokio::test]
async fn an_edit_outlives_the_session_and_reaches_the_next_one() {
    let env = env();
    report(&env, "working", "").await;
    add(&env, "", "일").await;
    report(&env, "ended", "").await;
    assert_eq!(list(&env).await["undelivered"], true);
    report(&env, "idle", "").await;
    assert!(offer(&env).await.is_some());
}

#[tokio::test]
async fn todo_goes_before_agent_messages() {
    let env = env();
    report(&env, "working", "").await;
    let r = post(
        &env.srv,
        "/api/tools/message",
        r#"{"to":"p1","from":"p2","message":"안부"}"#,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    add(&env, "", "일").await;
    report(&env, "done", "").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert!(text(&o).contains("일") && !text(&o).contains("안부"), "{o}");
    settle(&env, &o, "entered").await;
    report(&env, "working", "").await;
    report(&env, "done", "").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert_eq!(o["asUser"], false);
    assert!(text(&o).contains("안부"), "{o}");
}

#[tokio::test]
async fn codex_gets_the_edit_in_its_input_and_a_shell_does_not() {
    let env = env();
    env.io.set_foreground("p1", "zsh");
    assert_eq!(add(&env, "", "하나").await["delivery"], "held");
    assert!(env.io.pastes.lock().unwrap().is_empty(), "셸에 넣었다");
    env.io.set_foreground("p1", "codex");
    assert_eq!(add(&env, "", "둘").await["delivery"], "pasted");
    let got = env.io.pastes.lock().unwrap().clone();
    assert_eq!(got.len(), 1);
    assert!(
        got[0].1.contains("하나") && got[0].1.contains("둘"),
        "{got:?}"
    );
    assert_eq!(list(&env).await["undelivered"], false);
}

async fn refused(env: &Env, body: Value) -> (u16, String, Value) {
    let r = from_screen(env, &body).await;
    (r.status, r.header("X-Error-Code"), r.json())
}

#[tokio::test]
async fn refusals_carry_the_code_and_the_current_list() {
    let env = env();
    let v = add(&env, "p1", "일").await;
    let id = v["items"][0]["id"].clone();
    let (status, code, v) = refused(
        &env,
        json!({"id": "p1", "op": "remove", "item": id, "rev": 99}),
    )
    .await;
    assert_eq!((status, code.as_str()), (409, "stale_item"), "{v}");
    assert_eq!(v["todo"]["items"][0]["title"], "일");
    for (body, status, code) in [
        (
            json!({"id": "p1", "op": "add", "title": ""}),
            400,
            "bad_title",
        ),
        (
            json!({"id": "p1", "op": "move", "item": "x"}),
            404,
            "unknown_item",
        ),
        (json!({"id": "p1", "op": "fly"}), 400, "bad_request"),
        (
            json!({"id": "none", "op": "add", "title": "t"}),
            404,
            "not_found",
        ),
    ] {
        let (got, got_code, v) = refused(&env, body).await;
        assert_eq!((got, got_code.as_str()), (status, code), "{v}");
    }
}

#[tokio::test]
async fn a_dead_tools_todo_goes_but_a_run_members_stays() {
    let dir = tempfile::tempdir().unwrap();
    let runs = std::sync::Arc::new(run::Store::new(dir.path()));
    let rec = runs
        .start(run::StartOptions {
            objective: "o".into(),
            projection: run::INLINE.into(),
            isolation: run::ISOLATION_NONE.into(),
            ..run::StartOptions::default()
        })
        .unwrap();
    runs.add_member(
        &rec.id,
        run::MemberSpec {
            role: "r".into(),
            agent: "claude".into(),
            tool_id: "p2".into(),
            ..run::MemberSpec::default()
        },
    )
    .unwrap();
    let env = tracked_with(&["p1", "p2", "p3"], |d| d.runs = Some(runs));
    for id in ["p1", "p2", "p3"] {
        let (status, v) = change(&env, json!({"id": id, "op": "add", "title": "일"})).await;
        assert_eq!(status, 200, "{v}");
    }
    let srv = env.srv.clone();
    tokio::task::spawn_blocking(move || srv.prune_todos(&|id| id == "p3"))
        .await
        .unwrap();
    assert!(env.srv.todos.get("p1").is_none(), "사라진 탭의 것이 남았다");
    assert!(env.srv.todos.get("p2").is_some(), "Run 멤버의 것을 지웠다");
    assert!(env.srv.todos.get("p3").is_some(), "산 탭의 것을 지웠다");
}

#[tokio::test]
async fn a_session_hands_its_todo_over() {
    let env = env();
    add(&env, "", "남은 일").await;
    let hand = |body: Value| {
        let srv = env.srv.clone();
        async move { post(&srv, "/api/todos/hand-over", &body.to_string()).await }
    };
    assert_eq!(hand(json!({"to": "p2"})).await.status, 400);
    assert_eq!(hand(json!({"from": "p1", "to": "none"})).await.status, 404);
    assert_eq!(list(&env).await["items"][0]["title"], "남은 일");
    let r = hand(json!({"from": "p1", "to": "p2"})).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.json()["items"][0]["title"], "남은 일");
    assert_eq!(r.json()["undelivered"], true);
    assert_eq!(list(&env).await["items"], json!([]));
}

#[tokio::test]
async fn a_change_from_nobody_is_refused_not_called_the_users() {
    let env = env();
    let body = json!({"id": "p1", "op": "add", "title": "누가 넣었나"}).to_string();
    let send = |headers: &'static [(&'static str, &'static str)]| {
        let (srv, body) = (env.srv.clone(), body.clone());
        async move { call(&srv, "POST", CHANGE, headers, &body, LOCAL).await }
    };
    let r = send(&[("Content-Type", "application/json")]).await;
    assert_eq!(r.status, 400, "{}", r.body);
    assert_eq!(list(&env).await["items"], json!([]));
    let r = send(&[
        ("Content-Type", "application/json"),
        ("Origin", TEST_ORIGIN),
    ])
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}
