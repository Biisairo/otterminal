use serde_json::{Value, json};

use super::attnenv::*;
use super::support::*;
use super::todos::{add, change, env, list, offer, report, settle, text};

const GO_ON: &str = "시작할 수 있는 항목이 남아 있다";
const STALLED: &str = "todo_stalled";

async fn turn(env: &Env) {
    report(env, "working", "").await;
    report(env, "done", "").await;
}

async fn edit(env: &Env, patch: Value) {
    let item = list(env).await["items"][0].clone();
    let (status, v) = change(
        env,
        json!({"id": "p1", "from": "p1", "op": "edit", "item": item["id"], "rev": item["rev"], "patch": patch}),
    )
    .await;
    assert_eq!(status, 200, "{v}");
}

async fn go_on(env: &Env) -> Value {
    let o = offer(env).await.expect("이어 가게 하지 않았다");
    assert!(text(&o).contains(GO_ON), "{o}");
    assert_eq!(o["asUser"], false);
    o
}

async fn still_turn(env: &Env) {
    let o = go_on(env).await;
    settle(env, &o, "entered").await;
    turn(env).await;
}

async fn auto(env: &Env, on: bool) -> Value {
    let r = post(
        &env.srv,
        "/api/todos/auto",
        &json!({"id": "p1", "from": "p1", "on": on}).to_string(),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    r.json()
}

fn stalled(env: &Env) -> usize {
    env.published("tool_attention")
        .iter()
        .filter(|v| v["args"]["reason"] == STALLED)
        .count()
}

async fn message(env: &Env, body: &str) {
    let r = post(
        &env.srv,
        "/api/tools/message",
        &json!({"to": "p1", "from": "p2", "message": body}).to_string(),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}

#[tokio::test]
async fn a_finished_turn_goes_on_with_what_is_left() {
    let env = env();
    report(&env, "working", "").await;
    add(&env, "p1", "하나").await;
    assert!(offer(&env).await.is_none(), "일하는 중에 건넸다");
    report(&env, "done", "").await;
    let o = go_on(&env).await;
    let v = get(&env.srv, "/api/tools/activity/get?id=p1").await.json();
    assert_eq!(v["state"], "working", "이어 가는 중을 끝난 것으로 보인다");
    settle(&env, &o, "entered").await;
    report(&env, "working", "").await;
    edit(&env, json!({"state": "done"})).await;
    report(&env, "done", "").await;
    assert!(offer(&env).await.is_none(), "끝난 목록을 이어 갔다");
}

#[tokio::test]
async fn an_item_in_progress_is_gone_on_with() {
    let env = env();
    add(&env, "p1", "하던 일").await;
    edit(&env, json!({"state": "doing"})).await;
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn an_edit_goes_alone_and_stands_for_going_on() {
    let env = env();
    report(&env, "working", "").await;
    add(&env, "", "사용자 일").await;
    report(&env, "done", "").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert_eq!(o["asUser"], true);
    assert!(!text(&o).contains(GO_ON), "{o}");
    settle(&env, &o, "entered").await;
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn a_message_goes_first_and_alone() {
    let env = env();
    report(&env, "working", "").await;
    add(&env, "p1", "일").await;
    message(&env, "안부").await;
    report(&env, "done", "").await;
    let o = offer(&env).await.expect("건네지 않았다");
    assert!(
        text(&o).contains("안부") && !text(&o).contains(GO_ON),
        "{o}"
    );
    settle(&env, &o, "entered").await;
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn nothing_the_agent_can_do_means_no_going_on() {
    for patch in [
        json!({"state": "done"}),
        json!({"state": "blocked", "reason": "사용자의 답"}),
        json!({"state": "doing", "assignee": "p2"}),
        json!({"assignee": "p2"}),
    ] {
        let env = env();
        add(&env, "p1", "일").await;
        edit(&env, patch.clone()).await;
        turn(&env).await;
        assert!(offer(&env).await.is_none(), "이어 갔다: {patch}");
    }
}

#[tokio::test]
async fn an_item_behind_a_blocked_one_does_not_go_on() {
    let env = env();
    let v = add(&env, "p1", "먼저").await;
    let first = v["items"][0]["id"].clone();
    let (status, v) = change(
        &env,
        json!({"id": "p1", "from": "p1", "op": "add", "title": "나중", "after": [first]}),
    )
    .await;
    assert_eq!(status, 200, "{v}");
    edit(&env, json!({"state": "blocked", "reason": "기다림"})).await;
    turn(&env).await;
    assert!(offer(&env).await.is_none());
}

#[tokio::test]
async fn only_a_clean_end_goes_on() {
    for (state, extra) in [
        ("idle", ""),
        (
            "idle",
            r#","interruptSource":"user","interruptReason":"stop""#,
        ),
        ("idle", r#","interruptSource":"system""#),
        ("done", r#","hook":"StopFailure","detail":"rate_limit""#),
    ] {
        let env = env();
        report(&env, "working", "").await;
        add(&env, "p1", "일").await;
        report(&env, state, extra).await;
        assert!(offer(&env).await.is_none(), "이어 갔다: {state} {extra}");
    }
}

#[tokio::test]
async fn after_a_user_interrupt_the_next_finished_turn_goes_on() {
    let env = env();
    report(&env, "working", r#","promptId":"a""#).await;
    add(&env, "p1", "일").await;
    report(
        &env,
        "idle",
        r#","promptId":"a","interruptSource":"user","interruptReason":"stop""#,
    )
    .await;
    report(&env, "done", r#","promptId":"a""#).await;
    assert!(offer(&env).await.is_none(), "멈춘 에이전트를 다시 돌렸다");
    report(&env, "working", r#","promptId":"b""#).await;
    report(&env, "done", r#","promptId":"b""#).await;
    go_on(&env).await;
}

#[tokio::test]
async fn a_running_subagent_is_waited_for() {
    let env = env();
    report(&env, "working", "").await;
    add(&env, "p1", "일").await;
    let sub = r#","agentId":"a1","agentType":"Explore""#;
    report(&env, "working", sub).await;
    report(&env, "done", "").await;
    assert!(
        offer(&env).await.is_none(),
        "서브에이전트를 기다리지 않았다"
    );
    report(&env, "done", sub).await;
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn a_list_that_does_not_move_stops_and_tells_once() {
    let env = env();
    add(&env, "p1", "일").await;
    turn(&env).await;
    for _ in 0..3 {
        assert_eq!(stalled(&env), 0);
        still_turn(&env).await;
    }
    assert!(offer(&env).await.is_none(), "멈추지 않았다");
    assert_eq!(stalled(&env), 1);
    message(&env, "안부").await;
    let o = offer(&env).await.expect("메시지를 건네지 않았다");
    settle(&env, &o, "entered").await;
    turn(&env).await;
    assert!(offer(&env).await.is_none(), "메시지로 상한을 피했다");
    assert_eq!(stalled(&env), 1);
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn a_change_starts_the_count_again() {
    let env = env();
    add(&env, "p1", "일").await;
    turn(&env).await;
    still_turn(&env).await;
    still_turn(&env).await;
    let o = go_on(&env).await;
    settle(&env, &o, "entered").await;
    report(&env, "working", "").await;
    edit(&env, json!({"memo": "나아갔다"})).await;
    report(&env, "done", "").await;
    still_turn(&env).await;
    still_turn(&env).await;
    go_on(&env).await;
    assert_eq!(stalled(&env), 0);
}

#[tokio::test]
async fn a_refused_offer_is_not_repeated_until_the_next_turn() {
    let env = env();
    add(&env, "p1", "일").await;
    turn(&env).await;
    let o = go_on(&env).await;
    settle(&env, &o, "dropped").await;
    assert!(offer(&env).await.is_none(), "곧바로 되풀이했다");
    turn(&env).await;
    go_on(&env).await;
}

#[tokio::test]
async fn the_user_turns_it_off_and_on() {
    let env = env();
    assert_eq!(list(&env).await["auto"], true);
    assert_eq!(auto(&env, false).await["auto"], false);
    add(&env, "p1", "일").await;
    turn(&env).await;
    assert!(offer(&env).await.is_none(), "껐는데 이어 갔다");
    assert_eq!(auto(&env, true).await["auto"], true);
    assert!(
        offer(&env).await.is_none(),
        "턴이 끝나지 않았는데 이어 갔다"
    );
    turn(&env).await;
    assert_eq!(auto(&env, false).await["auto"], false);
    assert!(offer(&env).await.is_none(), "끈 뒤에 건넸다");
}

#[tokio::test]
async fn a_bad_switch_is_refused() {
    let env = env();
    for (body, status) in [
        (json!({"id": "p1", "from": "p1"}), 400),
        (json!({"id": "p1", "on": false}), 400),
        (json!({"id": "none", "from": "p1", "on": false}), 404),
    ] {
        let r = post(&env.srv, "/api/todos/auto", &body.to_string()).await;
        assert_eq!(r.status, status, "{body} {}", r.body);
    }
    assert_eq!(list(&env).await["auto"], true);
}

#[tokio::test]
async fn codex_is_not_gone_on_with() {
    let env = env();
    env.io.set_foreground("p1", "codex");
    add(&env, "p1", "일").await;
    let r = post(
        &env.srv,
        "/api/tools/activity/set",
        r#"{"toolId":"p1","state":"done","agent":"codex"}"#,
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert!(env.io.pastes.lock().unwrap().is_empty());
}
