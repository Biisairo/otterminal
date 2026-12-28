use serde_json::json;

use super::*;
use crate::otterctl::chatmcp::{ChatMcp, Host};
use crate::otterctl::todo;

fn tmp() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

const LIST: &str = r#"{"toolId":"self-tool","items":[],"undelivered":false}"#;

fn mcp(env: &Env, name: &str, args: Value) -> (String, bool) {
    let e = env.clone();
    let m = ChatMcp::new(
        Host::default(),
        String::new(),
        "self-tool".to_owned(),
        Box::new(|| None),
        Box::new(String::new),
        Box::new(|_, _| true),
        Box::new(move |op, a| todo::call(&e, op, a)),
    );
    let line = json!({
        "jsonrpc": "2.0", "id": 1, "method": "tools/call",
        "params": {"name": name, "arguments": args},
    });
    let input = format!("{line}\n");
    let mut out = Vec::new();
    m.serve(&mut input.as_bytes(), &mut out);
    let v: Value = serde_json::from_slice(&out).unwrap();
    let r = &v["result"];
    (
        r["content"][0]["text"]
            .as_str()
            .unwrap_or_default()
            .to_owned(),
        r["isError"].as_bool().unwrap_or(false),
    )
}

#[test]
fn mcp_and_cli_ask_and_answer_the_same() {
    let home = tmp();
    let cases: &[(&[&str], &str, Value)] = &[
        (&["todo"], "todo_list", json!({})),
        (
            &["todo", "list", "--at", "u-1"],
            "todo_list",
            json!({"tab": "u-1"}),
        ),
        (
            &[
                "todo", "add", "고칠", "일", "--memo", "m", "--after", "a,b", "--before", "c",
            ],
            "todo_add",
            json!({"title": "고칠 일", "memo": "m", "after": ["a", "b"], "before": "c"}),
        ),
        (
            &[
                "todo",
                "edit",
                "i",
                "--rev",
                "3",
                "--state",
                "blocked",
                "--reason",
                "답을 기다림",
            ],
            "todo_edit",
            json!({"item": "i", "rev": 3, "state": "blocked", "reason": "답을 기다림"}),
        ),
        (
            &["todo", "edit", "i", "--rev", "3", "--wait", "other"],
            "todo_edit",
            json!({"item": "i", "rev": 3, "wait": "other"}),
        ),
        (
            &["todo", "edit", "i", "--rev=3", "--after="],
            "todo_edit",
            json!({"item": "i", "rev": 3, "after": []}),
        ),
        (&["todo", "move", "i"], "todo_move", json!({"item": "i"})),
        (
            &["todo", "remove", "i", "--rev", "4"],
            "todo_remove",
            json!({"item": "i", "rev": 4}),
        ),
    ];
    for (args, name, params) in cases {
        let srv = TestServer::fixed(200, LIST);
        let env = srv.env(home.path());
        let (code, out, err) = ctl(&env, args);
        assert_eq!((code, err.as_str()), (0, ""), "{args:?}");
        let (text, failed) = mcp(&env, name, params.clone());
        assert!(!failed, "{text}");
        assert_eq!(out.trim_end(), text, "{args:?}");
        let got = srv.requests();
        assert_eq!(got.len(), 2, "{args:?}");
        assert_eq!(got[0].target, got[1].target, "{args:?}");
        assert_eq!(got[0].json(), got[1].json(), "{args:?}");
    }
}

#[test]
fn a_change_names_the_caller_and_the_target() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let env = srv.env(home.path());
    ctl(&env, &["todo", "add", "일", "--at", "u-9"]);
    ctl(
        &env,
        &["todo", "edit", "i", "--rev", "2", "--title", "새 이름"],
    );
    let got = srv.requests();
    assert_eq!(got[0].target, "/api/todos/change");
    assert_eq!(
        got[0].json(),
        json!({"id": "u-9", "from": "self-tool", "op": "add", "title": "일"})
    );
    assert_eq!(
        got[1].json(),
        json!({"id": "self-tool", "from": "self-tool", "op": "edit", "item": "i", "rev": 2, "patch": {"title": "새 이름"}})
    );
}

