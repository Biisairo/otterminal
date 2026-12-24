use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use otter_shared_toolhub::ShellState;
use otter_webserver_domain_run::{self as run, ContextObservation, ContextPolicy};
use serde_json::{Value, json};

use super::attnenv::{Env, tracked_tweaked};
use super::golden_554::{RunEnv, run_env, run_env_with};
use super::support::*;
use crate::Server;
use crate::runs_recover::*;

const SESSION: &str = "/api/tools/session";
const RESUME: &str = "/api/tools/session/resume";
const S1: &str = "11111111-1111-4111-8111-111111111111";
const S2: &str = "22222222-2222-4222-8222-222222222222";

type Shells = Arc<Mutex<HashMap<&'static str, ShellState>>>;

fn probe(srv: &mut Server, shells: &Shells) {
    let s = Arc::clone(shells);
    srv.run_aux.recover_probe = Some(Box::new(move |id, _| {
        s.lock()
            .unwrap()
            .get(id)
            .copied()
            .unwrap_or(ShellState::Idle)
    }));
    srv.run_aux.recover_dirs = Some(Box::new(Vec::new));
}

fn runs_with(shells: &[(&'static str, ShellState)]) -> RunEnv {
    let shells: Shells = Arc::new(Mutex::new(shells.iter().copied().collect()));
    seated(run_env_with(true, |_| {}, |srv| probe(srv, &shells)))
}

fn seated(env: RunEnv) -> RunEnv {
    std::fs::create_dir_all(env._dir.path().join("data")).unwrap();
    env
}

fn tabs(shell: ShellState) -> Env {
    let shells: Shells = Arc::new(Mutex::new(HashMap::from([("p1", shell)])));
    tracked_tweaked(&["p1"], |_| {}, |srv| probe(srv, &shells))
}

async fn send(srv: &Arc<Server>, target: &str, body: &Value) -> (u16, Value) {
    let r = post_json(srv, target, &body.to_string()).await;
    (
        r.status,
        serde_json::from_str(&r.body).unwrap_or(Value::Null),
    )
}

async fn began(srv: &Arc<Server>, tool: &str, id: &str) -> (u16, Value) {
    let body = json!({"toolId": tool, "sessionId": id, "agent": "claude"});
    send(srv, SESSION, &body).await
}

async fn off<T: Send + 'static>(
    srv: &Arc<Server>,
    f: impl FnOnce(&Server) -> T + Send + 'static,
) -> T {
    let srv = Arc::clone(srv);
    tokio::task::spawn_blocking(move || f(&srv)).await.unwrap()
}

fn kept(srv: &Server, tool: &str) -> Option<(String, bool)> {
    srv.sessions.get(tool).map(|s| (s.session_id, s.closed))
}

fn pasted(env: &RunEnv) -> HashMap<String, String> {
    env.io
        .pastes
        .lock()
        .unwrap()
        .iter()
        .map(|(id, _, text)| (id.clone(), text.clone()))
        .collect()
}

fn told(v: &Value) -> Vec<(&str, &str, &str)> {
    v["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| {
            (
                r["toolId"].as_str().unwrap_or_default(),
                r["outcome"].as_str().unwrap_or_default(),
                r["reason"].as_str().unwrap_or_default(),
            )
        })
        .collect()
}

#[tokio::test]
async fn a_reported_session_is_kept() {
    let env = seated(run_env(true, |_| {}));
    let (status, out) = began(&env.srv, "tool-a", S1).await;
    assert_eq!((status, out), (200, json!({"ok": true})));
    assert_eq!(kept(&env.srv, "tool-a"), Some((S1.to_owned(), false)));
}

#[tokio::test]
async fn a_session_is_kept_even_without_a_run_store() {
    let env = seated(run_env(false, |_| {}));
    assert_eq!(began(&env.srv, "tool-a", S1).await.0, 200);
    assert_eq!(kept(&env.srv, "tool-a"), Some((S1.to_owned(), false)));
}

#[tokio::test]
async fn a_disk_that_refuses_is_not_the_hooks_problem() {
    let env = run_env(true, |_| {});
    let (status, out) = began(&env.srv, "tool-a", S1).await;
    assert_eq!((status, out), (200, json!({"ok": true})));
    assert_eq!(kept(&env.srv, "tool-a"), None);
}

#[tokio::test]
async fn a_report_that_names_no_session_or_agent_is_not_kept() {
    let env = seated(run_env(true, |_| {}));
    for body in [
        json!({"toolId": "tool-a"}),
        json!({"toolId": "tool-a", "sessionId": S1}),
        json!({"toolId": "tool-a", "sessionId": "x; ls", "agent": "claude"}),
    ] {
        assert_eq!(send(&env.srv, SESSION, &body).await.0, 200, "{body}");
    }
    let body = json!({"sessionId": S1, "agent": "claude"});
    assert_eq!(send(&env.srv, SESSION, &body).await.0, 400);
    assert_eq!(env.srv.sessions.all(), []);
}

