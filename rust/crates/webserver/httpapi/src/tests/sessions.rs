use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use otter_shared_toolhub::ShellState;
use serde_json::{Value, json};

use super::attnenv::{Env, tracked_tweaked};
use super::support::*;
use super::toolenv::{ToolEnv, tool_env, tool_env_with};
use crate::Server;
use crate::session_recover::*;

const SESSION: &str = "/api/tools/session";
const RESUME: &str = "/api/tools/session/resume";
const S1: &str = "11111111-1111-4111-8111-111111111111";
const S2: &str = "22222222-2222-4222-8222-222222222222";

type Shells = Arc<Mutex<HashMap<&'static str, ShellState>>>;

fn probe(srv: &mut Server, shells: &Shells) {
    let s = Arc::clone(shells);
    srv.recover.probe = Some(Box::new(move |id, _| {
        s.lock()
            .unwrap()
            .get(id)
            .copied()
            .unwrap_or(ShellState::Idle)
    }));
    srv.recover.dirs = Some(Box::new(Vec::new));
}

fn with_shells(shells: &[(&'static str, ShellState)]) -> ToolEnv {
    let shells: Shells = Arc::new(Mutex::new(shells.iter().copied().collect()));
    seated(tool_env_with(|_| {}, |srv| probe(srv, &shells)))
}

fn seated(env: ToolEnv) -> ToolEnv {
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

fn pasted(env: &ToolEnv) -> HashMap<String, String> {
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
    let env = seated(tool_env(|_| {}));
    let (status, out) = began(&env.srv, "tool-a", S1).await;
    assert_eq!((status, out), (200, json!({"ok": true})));
    assert_eq!(kept(&env.srv, "tool-a"), Some((S1.to_owned(), false)));
}

#[tokio::test]
async fn a_disk_that_refuses_is_not_the_hooks_problem() {
    let env = tool_env(|_| {});
    let (status, out) = began(&env.srv, "tool-a", S1).await;
    assert_eq!((status, out), (200, json!({"ok": true})));
    assert_eq!(kept(&env.srv, "tool-a"), None);
}

#[tokio::test]
async fn a_report_that_names_no_session_or_agent_is_not_kept() {
    let env = seated(tool_env(|_| {}));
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
    let env = seated(tool_env(|_| {}));
    began(&env.srv, "tool-a", S1).await;
    began(&env.srv, "tool-b", S2).await;
    off(&env.srv, |s| s.prune_sessions(&|id| id == "tool-b")).await;
    assert_eq!(kept(&env.srv, "tool-a"), None);
    assert!(kept(&env.srv, "tool-b").is_some());
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_tool_exit_clears_what_the_tool_left() {
    let env = seated(tool_env(|_| {}));
    for tool in ["tool-a", "tool-b"] {
        began(&env.srv, tool, S1).await;
        let usage = json!({"toolId": tool, "usage": {"sessionId": S1}});
        assert_eq!(send(&env.srv, "/api/tools/usage", &usage).await.0, 200);
        let todo = json!({"id": tool, "from": "tool-c", "op": "add", "title": "일"});
        let (status, out) = send(&env.srv, "/api/todos/change", &todo).await;
        assert_eq!(status, 200, "{out}");
        env.srv.inbox.mark_by_link(tool);
        assert_eq!(env.srv.deliver_envelope(tool, "글"), Ok("held"));
    }
    let stop = tokio_util::sync::CancellationToken::new();
    env.srv.start_tool_prune(stop.clone());
    env.io.set_has("tool-a", false);
    env.srv.kick_tool_prune();
    for _ in 0..200 {
        if kept(&env.srv, "tool-a").is_none() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    stop.cancel();
    assert_eq!(kept(&env.srv, "tool-a"), None);
    assert!(env.srv.todos.get("tool-a").is_none());
    assert!(env.srv.agents.usage.get("tool-a").is_none());
    assert_eq!(env.srv.inbox.link_state("tool-a"), (false, 0));
    assert!(kept(&env.srv, "tool-b").is_some());
    assert!(env.srv.todos.get("tool-b").is_some());
    assert!(env.srv.agents.usage.get("tool-b").is_some());
    assert_eq!(env.srv.inbox.link_state("tool-b"), (false, 2));
}

#[tokio::test]
async fn one_tab_resumes_its_last_session_once() {
    let env = with_shells(&[]);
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
        let env = with_shells(&[("tool-a", shell)]);
        began(&env.srv, "tool-a", S1).await;
        let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
        assert_eq!(told(&out), [("tool-a", "skipped", why)]);
        assert!(pasted(&env).is_empty());
    }
}

#[tokio::test]
async fn an_unknown_shell_needs_force() {
    let env = with_shells(&[("tool-a", ShellState::Unknown)]);
    began(&env.srv, "tool-a", S1).await;
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "skipped", REASON_UNKNOWN)]);
    assert_eq!(out["results"][0]["needsForce"], true);
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
    assert_eq!(told(&out), [("tool-a", "resumed", "")]);
}

#[tokio::test]
async fn resume_refuses_what_it_cannot_read() {
    let env = with_shells(&[]);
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
    let env = with_shells(&[("tool-c", ShellState::Unknown)]);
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
async fn the_menu_learns_what_it_can_resume_but_not_the_id() {
    let env = with_shells(&[]);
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

#[tokio::test(start_paused = true)]
async fn nothing_is_pruned_without_an_event() {
    let env = seated(tool_env(|_| {}));
    let stop = tokio_util::sync::CancellationToken::new();
    env.srv.start_tool_prune(stop.clone());
    tokio::time::sleep(Duration::from_secs(60 * 60)).await;
    let runs = env
        .srv
        .tool_prune
        .runs
        .load(std::sync::atomic::Ordering::Relaxed);
    stop.cancel();
    assert_eq!(runs, 0);
}

#[tokio::test]
async fn the_shell_check_learns_the_pids_of_the_session() {
    let registry = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(registry.path().join("sessions")).unwrap();
    std::fs::write(
        registry.path().join("sessions/4242.json"),
        json!({"pid": 4242, "sessionId": S1}).to_string(),
    )
    .unwrap();
    let asked: Arc<Mutex<Option<Vec<i64>>>> = Arc::default();
    let (seen, dir) = (Arc::clone(&asked), registry.path().to_path_buf());
    let env = seated(tool_env_with(
        |_| {},
        move |srv| {
            srv.recover.probe = Some(Box::new(move |_, pids| {
                *seen.lock().unwrap() = pids.map(<[i64]>::to_vec);
                ShellState::Idle
            }));
            srv.recover.dirs = Some(Box::new(move || vec![dir.clone()]));
        },
    ));
    began(&env.srv, "tool-a", S1).await;
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "resumed", "")]);
    assert_eq!(*asked.lock().unwrap(), Some(vec![4242]));
}