#[test]
fn a_refusal_shows_the_current_list_both_ways() {
    let body = r#"{"error":"stale_item","todo":{"items":[{"title":"지금"}]}}"#;
    let srv = TestServer::fixed(409, body);
    let home = tmp();
    let env = srv.env(home.path());
    let (code, out, err) = ctl(&env, &["todo", "remove", "i", "--rev", "1"]);
    assert_eq!((code, out.as_str()), (1, ""));
    assert_eq!(err.trim_end(), body);
    let (text, failed) = mcp(&env, "todo_remove", json!({"item": "i", "rev": 1}));
    assert!(failed);
    assert_eq!(text, body);
}

#[test]
fn bad_arguments_never_reach_the_server() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let env = srv.env(home.path());
    for args in [
        &["todo", "add"][..],
        &["todo", "edit", "i", "--title", "t"],
        &["todo", "edit", "i", "--rev", "x"],
        &["todo", "edit", "i", "--rev", "1", "--state", "nope"],
        &["todo", "edit", "i", "--rev", "1", "--wait", "nope"],
        &["todo", "remove", "i"],
        &["todo", "remove", "--rev", "1"],
        &["todo", "move"],
        &["todo", "hand-over"],
        &["todo", "fly"],
    ] {
        let (code, _, err) = ctl(&env, args);
        assert_eq!(code, 2, "{args:?} {err}");
        assert!(!err.is_empty(), "{args:?}");
    }
    let (_, failed) = mcp(&env, "todo_edit", json!({"item": "i", "title": "t"}));
    assert!(failed, "rev 없이 고쳤다");
    assert!(srv.requests().is_empty());
    let (code, out, _) = ctl(&env, &["todo", "--help"]);
    assert_eq!(code, 0);
    assert!(out.contains("otterctl todo"), "{out}");
}

#[test]
fn a_dead_server_is_an_error_both_ways() {
    let home = tmp();
    let env = env_at(home.path(), closed_port());
    assert_eq!(ctl(&env, &["todo"]).0, 1);
    assert!(mcp(&env, "todo_list", json!({})).1);
}

#[test]
fn hand_over_moves_from_this_tab() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let env = srv.env(home.path());
    assert_eq!(ctl(&env, &["todo", "hand-over", "--to", "u-2"]).0, 0);
    let got = srv.requests();
    assert_eq!(got[0].target, "/api/todos/hand-over");
    assert_eq!(got[0].json(), json!({"from": "self-tool", "to": "u-2"}));
}

fn delegating(refuse: bool) -> TestServer {
    delegating_with(refuse, json!({"ok": true}), json!({"status": "ready"}))
}

