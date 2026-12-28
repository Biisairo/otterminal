//! 에이전트 메시지의 전달 대기열 (AGENT_MSG_REWAKE_SRS 묶음 Q·H·S).

use std::time::Duration;

use super::attnenv::*;
use super::support::*;

const WAIT: &str = "/api/tools/prompt/wait";
const RESULT: &str = "/api/tools/prompt/result";

fn env() -> Env {
    tracked(&["p1"])
}

async fn send(env: &Env, msg: &str) -> serde_json::Value {
    let r = post(
        &env.srv,
        "/api/tools/message",
        &format!(r#"{{"to":"p1","from":"p1","message":"{msg}"}}"#),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
    r.json()
}

async fn activity(env: &Env, state: &str) {
    let r = post(
        &env.srv,
        "/api/tools/activity/set",
        &format!(r#"{{"toolId":"p1","state":"{state}","agent":"claude"}}"#),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn state(env: &Env) -> String {
    let r = get(&env.srv, "/api/tools/activity/get?id=p1").await;
    r.json()["state"].as_str().unwrap_or_default().to_owned()
}

fn spawn_wait(env: &Env) -> tokio::task::JoinHandle<Vec<String>> {
    let srv = env.srv.clone();
    tokio::spawn(async move {
        let target = format!("{WAIT}?id=p1&link=a");
        let r = tokio::time::timeout(Duration::from_secs(5), get(&srv, &target))
            .await
            .expect("글을 건네지 않는다");
        assert_eq!(r.status, 200, "{}", r.body);
        let offer = r.json()["offer"].clone();
        let body =
            serde_json::json!({"id": "p1", "link": "a", "offer": offer["id"], "result": "entered"});
        post(&srv, RESULT, &body.to_string()).await;
        offer["text"]
            .as_str()
            .unwrap_or_default()
            .split("\n\n")
            .map(str::to_owned)
            .collect()
    })
}

/// 아직 끝나지 않았음을 본다. 대기는 서버 안의 일이라 짧게 양보한 뒤 본다.
async fn pending(h: &tokio::task::JoinHandle<Vec<String>>) -> bool {
    for _ in 0..20 {
        tokio::task::yield_now().await;
    }
    tokio::time::sleep(Duration::from_millis(50)).await;
    !h.is_finished()
}

// FR-AMW-2·4·12·14: 훅 대기가 있으면 대기열에 넣고, 쉬는 중이면 곧바로 그 대기에 건넨다.
#[tokio::test]
async fn message_queued_and_handed_to_waiting_hook() {
    let env = env();
    let w = spawn_wait(&env);
    assert!(pending(&w).await, "메시지 전에 끝났다");
    let o = send(&env, "하나").await;
    assert_eq!(o["delivery"], "queued");
    let got = w.await.unwrap();
    assert_eq!(got.len(), 1);
    assert!(
        got[0].starts_with("[OTTERMINAL-AGENT-MSG from=p1 to=p1 "),
        "{got:?}"
    );
    assert!(got[0].contains("하나"));
    assert!(
        env.io.pastes.lock().unwrap().is_empty(),
        "입력창을 건드렸다"
    );
}

#[tokio::test]
async fn message_to_a_bare_shell_is_refused() {
    let hub = std::sync::Arc::new(super::fakes::FakeHub::default());
    hub.prompts.lock().unwrap().insert("p1".to_owned());
    let tools = hub.clone();
    let env = tracked_with(&["p1", "p2"], move |d| d.tools = Some(tools));
    let msg = |to: &str| format!(r#"{{"to":"{to}","from":"p2","message":"touch ran"}}"#);
    let r = post(&env.srv, "/api/tools/message", &msg("p1")).await;
    assert_eq!(r.status, 409, "{}", r.body);
    let why = r.json()["error"].as_str().unwrap().to_owned();
    assert!(why.contains("otterctl send-input"), "{why}");
    assert!(env.io.pastes.lock().unwrap().is_empty(), "셸에 넣었다");

    let r = post(&env.srv, "/api/tools/message", &msg("p2")).await;
    assert_eq!((r.status, &r.json()["delivery"]), (200, &"pasted".into()));

    activity(&env, "done").await;
    let r = post(&env.srv, "/api/tools/message", &msg("p1")).await;
    assert_eq!((r.status, &r.json()["delivery"]), (200, &"held".into()));
}

#[tokio::test]
async fn working_tool_takes_the_message_in_its_turn() {
    let env = env();
    activity(&env, "working").await;
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    assert_eq!(send(&env, "하나").await["delivery"], "queued");
    let got = w.await.unwrap();
    assert_eq!(got.len(), 1, "{got:?}");
    assert!(got[0].contains("하나"), "{got:?}");
    assert_eq!(state(&env).await, "working");
    activity(&env, "done").await;
    assert_eq!(state(&env).await, "done");
}

// FR-AMW-17·18: 상태를 데몬이 판정해 추적기가 done 을 들고 있어도, 건넨 메시지의 깨어난 턴이 working 을
// 보고하기 전까지 status·wait 는 working 이다 (2026-11-27 실측: 추적기는 데몬의 done 을 거울로 받았다).
#[tokio::test]
async fn status_holds_working_even_if_tracker_says_done() {
    let env = env();
    activity(&env, "working").await;
    activity(&env, "done").await;
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    assert_eq!(send(&env, "하나").await["delivery"], "queued");
    assert_eq!(w.await.unwrap().len(), 1);
    // 데몬의 판정이 거울에 그대로 들어온 꼴이다.
    env.tr.set_activity("p1", "done", "", "");
    assert_eq!(
        state(&env).await,
        "working",
        "깨어난 턴 전에 done 으로 보였다"
    );
    let r = get(
        &env.srv,
        "/api/tools/activity/wait?id=p1&for=done&timeoutMs=300",
    )
    .await;
    assert_eq!(r.json()["status"], "timeout", "{}", r.body);
    // 깨어난 턴이 시작하고 끝나면 그때 done 이다.
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert_eq!(state(&env).await, "done");
}

async fn report(env: &Env, state: &str, extra: &str) {
    let r = post(
        &env.srv,
        "/api/tools/activity/set",
        &format!(r#"{{"toolId":"p1","state":"{state}","agent":"claude"{extra}}}"#),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}

async fn interrupt(env: &Env, source: &str, prompt: &str) {
    let extra =
        format!(r#","promptId":"{prompt}","interruptSource":"{source}","interruptReason":"stop""#);
    report(env, "idle", &extra).await;
}

async fn wait_done(env: &Env) -> serde_json::Value {
    get(
        &env.srv,
        "/api/tools/activity/wait?id=p1&for=done&timeoutMs=300",
    )
    .await
    .json()
}

#[tokio::test]
async fn user_interrupt_holds_messages_until_next_turn_ends() {
    let env = env();
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    report(&env, "working", r#","promptId":"a""#).await;
    interrupt(&env, "user", "a").await;
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    assert_eq!(send(&env, "둘").await["delivery"], "held");
    assert!(pending(&w).await, "멈춘 에이전트를 깨웠다");
    assert_eq!(state(&env).await, "idle");
    assert_eq!(wait_done(&env).await["status"], "interrupted");

    report(&env, "working", r#","promptId":"b""#).await;
    assert!(pending(&w).await);
    report(&env, "done", r#","promptId":"b""#).await;
    let got = w.await.unwrap();
    assert_eq!(got.len(), 2, "{got:?}");
    assert!(got[0].contains("하나") && got[1].contains("둘"), "{got:?}");
}

#[tokio::test]
async fn late_hook_does_not_release_or_reopen() {
    let env = env();
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    report(&env, "working", r#","promptId":"a""#).await;
    interrupt(&env, "user", "a").await;
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    for s in ["working", "waiting", "done"] {
        report(&env, s, r#","promptId":"a""#).await;
        assert_eq!(state(&env).await, "idle", "{s}");
    }
    assert!(pending(&w).await);
    report(&env, "done", r#","promptId":"b""#).await;
    assert_eq!(w.await.unwrap().len(), 1);
}

#[tokio::test]
async fn interrupted_woken_turn_keeps_messages_off_the_input() {
    let env = env();
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    send(&env, "하나").await;
    assert_eq!(w.await.unwrap().len(), 1);
    report(&env, "working", r#","promptId":"a""#).await;
    interrupt(&env, "user", "a").await;
    assert_eq!(state(&env).await, "idle");
    assert_eq!(send(&env, "둘").await["delivery"], "held");
    assert!(env.io.pastes.lock().unwrap().is_empty());
    let next = spawn_wait(&env);
    assert!(pending(&next).await, "새 대기가 열려도 미룬다");
    report(&env, "working", r#","promptId":"b""#).await;
    report(&env, "done", r#","promptId":"b""#).await;
    assert_eq!(next.await.unwrap().len(), 1);
}

#[tokio::test]
async fn other_interrupt_delivers_when_waiting_and_tells_when_not() {
    let env = env();
    let w = spawn_wait(&env);
    assert!(pending(&w).await);
    report(&env, "working", r#","promptId":"a""#).await;
    env.srv
        .inbox
        .enqueue("p1", crate::inbox::Queue::User, "하나");
    interrupt(&env, "system", "a").await;
    assert_eq!(w.await.unwrap().len(), 1);

    report(&env, "working", r#","promptId":"b""#).await;
    interrupt(&env, "system", "b").await;
    assert_eq!(send(&env, "둘").await["delivery"], "held");
    assert_eq!(state(&env).await, "idle");
    assert!(env.io.pastes.lock().unwrap().is_empty());
}

#[tokio::test]
async fn interrupt_makes_an_unseen_tab_a_wake_target() {
    let env = env();
    interrupt(&env, "user", "a").await;
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    assert!(env.io.pastes.lock().unwrap().is_empty());
}

#[tokio::test]
async fn status_and_wait_tell_interrupt() {
    let env = env();
    report(&env, "waiting", r#","promptId":"a""#).await;
    interrupt(&env, "user", "a").await;
    let v = get(&env.srv, "/api/tools/activity/get?id=p1").await.json();
    assert_eq!(v["state"], "idle");
    assert_eq!(v["interrupt"]["source"], "user");
    assert_eq!(v["interrupt"]["reason"], "stop");
    let v = wait_done(&env).await;
    assert_eq!(
        (&v["status"], &v["reason"]),
        (&"interrupted".into(), &"user".into())
    );
    let v = get(
        &env.srv,
        "/api/tools/activity/wait?id=p1&for=ready&timeoutMs=300",
    )
    .await
    .json();
    assert_eq!(v["status"], "ready");
    let last = env.published("tool_activity").pop().unwrap();
    assert_eq!(last["args"]["interrupt"], "user", "{last}");
    let v = get(&env.srv, "/api/tools/activity").await.json();
    assert_eq!(v["activities"][0]["interrupt"], "user", "{v}");
}

#[tokio::test]
async fn restored_records_keep_the_hold() {
    let env = env();
    let res: otter_shared_toolipc::RecordsResult = serde_json::from_str(
        r#"{"global":{},"tools":[{"tool":"p1","agent":{"activity":{"state":"idle","updatedAt":1,"interrupt":{"source":"user","reason":"stop","promptId":"a","at":1}}},"records":{}}]}"#,
    )
    .unwrap();
    env.srv.apply_records(&res);
    let w = spawn_wait(&env);
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    assert!(pending(&w).await);
    report(&env, "done", r#","promptId":"b""#).await;
    assert_eq!(w.await.unwrap().len(), 1);
}

#[tokio::test]
async fn interrupt_fields_from_outside_are_sanitized() {
    let env = env();
    let body = serde_json::json!({
        "toolId": "p1", "state": "idle", "agent": "claude", "promptId": "a",
        "interruptSource": "evil\x1b[2J", "interruptReason": "stop\x1b[2J\nx",
    });
    let r = post(&env.srv, "/api/tools/activity/set", &body.to_string()).await;
    assert_eq!(r.status, 200, "{}", r.body);
    let v = get(&env.srv, "/api/tools/activity/get?id=p1").await.json();
    assert_eq!(v["interrupt"]["source"], "other");
    let reason = v["interrupt"]["reason"].as_str().unwrap();
    assert!(!reason.chars().any(char::is_control), "{reason:?}");
}

fn pastes(env: &Env) -> usize {
    env.io.pastes.lock().unwrap().len()
}

#[tokio::test]
async fn tab_without_claude_gets_the_message_in_its_input() {
    let env = env();
    env.io.set_foreground("p1", "codex");
    assert_eq!(send(&env, "하나").await["delivery"], "pasted");
    let got = env.io.pastes.lock().unwrap().clone();
    assert!(got[0].1.contains("하나") && got[0].2, "{got:?}");
}

#[tokio::test]
async fn claude_without_link_holds_and_never_touches_the_input() {
    let env = env();
    activity(&env, "idle").await;
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    assert_eq!(env.srv.deliver_envelope("p1", "알림"), Ok("held"));
    assert_eq!(state(&env).await, "idle");
    activity(&env, "working").await;
    activity(&env, "done").await;
    assert_eq!(state(&env).await, "done");
    assert_eq!(pastes(&env), 0);
    let got = spawn_wait(&env).await.unwrap();
    assert!(got[0].contains("하나") && got[1] == "알림", "{got:?}");
    assert_eq!(pastes(&env), 0);
}

#[tokio::test]
async fn claude_seen_only_as_foreground_is_not_pasted() {
    let env = env();
    env.io.set_foreground("p1", "claude");
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    assert_eq!(pastes(&env), 0);
    assert_eq!(spawn_wait(&env).await.unwrap().len(), 1);
}

const EXTENSION_AGENTS: [&str; 2] = ["omp", "pi"];

async fn report_as(env: &Env, agent: &str, state: &str, extra: &str) {
    let r = post(
        &env.srv,
        "/api/tools/activity/set",
        &format!(r#"{{"toolId":"p1","state":"{state}","agent":"{agent}"{extra}}}"#),
    )
    .await;
    assert_eq!(r.status, 200, "{}", r.body);
}

#[tokio::test]
async fn extension_agents_hold_without_a_link_and_never_touch_the_input() {
    for agent in EXTENSION_AGENTS {
        let env = env();
        env.io.set_foreground("p1", "node");
        report_as(&env, agent, "idle", "").await;
        assert_eq!(send(&env, "하나").await["delivery"], "held", "{agent}");
        report_as(&env, agent, "working", "").await;
        report_as(&env, agent, "done", "").await;
        assert_eq!(pastes(&env), 0, "{agent}");
        assert_eq!(spawn_wait(&env).await.unwrap().len(), 1, "{agent}");
    }
}

#[tokio::test]
async fn extension_agents_seen_only_as_foreground_are_not_pasted() {
    for agent in EXTENSION_AGENTS {
        let env = env();
        env.io.set_foreground("p1", agent);
        assert_eq!(send(&env, "하나").await["delivery"], "held", "{agent}");
        assert_eq!(pastes(&env), 0, "{agent}");
    }
}

#[tokio::test]
async fn interrupted_extension_agents_take_the_message_at_once() {
    for agent in EXTENSION_AGENTS {
        let env = env();
        let w = spawn_wait(&env);
        assert!(pending(&w).await);
        report_as(&env, agent, "working", "").await;
        report_as(&env, agent, "idle", r#","interruptSource":"other""#).await;
        assert_eq!(send(&env, "하나").await["delivery"], "queued", "{agent}");
        assert_eq!(w.await.unwrap().len(), 1, "{agent}");
    }
}

#[tokio::test]
async fn session_end_keeps_messages_for_the_next_session() {
    let env = env();
    activity(&env, "working").await;
    assert_eq!(send(&env, "하나").await["delivery"], "held");
    activity(&env, "ended").await;
    assert_eq!(send(&env, "둘").await["delivery"], "held");
    let w = spawn_wait(&env);
    assert!(pending(&w).await, "끝난 세션에 건넸다");
    activity(&env, "idle").await;
    assert_eq!(w.await.unwrap().len(), 2);
    assert_eq!(pastes(&env), 0);
}

#[tokio::test]
async fn old_rewake_hook_gets_an_empty_answer_at_once() {
    let env = env();
    activity(&env, "idle").await;
    send(&env, "하나").await;
    for q in ["", "&now=1", "&release=1"] {
        let target = format!("/api/tools/inbox/wait?id=p1&session=s1{q}");
        let r = tokio::time::timeout(Duration::from_secs(5), get(&env.srv, &target))
            .await
            .expect("옛 훅을 붙잡는다");
        assert_eq!(r.status, 200, "{}", r.body);
        assert_eq!(r.json(), serde_json::json!({"messages": []}));
    }
    assert_eq!(spawn_wait(&env).await.unwrap().len(), 1);
}