#[test]
fn recover_static_table() {
    let ok = RecoverTarget {
        tool_id: "T".into(),
        agent: "claude".into(),
        session_id: "S".into(),
    };
    let with = |f: &dyn Fn(&mut RecoverTarget)| {
        let mut c = ok.clone();
        f(&mut c);
        c
    };
    let cases: Vec<(&str, RecoverTarget, bool, &str)> = vec![
        (
            "도구 id 없음",
            with(&|c| {
                c.tool_id.clear();
                c.agent.clear()
            }),
            true,
            REASON_NO_TOOL,
        ),
        ("도구 죽음", ok.clone(), false, REASON_NO_TOOL),
        (
            "에이전트 모름",
            with(&|c| {
                c.agent.clear();
                c.session_id.clear()
            }),
            true,
            REASON_NO_AGENT,
        ),
        (
            "등록부에 없는 에이전트",
            with(&|c| c.agent = "없는것".into()),
            true,
            REASON_NO_RESUME,
        ),
        (
            "세션 없음(codex)",
            with(&|c| {
                c.agent = "codex".into();
                c.session_id.clear()
            }),
            true,
            REASON_NO_SESSION,
        ),
        (
            "세션 없음",
            with(&|c| c.session_id.clear()),
            true,
            REASON_NO_SESSION,
        ),
        (
            "세션 형식",
            with(&|c| c.session_id = "a;b".into()),
            true,
            REASON_BAD_SESSION,
        ),
        ("통과", ok.clone(), true, ""),
    ];
    for (name, t, live, want) in cases {
        let got = recover_static(&t, live).err().unwrap_or("");
        assert_eq!(got, want, "{name}");
    }
}