fn delegating_with(refuse: bool, linked: Value, waited: Value) -> TestServer {
    TestServer::new(move |r| {
        let path = r.target.split('?').next().unwrap_or_default();
        let body = match path {
            "/api/todos" => json!({"items": [{"id": "i", "rev": 2, "title": "맡길 일"}]}),
            "/api/whoami" => json!({"uuid": "tab-1"}),
            "/api/commands" => {
                json!({"delivered": 1, "newTabs": [{"uuid": "tab-2", "toolId": "w-1"}]})
            }
            "/api/todos/delegate" if refuse => {
                return (409, br#"{"error":"stale_item"}"#.to_vec());
            }
            "/api/todos/delegate" => linked.clone(),
            "/api/tools/activity/wait" => waited.clone(),
            _ => json!({"ok": true}),
        };
        (200, body.to_string().into_bytes())
    })
}

#[test]
fn delegate_opens_a_tab_links_the_item_and_starts_claude_there() {
    let srv = delegating(false);
    let home = tmp();
    let env = srv.env(home.path());
    let dir = home.path().to_str().unwrap();
    let (code, out, err) = ctl(&env, &["todo", "delegate", "i", "--rev", "2", "--cwd", dir]);
    assert_eq!(code, 0, "{out} {err}");
    let got = srv.requests();
    let at = |p: &str| got.iter().position(|r| r.target.starts_with(p)).unwrap();
    let cmd = got[at("/api/commands")].json();
    assert_eq!(cmd["action"], "newTab");
    assert_eq!(cmd["args"]["location"], "tab-1");
    let link = at("/api/todos/delegate");
    assert_eq!(
        got[link].json(),
        json!({"id": "self-tool", "from": "self-tool", "item": "i", "rev": 2, "to": "w-1", "agent": "claude"})
    );
    let typed: Vec<String> = got
        .iter()
        .filter(|r| r.target == "/api/tools/input")
        .map(|r| r.json()["text"].as_str().unwrap_or_default().to_owned())
        .collect();
    assert!(
        typed[0].starts_with("cd ") && typed[0].contains(dir),
        "{typed:?}"
    );
    assert_eq!(typed[1], "claude");
    assert!(at("/api/tools/input") > link, "잇기 전에 띄웠다");
}

fn typed_by(srv: &TestServer) -> Vec<String> {
    srv.requests()
        .iter()
        .filter(|r| r.target == "/api/tools/input")
        .map(|r| r.json()["text"].as_str().unwrap_or_default().to_owned())
        .collect()
}

#[test]
fn delegate_starts_the_named_agent() {
    for agent in ["omp", "pi", "claude"] {
        let srv = delegating(false);
        let home = tmp();
        let env = srv.env(home.path());
        let args = ["todo", "delegate", "i", "--rev", "2", "--agent", agent];
        assert_eq!(ctl(&env, &args).0, 0, "{agent}");
        assert_eq!(typed_by(&srv)[1], agent);
        let got = srv.requests();
        let link = got.iter().find(|r| r.target == "/api/todos/delegate");
        assert_eq!(link.unwrap().json()["agent"], agent);
    }
}

#[test]
fn an_agent_that_needs_a_first_prompt_starts_with_it() {
    let srv = delegating_with(
        false,
        json!({"prompt": "it's first"}),
        json!({"status": "timeout", "state": "working"}),
    );
    let home = tmp();
    let env = srv.env(home.path());
    let args = ["todo", "delegate", "i", "--rev", "2", "--agent", "codex"];
    let (code, _, err) = ctl(&env, &args);
    assert_eq!(
        (code, err.as_str()),
        (0, ""),
        "일하고 있는데 준비되지 않았다고 했다"
    );
    let quoted = otter_shared_platform::current().shell.quote("it's first");
    assert_eq!(typed_by(&srv)[1], format!("codex {quoted}"));
}

#[test]
fn delegate_names_the_agent_that_is_not_ready() {
    let srv = delegating_with(
        false,
        json!({}),
        json!({"status": "timeout", "state": "unknown"}),
    );
    let home = tmp();
    let env = srv.env(home.path());
    let args = ["todo", "delegate", "i", "--rev", "2", "--agent", "pi"];
    let (code, _, err) = ctl(&env, &args);
    assert_eq!(code, 0);
    assert!(err.contains("pi 가 아직") && err.contains("tab-2"), "{err}");
}

#[test]
fn delegate_refuses_an_agent_it_does_not_know() {
    let srv = delegating(false);
    let home = tmp();
    let env = srv.env(home.path());
    for agent in ["nobody", "codex; id", ""] {
        let args = ["todo", "delegate", "i", "--rev", "2", "--agent", agent];
        let (code, _, err) = ctl(&env, &args);
        assert_eq!(code, 2, "{agent}");
        assert!(err.contains("claude, codex, omp, pi"), "{err}");
    }
    assert!(srv.requests().is_empty());
}

#[test]
fn a_refused_delegation_closes_the_tab_it_opened() {
    let srv = delegating(true);
    let home = tmp();
    let env = srv.env(home.path());
    let (code, _, err) = ctl(&env, &["todo", "delegate", "i", "--rev", "2"]);
    assert_eq!(code, 1);
    assert!(err.contains("stale_item"), "{err}");
    let got = srv.requests();
    assert!(!got.iter().any(|r| r.target == "/api/tools/input"));
    let last = got.last().unwrap().json();
    assert_eq!(last["action"], "closeTab");
    assert_eq!(last["args"]["location"], "tab-2");
}

#[test]
fn a_bad_delegation_opens_nothing() {
    let srv = delegating(false);
    let home = tmp();
    let env = srv.env(home.path());
    for (args, want) in [
        (&["todo", "delegate", "i"][..], 2),
        (&["todo", "delegate", "--rev", "2"], 2),
        (&["todo", "delegate", "none", "--rev", "2"], 1),
        (
            &[
                "todo",
                "delegate",
                "i",
                "--rev",
                "2",
                "--cwd",
                "/no/such/dir",
            ],
            2,
        ),
        (&["todo", "delegate", "i", "--rev", "2", "--at", "u-9"], 2),
    ] {
        assert_eq!(ctl(&env, args).0, want, "{args:?}");
    }
    assert!(!srv.requests().iter().any(|r| r.target == "/api/commands"));
}

#[cfg(unix)]
#[test]
fn a_folder_that_could_type_keys_opens_nothing() {
    let srv = delegating(false);
    let home = tmp();
    let env = srv.env(home.path());
    for name in ["a\nid", "a\x1b[201~\rid", "a\x03id"] {
        let dir = home.path().join(name);
        std::fs::create_dir(&dir).unwrap();
        let dir = dir.to_str().unwrap();
        let (code, _, err) = ctl(&env, &["todo", "delegate", "i", "--rev", "2", "--cwd", dir]);
        assert_eq!(code, 2, "{name:?}");
        assert!(!err.trim_end().contains(char::is_control), "{err:?}");
    }
    assert!(srv.requests().is_empty());
}

#[test]
fn auto_switches_the_named_or_own_tab() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let env = srv.env(home.path());
    assert_eq!(ctl(&env, &["todo", "auto", "off"]).0, 0);
    assert_eq!(ctl(&env, &["todo", "auto", "on", "--at", "u-9"]).0, 0);
    let got = srv.requests();
    assert_eq!(got[0].target, "/api/todos/auto");
    assert_eq!(
        got[0].json(),
        json!({"id": "self-tool", "from": "self-tool", "on": false})
    );
    assert_eq!(
        got[1].json(),
        json!({"id": "u-9", "from": "self-tool", "on": true})
    );
    for args in [&["todo", "auto"][..], &["todo", "auto", "maybe"]] {
        assert_eq!(ctl(&env, args).0, 2, "{args:?}");
    }
    assert_eq!(srv.requests().len(), 2);
}