#[tokio::test]
async fn an_ended_agent_closes_its_session_but_a_cleared_one_does_not() {
    let env = tabs(ShellState::Unknown);
    env.io.set_shell("p1", 7);
    env.io.set_foreground("p1", "claude");
    began(&env.srv, "p1", S1).await;
    let seen = env.srv.session_seen("p1").unwrap();
    let left = |seen: &crate::sessions_api::Seen| {
        let (srv, seen) = (Arc::clone(&env.srv), seen.clone());
        async move { off(&srv, move |s| s.close_left_session("p1", &seen)).await }
    };
    assert!(!left(&seen).await, "아직 도는 것을 끝났다고 했다");
    began(&env.srv, "p1", S2).await;
    env.io.set_foreground("p1", "zsh");
    left(&seen).await;
    assert_eq!(kept(&env.srv, "p1"), Some((S2.to_owned(), false)));
    let seen = env.srv.session_seen("p1").unwrap();
    assert!(left(&seen).await);
    assert_eq!(kept(&env.srv, "p1"), Some((S2.to_owned(), true)));
}

#[tokio::test]
async fn a_shell_reborn_by_the_daemon_leaves_the_session_cut() {
    let env = tabs(ShellState::Idle);
    env.io.set_shell("p1", 7);
    env.io.set_foreground("p1", "claude");
    began(&env.srv, "p1", S1).await;
    let seen = env.srv.session_seen("p1").unwrap();
    env.io.set_shell("p1", 8);
    env.io.set_foreground("p1", "zsh");
    assert!(!off(&env.srv, move |s| s.close_left_session("p1", &seen)).await);
    assert_eq!(kept(&env.srv, "p1"), Some((S1.to_owned(), false)));
}

#[tokio::test]
async fn an_unreachable_daemon_tells_nothing() {
    let env = tabs(ShellState::Unknown);
    began(&env.srv, "p1", S1).await;
    assert!(env.srv.session_seen("p1").is_none());
    env.io.set_foreground("p1", "claude");
    let seen = env.srv.session_seen("p1").unwrap();
    env.io.foreground.lock().unwrap().clear();
    assert!(!off(&env.srv, move |s| s.close_left_session("p1", &seen)).await);
    assert_eq!(kept(&env.srv, "p1"), Some((S1.to_owned(), false)));
}

#[tokio::test]
async fn an_empty_shell_in_a_folder_named_claude_is_not_an_agent() {
    let env = tabs(ShellState::Idle);
    env.io.set_foreground("p1", "claude");
    began(&env.srv, "p1", S1).await;
    let seen = env.srv.session_seen("p1").unwrap();
    assert!(off(&env.srv, move |s| s.close_left_session("p1", &seen)).await);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_end_report_starts_the_check() {
    let env = tabs(ShellState::Unknown);
    env.io.set_foreground("p1", "zsh");
    began(&env.srv, "p1", S1).await;
    let body = json!({"toolId": "p1", "state": "ended", "agent": "claude"});
    assert_eq!(
        send(&env.srv, "/api/tools/activity/set", &body).await.0,
        200
    );
    for _ in 0..80 {
        if kept(&env.srv, "p1") == Some((S1.to_owned(), true)) {
            return;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    panic!("끝난 세션을 닫지 않았다");
}

#[tokio::test]
async fn a_gone_tools_session_goes() {
    let env = seated(run_env(true, |_| {}));
    began(&env.srv, "tool-a", S1).await;
    began(&env.srv, "tool-b", S2).await;
    off(&env.srv, |s| s.prune_sessions(&|id| id == "tool-b")).await;
    assert_eq!(kept(&env.srv, "tool-a"), None);
    assert!(kept(&env.srv, "tool-b").is_some());
}

#[tokio::test]
async fn one_tab_resumes_its_last_session_once() {
    let env = runs_with(&[]);
    began(&env.srv, "tool-a", S1).await;
    off(&env.srv, |s| s.sessions.close("tool-a", S1))
        .await
        .unwrap();
    let (status, out) = send(&env.srv, RESUME, &json!({"id": "tab-a"})).await;
    assert_eq!(status, 200, "{out}");
    assert_eq!(
        out,
        json!({"results": [{"toolId": "tool-a", "agent": "claude", "outcome": "resumed"}]})
    );
    let line = pasted(&env)["tool-a"].clone();
    assert!(line.contains("--resume") && line.contains(S1), "{line}");
    assert!(!line.contains("allowedTools"), "{line}");
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "skipped", "recovering")]);
    assert_eq!(env.io.pastes.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn a_tab_is_not_touched_when_it_is_not_an_empty_shell() {
    for (shell, why) in [
        (ShellState::Here, REASON_RUNNING_HERE),
        (ShellState::Elsewhere, REASON_RUNNING_ELSEWHERE),
        (ShellState::Busy, REASON_BUSY),
    ] {
        let env = runs_with(&[("tool-a", shell)]);
        began(&env.srv, "tool-a", S1).await;
        let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
        assert_eq!(told(&out), [("tool-a", "skipped", why)]);
        assert!(pasted(&env).is_empty());
    }
}

#[tokio::test]
async fn an_unknown_shell_needs_force() {
    let env = runs_with(&[("tool-a", ShellState::Unknown)]);
    began(&env.srv, "tool-a", S1).await;
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "skipped", REASON_UNKNOWN)]);
    assert_eq!(out["results"][0]["needsForce"], true);
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
    assert_eq!(told(&out), [("tool-a", "resumed", "")]);
}