#[test]
fn recover_dynamic_table() {
    use ShellState::*;
    let cases = [
        ("등록부 모름", false, Idle, false, REASON_UNKNOWN, true),
        ("셸 모름", true, Unknown, false, REASON_UNKNOWN, true),
        (
            "이 셸에서 돈다",
            true,
            Here,
            false,
            REASON_RUNNING_HERE,
            false,
        ),
        (
            "다른 곳에서 돈다",
            true,
            Elsewhere,
            false,
            REASON_RUNNING_ELSEWHERE,
            false,
        ),
        ("셸 점유", true, Busy, false, REASON_BUSY, false),
        ("빈 셸", true, Idle, false, "", false),
        ("강제 + 셸 모름", true, Unknown, true, "", false),
        ("강제 + 등록부 모름 + 빈 셸", false, Idle, true, "", false),
        (
            "강제여도 점유는 건너뜀",
            false,
            Busy,
            true,
            REASON_BUSY,
            false,
        ),
        (
            "강제여도 이 셸에서 돌면 건너뜀",
            true,
            Here,
            true,
            REASON_RUNNING_HERE,
            false,
        ),
        (
            "강제여도 다른 곳에서 돌면 건너뜀",
            true,
            Elsewhere,
            true,
            REASON_RUNNING_ELSEWHERE,
            false,
        ),
    ];
    for (name, reg, shell, force, want, nf) in cases {
        assert_eq!(recover_dynamic(reg, shell, force), (want, nf), "{name}");
    }
}

async fn began_as(srv: &Arc<Server>, agent: &str, tool: &str, id: &str) {
    let body = json!({"toolId": tool, "sessionId": id, "agent": agent});
    assert_eq!(send(srv, SESSION, &body).await.0, 200);
}

#[tokio::test]
async fn each_agent_resumes_in_its_own_way() {
    for (agent, want) in [
        ("codex", "codex resume"),
        ("omp", "omp --resume="),
        ("pi", "pi --session"),
    ] {
        let env = with_shells(&[]);
        began_as(&env.srv, agent, "tool-a", S1).await;
        let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
        assert_eq!(told(&out), [("tool-a", "resumed", "")], "{agent}");
        let line = pasted(&env)["tool-a"].clone();
        assert!(
            line.replace('\'', "").starts_with(want) && line.contains(S1),
            "{line}"
        );
    }
}

#[tokio::test]
async fn a_session_open_in_another_tab_is_not_resumed() {
    for agent in ["codex", "omp", "pi"] {
        let env = with_shells(&[("tool-b", ShellState::Busy)]);
        for tool in ["tool-a", "tool-b"] {
            began_as(&env.srv, agent, tool, S1).await;
        }
        let _link = env.srv.inbox.attach_link("tool-b", "l1");
        let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
        assert_eq!(
            told(&out),
            [("tool-a", "skipped", REASON_RUNNING_ELSEWHERE)],
            "{agent}"
        );
        assert!(pasted(&env).is_empty());
    }
}

#[tokio::test]
async fn a_session_that_may_be_open_elsewhere_needs_force() {
    let env = with_shells(&[("tool-b", ShellState::Unknown)]);
    for tool in ["tool-a", "tool-b"] {
        began_as(&env.srv, "codex", tool, S1).await;
    }
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "skipped", REASON_UNKNOWN)]);
    assert_eq!(out["results"][0]["needsForce"], true);
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a", "force": true})).await;
    assert_eq!(told(&out), [("tool-a", "resumed", "")]);
}

#[tokio::test]
async fn another_session_or_an_empty_tab_does_not_stop_a_resume() {
    let env = with_shells(&[("tool-b", ShellState::Busy), ("tool-c", ShellState::Idle)]);
    began_as(&env.srv, "codex", "tool-a", S1).await;
    began_as(&env.srv, "codex", "tool-b", S2).await;
    began_as(&env.srv, "codex", "tool-c", S1).await;
    let _link = env.srv.inbox.attach_link("tool-b", "l1");
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "resumed", "")]);
}

#[tokio::test]
async fn an_agent_still_linked_in_the_tab_is_running_here() {
    let env = with_shells(&[("tool-a", ShellState::Busy)]);
    began_as(&env.srv, "pi", "tool-a", S1).await;
    let _link = env.srv.inbox.attach_link("tool-a", "l1");
    let (_, out) = send(&env.srv, RESUME, &json!({"id": "tool-a"})).await;
    assert_eq!(told(&out), [("tool-a", "skipped", REASON_RUNNING_HERE)]);
}

#[tokio::test]
async fn an_active_tab_tells_which_agent_runs_there() {
    let env = tabs(ShellState::Busy);
    env.tr.set_activity("p1", "working", "", "");
    let told = async || get(&env.srv, "/api/tools/activity").await.json()["activities"][0].clone();
    assert!(told().await.get("agent").is_none());
    began_as(&env.srv, "codex", "p1", S1).await;
    assert_eq!(told().await["agent"], "codex");
}