#[test]
fn a_tab_less_shell_must_name_the_tab() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let mut env = srv.env(home.path());
    env.set(otter_shared_otterenv::ENV_TOOL_ID, "");
    assert_eq!(ctl(&env, &["todo"]).0, 2);
    assert_eq!(ctl(&env, &["todo", "--at", "u-1"]).0, 0);
    assert_eq!(srv.requests().len(), 1);
}

#[test]
fn mcp_reads_other_tabs_but_changes_only_its_own() {
    let srv = TestServer::fixed(200, LIST);
    let home = tmp();
    let env = srv.env(home.path());
    for (name, args) in [
        ("todo_add", json!({"title": "t", "tab": "u-9"})),
        (
            "todo_edit",
            json!({"item": "i", "rev": 1, "title": "t", "tab": "u-9"}),
        ),
        ("todo_move", json!({"item": "i", "tab": "u-9"})),
        ("todo_remove", json!({"item": "i", "rev": 1, "tab": "u-9"})),
    ] {
        let (text, failed) = mcp(&env, name, args);
        assert!(failed && text.contains("otterctl todo"), "{name} {text}");
    }
    assert!(srv.requests().is_empty(), "다른 탭의 목록을 고쳤다");
    assert!(!mcp(&env, "todo_list", json!({"tab": "u-9"})).1);
    assert!(!mcp(&env, "todo_add", json!({"title": "t", "tab": "self-tool"})).1);
}