#[tokio::test]
async fn resume_refuses_what_it_cannot_read() {
    let env = runs_with(&[]);
    for body in [
        json!({}),
        json!({"id": "tool-a", "all": true}),
        json!({"all": true, "force": true}),
    ] {
        assert_eq!(send(&env.srv, RESUME, &body).await.0, 400, "{body}");
    }
    assert_eq!(send(&env.srv, RESUME, &json!({"id": "none"})).await.0, 404);
    let (status, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(status, 200);
    assert_eq!(told(&out), [("tool-a", "skipped", REASON_NO_AGENT)]);
}

#[tokio::test]
async fn resuming_all_takes_only_the_cut_sessions() {
    let env = runs_with(&[("tool-c", ShellState::Unknown)]);
    for (tool, id) in [("tool-a", S1), ("tool-b", S2), ("tool-c", "c-s")] {
        began(&env.srv, tool, id).await;
    }
    off(&env.srv, |s| s.sessions.close("tool-b", S2))
        .await
        .unwrap();
    let (status, out) = send(&env.srv, RESUME, &json!({"all": true})).await;
    assert_eq!(status, 200, "{out}");
    assert_eq!(
        told(&out),
        [
            ("tool-a", "resumed", ""),
            ("tool-c", "skipped", REASON_UNKNOWN)
        ]
    );
    assert_eq!(out["results"][1].get("needsForce"), None);
}

#[tokio::test]
async fn a_run_member_resumes_with_its_run_arguments() {
    let env = runs_with(&[]);
    let st = env.store.clone().unwrap();
    let rec = st
        .start(run::StartOptions {
            objective: "o".into(),
            projection: run::INLINE.into(),
            isolation: run::ISOLATION_NONE.into(),
            coordinator_tool_id: "tool-a".into(),
            ..run::StartOptions::default()
        })
        .unwrap();
    for tool in ["tool-b", "tool-c", "tool-e"] {
        st.add_member(
            &rec.id,
            run::MemberSpec {
                role: tool.into(),
                agent: "claude".into(),
                tool_id: tool.into(),
                ..run::MemberSpec::default()
            },
        )
        .unwrap();
    }
    for (tool, id) in [("tool-a", "a-s"), ("tool-b", "b-s"), ("tool-e", "e-s")] {
        began(&env.srv, tool, id).await;
    }
    off(&env.srv, |s| s.sessions.note("tool-c", "claude", "c-s"))
        .await
        .unwrap();
    let obs = ContextObservation {
        session_id: "b-run".into(),
        ..ContextObservation::default()
    };
    st.observe_context("tool-b", &obs, ContextPolicy::default_policy());
    let done = st.member_by_tool("tool-e").unwrap().id;
    let body = json!({"runId": rec.id, "memberId": done, "toolId": "tool-e",
        "outcome": "succeeded", "summary": "끝"});
    let (status, out) = send(&env.srv, "/api/runs/report", &body).await;
    assert_eq!(status, 200, "{out}");
    env.io.pastes.lock().unwrap().clear();
    for tool in ["tool-a", "tool-b", "tool-c", "tool-e"] {
        let (_, out) = send(&env.srv, RESUME, &json!({"id": tool})).await;
        assert_eq!(told(&out), [(tool, "resumed", "")]);
    }
    let p = pasted(&env);
    for (tool, id, member) in [
        ("tool-a", "a-s", false),
        ("tool-b", "b-run", true),
        ("tool-c", "c-s", true),
        ("tool-e", "e-s", false),
    ] {
        assert!(p[tool].contains(id), "{tool} {}", p[tool]);
        assert_eq!(p[tool].contains("allowedTools"), member, "{tool}");
    }
}

#[tokio::test]
async fn the_menu_learns_what_it_can_resume_but_not_the_id() {
    let env = runs_with(&[]);
    let ask = |id: &'static str| {
        let srv = Arc::clone(&env.srv);
        async move { get(&srv, &format!("/api/tools/session?id={id}")).await }
    };
    let none = json!({"toolId": "tool-a", "agent": "", "resumable": false, "closed": false});
    assert_eq!(ask("tab-a").await.json(), none);
    began(&env.srv, "tool-a", S1).await;
    off(&env.srv, |s| s.sessions.close("tool-a", S1))
        .await
        .unwrap();
    let r = ask("tab-a").await;
    assert!(!r.body.contains(S1), "{}", r.body);
    assert_eq!(
        r.json(),
        json!({"toolId": "tool-a", "agent": "claude", "resumable": true, "closed": true})
    );
    assert_eq!(ask("none").await.status, 404);
}
