//! Go `internal/shared/agentadapter` 테스트의 관측 동작 부분.

use std::fs;
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, SystemTime};

use otter_gocompat::json;
use otter_shared_agentadapter::*;
use otter_shared_platform::{ShellProvider, ShellSpec};
use otter_shared_statusline::Usage;
use serde_json::{Value, json};

fn parse(id: &str, payload: &str) -> Option<Report> {
    (get(id).unwrap().hook_parse)(payload.as_bytes())
}

/// 인용을 가로채는 대역. 어떤 값이 인용을 거쳤는지만 본다.
#[derive(Default)]
struct RecordingShell {
    seen: Mutex<Vec<String>>,
}

impl ShellProvider for RecordingShell {
    fn echo_command(&self, _: &str) -> Vec<String> {
        Vec::new()
    }
    fn run_command(&self, _: &str) -> Vec<String> {
        Vec::new()
    }
    fn shell(&self, _: &Path) -> ShellSpec {
        ShellSpec::default()
    }
    fn hook_root(&self) -> &'static str {
        ""
    }
    fn quote(&self, s: &str) -> String {
        self.seen.lock().unwrap().push(s.to_owned());
        format!("«{s}»")
    }
}

#[test]
fn get_unknown_agent_is_a_clear_error() {
    let err = get("gpt-9").unwrap_err();
    assert!(matches!(err, Error::UnknownAgent { .. }));
    assert_eq!(
        err.to_string(),
        r#"unknown_agent: "gpt-9" (알려진 것: claude, codex, omp, pi)"#
    );
    assert!(matches!(get(""), Err(Error::UnknownAgent { .. })));
}

#[test]
fn get_known_agents_and_ids() {
    assert_eq!(ids(), ["claude", "codex", "omp", "pi"]);
    for id in ids() {
        let ad = get(id).unwrap();
        assert_eq!(ad.id, id);
        assert!(!ad.detect_cmd.is_empty() && !ad.launch.is_empty());
        assert!(ad.policy_injection.session_scoped, "{id}");
        assert!(!ad.policy_injection.flags.is_empty(), "{id}");
    }
}

#[test]
fn link_takers() {
    for id in ["claude", "omp", "pi"] {
        assert!(takes_link(id, ""), "{id}");
        assert!(takes_link(id, "s"), "{id}");
    }
    for id in ["", "zsh", "node"] {
        assert!(!takes_link(id, "s"), "{id}");
    }
    assert!(!takes_link("codex", ""));
    assert!(takes_link("codex", "s"));
}

#[test]
fn registry_lookups() {
    assert_eq!(status_line_reporter(), Some("claude"));
    assert_eq!(shim_commands(), ["claude", "codex", "omp", "pi"]);
    for id in ids() {
        assert_eq!(by_command(get(id).unwrap().detect_cmd).unwrap().id, id);
    }
    for n in ["", "zsh", "bash", "node"] {
        assert!(by_command(n).is_none(), "{n}");
    }
}

#[cfg(unix)]
#[test]
fn installed_checks_agent_bin_dir_then_path() {
    use std::os::unix::fs::PermissionsExt;
    // 프로세스 환경을 바꾸므로 이 시험만 환경을 쓴다.
    let ad = get("claude").unwrap();
    let empty = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    let exe = bin.path().join(ad.detect_cmd);
    fs::write(&exe, "#!/bin/sh\n").unwrap();
    fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
    let saved = std::env::var_os("PATH");
    // SAFETY: 이 시험 바이너리에서 PATH·OTTERMINAL_AGENT_BIN_DIR 을 읽고 쓰는 시험은 이것 하나다.
    unsafe {
        std::env::set_var("PATH", empty.path());
        std::env::set_var(otter_shared_otterenv::ENV_AGENT_BIN_DIR, "");
    }
    assert!(!ad.installed());
    unsafe { std::env::set_var(otter_shared_otterenv::ENV_AGENT_BIN_DIR, bin.path()) };
    assert!(ad.installed());
    unsafe {
        std::env::set_var(otter_shared_otterenv::ENV_AGENT_BIN_DIR, "");
        std::env::set_var("PATH", bin.path());
    }
    assert!(ad.installed());
    unsafe {
        match saved {
            Some(p) => std::env::set_var("PATH", p),
            None => std::env::remove_var("PATH"),
        }
        std::env::remove_var(otter_shared_otterenv::ENV_AGENT_BIN_DIR);
    }
}

#[test]
fn hook_parse_reached_through_the_registry() {
    let r = parse(
        "claude",
        r#"{"hook_event_name":"Notification","notification_type":"permission_prompt"}"#,
    )
    .unwrap();
    assert_eq!(r.state, "waiting");
    assert_eq!(
        parse("codex", r#"{"type":"agent-turn-complete"}"#)
            .unwrap()
            .state,
        "done"
    );
    assert_eq!(
        parse("codex", r#"{"hook_event_name":"Stop"}"#)
            .unwrap()
            .state,
        "done"
    );
}

#[test]
fn omp_confirmed_values() {
    let omp = get("omp").unwrap();
    assert_eq!((omp.detect_cmd, omp.launch), ("omp", &["omp"][..]));
    assert_eq!(omp.policy_injection.flags, ["-e", "--config"]);
}

#[test]
fn resume_lines() {
    let sh = RecordingShell::default();
    let claude = get("claude").unwrap();
    assert_eq!(
        claude.resume_line_in(&sh, "abc-123").unwrap(),
        "claude «--resume» «abc-123»"
    );
    assert_eq!(*sh.seen.lock().unwrap(), ["--resume", "abc-123"]);
    let omp = get("omp").unwrap();
    assert_eq!(omp.resume_line_in(&sh, "s1").unwrap(), "omp «--resume=s1»");
    let codex = get("codex").unwrap();
    assert_eq!(
        codex.resume_line_in(&sh, "s1").unwrap(),
        "codex «resume» «s1»"
    );
    let pi = get("pi").unwrap();
    assert_eq!(pi.resume_line_in(&sh, "s1").unwrap(), "pi «--session» «s1»");
    assert_eq!(
        claude.resume_line_in(&sh, "a;b").unwrap_err(),
        Error::BadSession
    );
}

#[test]
fn valid_session_ids() {
    let x128 = "x".repeat(128);
    for s in [
        "8f365211-937f-4591-8f20-2e03362d855e",
        "a",
        "A.b_c-9",
        x128.as_str(),
    ] {
        assert!(valid_session_id(s), "{s}");
    }
    let x129 = "x".repeat(129);
    for s in [
        "",
        "a;b",
        "$(rm)",
        "a b",
        "a'b",
        "a/b",
        x129.as_str(),
        "가",
        "-x",
        "--dangerously-skip-permissions",
        ".a",
        "_a",
    ] {
        assert!(!valid_session_id(s), "{s}");
    }
}

#[test]
fn claude_session_pids() {
    let claude = get("claude").unwrap();
    let f = claude.session_pids.unwrap();
    let a = tempfile::tempdir().unwrap();
    let b = tempfile::tempdir().unwrap();
    let write = |dir: &Path, name: &str, body: &str| {
        fs::create_dir_all(dir.join("sessions")).unwrap();
        fs::write(dir.join("sessions").join(name), body).unwrap();
    };
    write(a.path(), "11.json", r#"{"pid":11,"sessionId":"S"}"#);
    write(a.path(), "12.json", r#"{"pid":12,"sessionId":"other"}"#);
    write(a.path(), "13.json", "{깨짐");
    write(a.path(), "11.abc.key", r#"{"pid":99,"sessionId":"S"}"#);
    write(b.path(), "21.json", r#"{"pid":21,"sessionId":"S"}"#);
    let missing = tempfile::tempdir().unwrap().path().join("없음");
    let dirs = [
        a.path().to_path_buf(),
        b.path().to_path_buf(),
        missing.clone(),
    ];
    assert_eq!(f("S", &dirs), Some(vec![11, 21]));
    assert_eq!(f("S", &[missing]), Some(vec![]));
    let c = tempfile::tempdir().unwrap();
    fs::write(c.path().join("sessions"), "x").unwrap();
    assert_eq!(f("S", &[c.path().to_path_buf()]), None);
    assert!(get("omp").unwrap().session_pids.is_none());
}

// ── 훅 해석표 (TC-ASV-2·3·4, TGB-70, CBG, AEV-15) ──

#[test]
fn claude_hook_main_table() {
    let cases: &[(&str, &str, &str, &str)] = &[
        (
            r#"{"hook_event_name":"UserPromptSubmit","prompt":"고쳐줘"}"#,
            "working",
            "",
            "고쳐줘",
        ),
        (
            r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
            "working",
            "Bash",
            "ls",
        ),
        (
            r#"{"hook_event_name":"PostToolUse","tool_name":"Read","tool_input":{"file_path":"/a.go"}}"#,
            "working",
            "Read",
            "/a.go",
        ),
        (
            r#"{"hook_event_name":"PostToolUseFailure","tool_name":"Bash","tool_input":{"command":"make"},"error":"exit 2"}"#,
            "working",
            "Bash",
            "make",
        ),
        (
            r#"{"hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"rm x"}}"#,
            "waiting",
            "Bash",
            "rm x",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"permission_prompt","message":"needs permission"}"#,
            "waiting",
            "",
            "needs permission",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"elicitation_dialog","message":"m"}"#,
            "waiting",
            "",
            "m",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"elicitation_url_dialog","message":"m"}"#,
            "waiting",
            "",
            "m",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"agent_needs_input","message":"m"}"#,
            "waiting",
            "",
            "m",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"idle_prompt","message":"Claude is waiting for your input"}"#,
            "",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"Notification","notification_type":"auth_success"}"#,
            "",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"Notification","message":"m"}"#,
            "",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"PreCompact","trigger":"auto"}"#,
            "working",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"PostCompact","trigger":"manual"}"#,
            "idle",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"PostCompact","trigger":"auto"}"#,
            "",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"Stop","background_tasks":[{"id":"a1","status":"running"}]}"#,
            "done",
            "",
            "",
        ),
        (
            r#"{"hook_event_name":"StopFailure","error":"rate_limit"}"#,
            "done",
            "",
            "rate_limit",
        ),
        (
            r#"{"hook_event_name":"SessionStart","source":"startup"}"#,
            "idle",
            "",
            "startup",
        ),
        (
            r#"{"hook_event_name":"SessionStart","source":"compact"}"#,
            "",
            "",
            "",
        ),
        (r#"{"hook_event_name":"SessionEnd"}"#, "ended", "", ""),
        (r#"{"hook_event_name":"SubagentStop"}"#, "", "", ""),
        (
            r#"{"hook_event_name":"UserPromptSubmit","prompt":"<agent-message from=\"a922\">\n[Subagent hand-back] ..."}"#,
            "working",
            "",
            "<agent-message from=\"a922\">\n[Subagent hand-back] ...",
        ),
    ];
    for (p, state, tool, detail) in cases {
        let r = parse("claude", p).unwrap_or_else(|| panic!("{p}"));
        assert_eq!(
            (r.state.as_str(), r.tool.as_str(), r.detail.as_str()),
            (*state, *tool, *detail),
            "{p}"
        );
        assert!(r.sub.is_none(), "{p}");
    }
    assert!(parse("claude", r#"{"hook_event_name":"Bogus"}"#).is_none());
    assert!(parse("claude", "{").is_none());
}

#[test]
fn claude_hook_internal_agent_is_dropped() {
    for p in [
        r#"{"hook_event_name":"SubagentStop","agent_id":"a5b478e531a856437","agent_type":""}"#,
        r#"{"hook_event_name":"SubagentStop","agent_id":"a5b478e531a856437"}"#,
        r#"{"hook_event_name":"PreToolUse","agent_id":"a5b4","agent_type":"","tool_name":"Read"}"#,
    ] {
        assert!(parse("claude", p).is_none(), "{p}");
    }
}

#[test]
fn claude_hook_subagent_table() {
    let sub = |ev: &str, extra: &str| {
        format!(r#"{{"hook_event_name":"{ev}","agent_id":"a92","agent_type":"Explore"{extra}}}"#)
    };
    let cases = [
        (sub("SubagentStart", ""), "working", "", "", "", ""),
        (
            sub(
                "PreToolUse",
                r#","tool_name":"Grep","tool_input":{"pattern":"parse"}"#,
            ),
            "working",
            "Grep",
            "parse",
            "",
            "",
        ),
        (
            sub(
                "PostToolUse",
                r#","tool_name":"Bash","tool_input":{"command":"ls"}"#,
            ),
            "working",
            "Bash",
            "ls",
            "",
            "",
        ),
        (
            sub(
                "PostToolUseFailure",
                r#","tool_name":"Bash","tool_input":{"command":"x"}"#,
            ),
            "working",
            "Bash",
            "x",
            "",
            "",
        ),
        (
            sub(
                "PermissionRequest",
                r#","tool_name":"Bash","tool_input":{"command":"rm"}"#,
            ),
            "waiting",
            "Bash",
            "rm",
            "waiting",
            "rm",
        ),
        (
            sub(
                "Notification",
                r#","notification_type":"permission_prompt","message":"m""#,
            ),
            "waiting",
            "",
            "m",
            "waiting",
            "m",
        ),
        (sub("SubagentStop", ""), "done", "", "", "", ""),
        (
            sub(
                "PreToolUse",
                r#","tool_name":"SubagentHandback","tool_input":{"message":"r"}"#,
            ),
            "done",
            "SubagentHandback",
            "",
            "",
            "",
        ),
        (
            sub(
                "PostToolUse",
                r#","tool_name":"SubagentHandback","tool_input":{"message":"r"}"#,
            ),
            "done",
            "SubagentHandback",
            "",
            "",
            "",
        ),
        (
            sub(
                "PostToolUseFailure",
                r#","tool_name":"SubagentHandback","tool_input":{"message":"r"}"#,
            ),
            "done",
            "SubagentHandback",
            "",
            "",
            "",
        ),
    ];
    for (p, state, tool, detail, main_state, main_detail) in &cases {
        let r = parse("claude", p).unwrap();
        let s = r.sub.as_ref().unwrap_or_else(|| panic!("{p}"));
        assert_eq!(
            (
                s.agent_id.as_str(),
                s.agent_type.as_str(),
                s.state.as_str(),
                s.tool.as_str(),
                s.detail.as_str()
            ),
            ("a92", "Explore", *state, *tool, *detail),
            "{p}"
        );
        assert_eq!(r.state, *main_state, "{p}");
        if !main_state.is_empty() {
            assert_eq!(r.detail, *main_detail);
        }
    }
    let r = parse(
        "claude",
        &sub("Notification", r#","notification_type":"idle_prompt""#),
    )
    .unwrap();
    assert!(r.sub.is_none() && r.state.is_empty());
}

#[test]
fn claude_hook_bridge_fields() {
    let cases = [
        (
            r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"date > out.txt"},"tool_use_id":"toolu_1"}"#,
            "PreToolUse",
            "",
        ),
        (
            r#"{"hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","tool_input":{"questions":[{"question":"색?","options":[{"label":"red"}]}]},"tool_use_id":"toolu_2"}"#,
            "PreToolUse",
            r#"{"questions":[{"question":"색?","options":[{"label":"red"}]}]}"#,
        ),
        (
            r#"{"hook_event_name":"PermissionRequest","tool_name":"Bash","tool_input":{"command":"rm x"},"permission_suggestions":[]}"#,
            "PermissionRequest",
            r#"{"command":"rm x"}"#,
        ),
        (
            r#"{"hook_event_name":"PostToolUse","tool_name":"Bash","tool_input":{"command":"ls"},"tool_use_id":"toolu_3","tool_response":{"stdout":"secret"}}"#,
            "PostToolUse",
            "",
        ),
        (
            r#"{"hook_event_name":"StopFailure","error":"rate_limit"}"#,
            "StopFailure",
            "",
        ),
        (r#"{"hook_event_name":"Stop"}"#, "Stop", ""),
        (
            r#"{"hook_event_name":"PermissionRequest","agent_id":"a1","agent_type":"general","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
            "PermissionRequest",
            r#"{"command":"ls"}"#,
        ),
    ];
    for (p, hook, input) in cases {
        let r = parse("claude", p).unwrap();
        assert_eq!(r.hook, hook, "{p}");
        assert_eq!(String::from_utf8_lossy(&r.input.0), input, "{p}");
        assert!(!r.input_over);
    }
    let big = "a".repeat(BRIDGE_INPUT_MAX);
    let p = format!(
        r#"{{"hook_event_name":"PermissionRequest","tool_name":"Write","tool_input":{{"file_path":"/x","content":"{big}"}}}}"#
    );
    let r = parse("claude", &p).unwrap();
    assert!(r.input.0.is_empty() && r.input_over);
    assert_eq!(r.state, "waiting");
}

#[test]
fn context_signals() {
    let r = parse(
        "claude",
        r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"},"session_id":"s-1","transcript_path":"/tmp/t.jsonl"}"#,
    )
    .unwrap();
    assert_eq!(
        (r.transcript.as_str(), r.session_id.as_str()),
        ("/tmp/t.jsonl", "s-1")
    );
    let r = parse("claude", r#"{"hook_event_name":"Stop"}"#).unwrap();
    assert!(r.transcript.is_empty() && r.session_id.is_empty());
    let r = parse(
        "claude",
        r#"{"hook_event_name":"PreCompact","transcript_path":"/t"}"#,
    )
    .unwrap();
    assert_eq!(r.state, "working");
    let r = parse("codex", r#"{"type":"agent-turn-complete"}"#).unwrap();
    assert!(r.transcript.is_empty() && r.session_id.is_empty() && r.detail.is_empty());
}

#[test]
fn alarm_carries_detail() {
    let r = parse("claude", r#"{"hook_event_name":"Notification","notification_type":"permission_prompt","message":"Claude needs your permission to use Bash"}"#).unwrap();
    assert_eq!(
        (r.state.as_str(), r.detail.as_str()),
        ("waiting", "Claude needs your permission to use Bash")
    );
    let r = parse(
        "claude",
        r#"{"hook_event_name":"Stop","last_assistant_message":"고쳤습니다.\n\n- 시험  통과\n"}"#,
    )
    .unwrap();
    assert_eq!(
        (r.state.as_str(), r.detail.as_str()),
        ("done", "고쳤습니다. - 시험 통과")
    );
    let r = parse("claude", r#"{"hook_event_name":"StopFailure","error":"rate_limit","last_assistant_message":"API Error"}"#).unwrap();
    assert_eq!(r.detail, "rate_limit");
    let r = parse(
        "codex",
        r#"{"type":"agent-turn-complete","last-assistant-message":"빌드를 고쳤다"}"#,
    )
    .unwrap();
    assert_eq!(
        (r.state.as_str(), r.detail.as_str()),
        ("done", "빌드를 고쳤다")
    );
    let r = parse("omp", r#"{"event":"agent_end","detail":"작업 완료"}"#).unwrap();
    assert_eq!((r.state.as_str(), r.detail.as_str()), ("done", "작업 완료"));
}

#[test]
fn omp_hook_table() {
    let cases = [
        (r#"{"event":"session_start"}"#, "idle", ""),
        (r#"{"event":"agent_start"}"#, "working", ""),
        (r#"{"event":"turn_start"}"#, "working", ""),
        (r#"{"event":"turn_end"}"#, "working", ""),
        (
            r#"{"event":"tool_call","tool":"bash","detail":"ls -al"}"#,
            "working",
            "bash",
        ),
        (
            r#"{"event":"tool_result","tool":"read"}"#,
            "working",
            "read",
        ),
        (r#"{"event":"compaction"}"#, "working", ""),
        (r#"{"event":"agent_end"}"#, "done", ""),
        (r#"{"event":"session_shutdown"}"#, "ended", ""),
    ];
    for (p, state, tool) in cases {
        let r = parse("omp", p).unwrap();
        assert_eq!((r.state.as_str(), r.tool.as_str()), (state, tool), "{p}");
    }
    for p in [
        r#"{"event":"ttsr_triggered"}"#,
        r#"{"event":""}"#,
        "{",
        "",
        r#"{"hook_event_name":"Stop"}"#,
    ] {
        assert!(parse("omp", p).is_none(), "{p}");
    }
    let r = parse("omp", r#"{"event":"turn_start"}"#).unwrap();
    assert!(r.session_id.is_empty() && r.transcript.is_empty());
    let r = parse(
        "omp",
        r#"{"event":"turn_start","sessionId":"s-1","transcript":"/tmp/s.jsonl"}"#,
    )
    .unwrap();
    assert_eq!(
        (r.session_id.as_str(), r.transcript.as_str()),
        ("s-1", "/tmp/s.jsonl")
    );
}

/// V-AEV-7: 선언과 실제 산출이 일치한다.
#[test]
fn signals_match_hook_parse() {
    let native: &[(&str, &[&str])] = &[
        (
            "claude",
            &[
                r#"{"hook_event_name":"SessionStart"}"#,
                r#"{"hook_event_name":"UserPromptSubmit"}"#,
                r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
                r#"{"hook_event_name":"PostToolUse","tool_name":"Bash"}"#,
                r#"{"hook_event_name":"PostToolUseFailure","tool_name":"Bash"}"#,
                r#"{"hook_event_name":"PermissionRequest","tool_name":"Bash"}"#,
                r#"{"hook_event_name":"SubagentStart","agent_id":"a1","agent_type":"Explore"}"#,
                r#"{"hook_event_name":"SubagentStop","agent_id":"a1","agent_type":"Explore"}"#,
                r#"{"hook_event_name":"PreCompact"}"#,
                r#"{"hook_event_name":"PostCompact","trigger":"manual"}"#,
                r#"{"hook_event_name":"Notification","notification_type":"permission_prompt"}"#,
                r#"{"hook_event_name":"Stop"}"#,
                r#"{"hook_event_name":"StopFailure","error":"rate_limit"}"#,
                r#"{"hook_event_name":"SessionEnd"}"#,
            ],
        ),
        (
            "omp",
            &[
                r#"{"event":"session_start"}"#,
                r#"{"event":"agent_start"}"#,
                r#"{"event":"turn_start"}"#,
                r#"{"event":"turn_end"}"#,
                r#"{"event":"tool_call","tool":"bash","detail":"ls"}"#,
                r#"{"event":"tool_result","tool":"bash"}"#,
                r#"{"event":"compaction"}"#,
                r#"{"event":"agent_end"}"#,
                r#"{"event":"waiting"}"#,
                r#"{"event":"interrupted"}"#,
                r#"{"event":"session_shutdown"}"#,
            ],
        ),
        (
            "pi",
            &[
                r#"{"event":"session_start"}"#,
                r#"{"event":"agent_start"}"#,
                r#"{"event":"turn_start"}"#,
                r#"{"event":"turn_end"}"#,
                r#"{"event":"tool_call","tool":"bash","detail":"ls"}"#,
                r#"{"event":"tool_result","tool":"bash"}"#,
                r#"{"event":"compaction"}"#,
                r#"{"event":"agent_end"}"#,
                r#"{"event":"waiting"}"#,
                r#"{"event":"interrupted"}"#,
                r#"{"event":"session_shutdown"}"#,
            ],
        ),
        (
            "codex",
            &[
                r#"{"type":"agent-turn-complete"}"#,
                r#"{"hook_event_name":"SessionStart"}"#,
                r#"{"hook_event_name":"UserPromptSubmit"}"#,
                r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
                r#"{"hook_event_name":"PermissionRequest","tool_name":"Bash"}"#,
                r#"{"hook_event_name":"Interrupt"}"#,
                r#"{"hook_event_name":"SessionEnd"}"#,
            ],
        ),
    ];
    assert_eq!(native.len(), ids().len());
    for (id, events) in native {
        let mut got = Signals::default();
        for ev in *events {
            let r = parse(id, ev).unwrap_or_else(|| panic!("{id}: {ev}"));
            match r.state.as_str() {
                "" => {}
                "idle" => got.idle = true,
                "working" => got.working = true,
                "waiting" => got.waiting = true,
                "done" => got.done = true,
                "ended" => got.ended = true,
                s => panic!("{id}: 어휘 밖의 상태 {s}"),
            }
            got.tool_detail |= !r.tool.is_empty() || !r.detail.is_empty();
        }
        got.session = get(id).unwrap().signals.session;
        assert_eq!(got, get(id).unwrap().signals, "{id}");
    }
}

// ── 설치물 ──

fn hook_commands(blob: &[u8]) -> Vec<(String, Vec<String>)> {
    let v: Value = json::unmarshal(blob).unwrap();
    let mut out = Vec::new();
    for (ev, groups) in v["hooks"].as_object().unwrap() {
        let mut cmds = Vec::new();
        for g in groups.as_array().unwrap() {
            for h in g["hooks"].as_array().unwrap() {
                cmds.push(h["command"].as_str().unwrap().to_owned());
            }
        }
        out.push((ev.clone(), cmds));
    }
    out
}

fn install_claude(root: &Path, otterctl: &str) -> InstallSpec {
    let spec = InstallSpec {
        dir: root.join("hooks"),
        plugin_dir: root.join("plugin"),
        otterctl: otterctl.to_owned(),
        handoff: String::new(),
    };
    fs::create_dir_all(&spec.dir).unwrap();
    (get("claude").unwrap().install_assets.unwrap())(&spec).unwrap();
    spec
}

#[test]
fn claude_settings_hooks_statusline_and_ctx() {
    let root = tempfile::tempdir().unwrap();
    let spec = install_claude(root.path(), "/opt/otter/bin/otterctl");
    let blob = fs::read(spec.dir.join("claude.json")).unwrap();
    let v: Value = json::unmarshal(&blob).unwrap();
    assert_eq!(v["statusLine"]["type"], "command");
    assert_eq!(
        v["statusLine"]["command"],
        r#""/opt/otter/bin/otterctl" statusline"#
    );
    assert!(v.get("subagentStatusLine").is_none());
    let hooks = hook_commands(&blob);
    assert_eq!(hooks.len(), 14);
    assert!(hooks.iter().all(|(ev, _)| ev != "Interrupt"));
    let ctx = r#""/opt/otter/bin/otterctl" ctx-hook claude"#;
    let whole = String::from_utf8_lossy(&blob);
    assert!(!whole.contains("chat-wait") && !whole.contains("asyncRewake"));
    for (ev, cmds) in &hooks {
        assert_eq!(cmds[0], r#""/opt/otter/bin/otterctl" activity claude"#);
        if ev == "PostToolUse" || ev == "UserPromptSubmit" {
            assert_eq!(cmds, &[cmds[0].clone(), ctx.to_owned()]);
        } else {
            assert_eq!(cmds.len(), 1, "{ev}");
        }
    }
    assert!(!String::from_utf8_lossy(&blob).contains("notify"));
    let plugin = fs::read(spec.plugin_dir.join("hooks").join("hooks.json")).unwrap();
    assert_eq!(
        hook_commands(&plugin),
        [
            (
                "Interrupt".to_owned(),
                vec![r#""/opt/otter/bin/otterctl" activity claude"#.to_owned()]
            ),
            (
                "SessionStart".to_owned(),
                vec![r#""/opt/otter/bin/otterctl" agent-context claude"#.to_owned()]
            )
        ]
    );
}

#[test]
fn hook_command_quotes_executable_only() {
    let s = InstallSpec {
        otterctl: r"C:\Program Files\otter\otterctl.exe".into(),
        ..InstallSpec::default()
    };
    assert_eq!(
        s.hook_command(&["notify", "done"]),
        r#""C:\Program Files\otter\otterctl.exe" notify done"#
    );
    let s = InstallSpec {
        otterctl: "/home/u/.otterminal/bin/otterctl".into(),
        ..InstallSpec::default()
    };
    assert_eq!(s.hook_command(&[]), r#""/home/u/.otterminal/bin/otterctl""#);
}

/// FR-OPT-5-5: 되풀이해 써도 같은 파일은 교체되지 않는다.
#[test]
fn install_assets_keeps_unchanged_files() {
    let root = tempfile::tempdir().unwrap();
    let install = || {
        let spec = install_claude(root.path(), "/x/otterctl");
        (get("omp").unwrap().install_assets.unwrap())(&spec).unwrap();
    };
    install();
    let stamp = SystemTime::UNIX_EPOCH + Duration::from_secs(946_684_800);
    let mut files = Vec::new();
    for dir in ["hooks", "plugin/hooks"] {
        for e in fs::read_dir(root.path().join(dir)).unwrap() {
            let p = e.unwrap().path();
            if p.is_file() {
                fs::File::options()
                    .write(true)
                    .open(&p)
                    .unwrap()
                    .set_modified(stamp)
                    .unwrap();
                files.push(p);
            }
        }
    }
    assert_eq!(files.len(), 4);
    install();
    for p in files {
        assert_eq!(
            fs::metadata(&p).unwrap().modified().unwrap(),
            stamp,
            "{}",
            p.display()
        );
    }
}

#[test]
fn extension_files() {
    let root = tempfile::tempdir().unwrap();
    let spec = install_claude(root.path(), r#"/x y/"q"\otterctl"#);
    fs::write(spec.dir.join("omp-activity.mjs"), "old").unwrap();
    for id in ["omp", "pi"] {
        (get(id).unwrap().install_assets.unwrap())(&spec).unwrap();
        let s = fs::read_to_string(spec.dir.join(ext_file(id))).unwrap();
        assert!(
            s.contains(r#"const OTTERCTL = "/x y/\"q\"\\otterctl";"#),
            "{s}"
        );
        assert!(s.contains(&format!("const AGENT = \"{id}\";")), "{s}");
        assert!(
            !s.contains("__OTTERCTL__") && !s.contains("__AGENT__"),
            "{s}"
        );
    }
    assert!(!spec.dir.join("omp-activity.mjs").exists());
}

const HANDOFF: &str = "---\ndescription: 넘긴다\nargument-hint: \"[x]\"\n---\n\n# migration\n\n인자: `$ARGUMENTS`. 기본은 `claude` 다.\n";

#[test]
fn handoff_procedure_is_written_for_each_agent() {
    let root = tempfile::tempdir().unwrap();
    let mut spec = install_claude(root.path(), "/x/otterctl");
    spec.handoff = HANDOFF.to_owned();
    for id in ["codex", "omp", "pi"] {
        let a = get(id).unwrap();
        (a.install_assets.unwrap())(&spec).unwrap();
        let doc = fs::read_to_string(a.handoff_doc(&spec.dir)).unwrap();
        assert!(doc.contains(&format!("기본은 `{id}` 다.")), "{doc}");
        assert!(!doc.contains("argument-hint"), "{doc}");
    }
    let skill = fs::read_to_string(get("codex").unwrap().handoff_doc(&spec.dir)).unwrap();
    assert!(
        skill.starts_with("---\nname: otterminal:migration\ndescription: 넘긴다\n---\n"),
        "{skill}"
    );
    assert!(!skill.contains("$ARGUMENTS"), "{skill}");
    let pi = get("pi").unwrap().handoff_doc(&spec.dir);
    assert!(fs::read_to_string(&pi).unwrap().contains("$ARGUMENTS"));
    let ext = fs::read_to_string(spec.dir.join(ext_file("pi"))).unwrap();
    assert!(!ext.contains("__HANDOFF__"));
    assert_eq!(
        fs::read_to_string(spec.dir.join("omp-config.yml")).unwrap(),
        "todo:\n  enabled: false\n"
    );
}

#[test]
fn injected_text_speaks_to_its_agent() {
    let dir = Path::new("/h/agent-hooks");
    let text = "절차는 `/otterminal:migration` 이다. AskUserQuestion 대신 채팅에서 묻는다.";
    let say = |id: &str, has_skill| get(id).unwrap().localize(text, dir, has_skill);
    assert_eq!(say("claude", true), text);
    assert!(say("codex", true).contains("`$otterminal:migration`"));
    let doc = |id: &str| get(id).unwrap().handoff_doc(dir).display().to_string();
    assert!(say("codex", false).contains(&format!("`{}`", doc("codex"))));
    assert!(!say("codex", false).contains("otterminal:migration"));
    for id in ["omp", "pi"] {
        assert!(say(id, false).contains("/otterminal:migration"));
        assert!(say(id, false).contains(&doc(id)));
    }
    for id in ["codex", "omp", "pi"] {
        assert!(!say(id, true).contains("AskUserQuestion"), "{id}");
    }
}

#[test]
fn extension_reports_waiting_and_interrupt() {
    for id in ["omp", "pi"] {
        let r = parse(id, r#"{"event":"waiting","tool":"bash","detail":"ls"}"#).unwrap();
        assert_eq!(
            (r.state.as_str(), r.tool.as_str(), r.detail.as_str()),
            ("waiting", "bash", "ls")
        );
        let r = parse(id, r#"{"event":"interrupted","sessionId":"s"}"#).unwrap();
        assert_eq!((r.state.as_str(), r.session_id.as_str()), ("idle", "s"));
        assert_eq!(r.interrupt.unwrap().source, "other");
    }
}

#[test]
fn extension_events_carry_the_bridge_fields() {
    let hooks = [
        ("session_start", "idle", "SessionStart"),
        ("agent_start", "working", "UserPromptSubmit"),
        ("tool_call", "working", "PreToolUse"),
        ("tool_result", "working", "PostToolUse"),
        ("turn_start", "working", "PostToolUse"),
        ("agent_end", "done", "Stop"),
        ("agent_failed", "done", "StopFailure"),
        ("interrupted", "idle", "Interrupt"),
        ("session_shutdown", "ended", "SessionEnd"),
        ("question", "waiting", "PreToolUse"),
        ("waiting", "waiting", "Notification"),
    ];
    for id in ["omp", "pi"] {
        for (event, state, hook) in hooks {
            let r = parse(id, &json!({ "event": event }).to_string()).unwrap();
            assert_eq!(
                (r.state.as_str(), r.hook.as_str()),
                (state, hook),
                "{event}"
            );
        }
    }
    let asked = json!({"event":"waiting","tool":"bash","detail":"ls","input":{"command":"ls"}});
    let r = parse("omp", &asked.to_string()).unwrap();
    assert_eq!(r.hook, "PermissionRequest");
    assert_eq!(r.input.0, br#"{"command":"ls"}"#);
    let over = json!({"event":"waiting","tool":"bash","inputOver":true});
    let r = parse("omp", &over.to_string()).unwrap();
    assert!(r.input_over && r.input.0.is_empty());
    let big = json!({"event":"waiting","tool":"bash","input":{"command":"가".repeat(BRIDGE_INPUT_MAX / 3)}});
    let r = parse("omp", &big.to_string()).unwrap();
    assert!(r.input_over && r.input.0.is_empty());
}

#[test]
fn codex_question_waits_for_the_user() {
    let ask = |extra: &str| {
        let payload = format!(
            r#"{{"hook_event_name":"PreToolUse","tool_name":"request_user_input"{extra},"tool_input":{{"questions":[]}}}}"#
        );
        parse("codex", &payload).unwrap()
    };
    let r = ask("");
    assert_eq!(
        (r.state.as_str(), r.hook.as_str()),
        ("waiting", "PreToolUse")
    );
    assert_eq!(r.input.0, br#"{"questions":[]}"#);
    let r = ask(r#","agent_id":"x","agent_type":"default""#);
    assert_eq!(r.state, "");
}

#[test]
fn codex_approval_of_a_patch_names_the_files_only() {
    let input = json!({ "command": "*** Begin Patch\n*** Update File: a.rs\n+x\n*** End Patch" });
    let request = |tool: &str, input: &Value| {
        let payload =
            json!({"hook_event_name":"PermissionRequest","tool_name":tool,"tool_input":input});
        parse("codex", &payload.to_string()).unwrap()
    };
    let r = request("apply_patch", &input);
    assert_eq!((r.state.as_str(), r.detail.as_str()), ("waiting", "a.rs"));
    assert!(r.input.0.is_empty() && !r.input_over);
    let r = request("Bash", &json!({"command":"rm x"}));
    assert_eq!(r.input.0, br#"{"command":"rm x"}"#);
}

#[test]
fn reply_lines_are_the_agents_own_words() {
    let read = |id: &str, line: Value| (get(id).unwrap().reply_line)(line.to_string().as_bytes());
    let said = |text: &str| Some(text.to_owned());
    let codex = |role: &str, kind: &str, text: &str| json!({"type":"response_item","payload":{"type":"message","role":role,"content":[{"type":kind,"text":text}]}});
    assert_eq!(
        read("codex", codex("assistant", "output_text", " a\n\n**b** ")),
        said("a\n\n**b**")
    );
    assert_eq!(
        read(
            "codex",
            codex(
                "assistant",
                "output_text",
                "끝<oai-mem-citation>x\ny</oai-mem-citation>."
            )
        ),
        said("끝.")
    );
    assert_eq!(
        read(
            "codex",
            codex("assistant", "output_text", "끝 <oai-mem-citation>x")
        ),
        said("끝")
    );
    for line in [
        codex("user", "input_text", "SECRET"),
        codex("developer", "input_text", "SECRET"),
        codex("assistant", "output_text", " "),
        json!({"type":"response_item","payload":{"type":"reasoning","role":"assistant","content":[{"type":"output_text","text":"SECRET"}]}}),
        json!({"type":"response_item","payload":{"type":"function_call_output","output":"SECRET"}}),
        json!({"type":"event_msg","payload":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"SECRET"}]}}),
    ] {
        assert_eq!(read("codex", line.clone()), None, "{line}");
    }
    for id in ["omp", "pi"] {
        let message = |role: &str, content: Value| json!({"type":"message","message":{"role":role,"content":content}});
        let text = json!([{"type":"thinking","thinking":"SECRET"},{"type":"text","text":"앞 "},{"type":"text","text":"뒤\n"},{"type":"toolCall","name":"bash"}]);
        assert_eq!(read(id, message("assistant", text.clone())), said("앞 뒤"));
        for line in [
            message("assistant", json!([])),
            message("assistant", json!([{"type":"toolCall","name":"bash"}])),
            message("toolResult", text.clone()),
            message("user", json!("SECRET")),
            json!({"type":"custom","message":{"role":"assistant","content":text}}),
        ] {
            assert_eq!(read(id, line.clone()), None, "{id} {line}");
        }
    }
    assert_eq!((get("codex").unwrap().reply_line)(b"{"), None);
}

#[test]
fn codex_ends_without_a_hook_are_read_from_the_record() {
    let end = |turn: &str, error: Value| {
        json!({"type":"event_msg","payload":{"type":"task_complete","turn_id":turn,"error":error}})
            .to_string()
    };
    let abort = |turn: &str, reason: &str| {
        json!({"type":"event_msg","payload":{"type":"turn_aborted","turn_id":turn,"reason":reason}})
            .to_string()
    };
    let failed = |why: &str| Some(TurnEnd::Failed(why.to_owned()));
    let end_of = get("codex").unwrap().unreported_end.unwrap();
    let lines = [
        end("t1", json!({"message":"앞 턴"})),
        end(
            "t2",
            json!({"message":"한도를 넘었다","codex_error_info":"other"}),
        ),
        end("t3", Value::Null),
        end("t4", json!({"message":""})),
        abort("t6", "interrupted"),
        abort("t7", "replaced"),
        "{\"type\":\"event_msg\",\"payload\":{\"type\":\"task_comp".to_owned(),
    ];
    let record = Rollout::of(&lines);
    let path = record.path();
    assert_eq!(end_of(&path, "t2"), failed("한도를 넘었다"));
    assert_eq!(end_of(&path, "t1"), failed("앞 턴"));
    assert_eq!(end_of(&path, "t4"), failed(""));
    assert_eq!(end_of(&path, "t6"), Some(TurnEnd::Interrupted));
    assert_eq!(end_of(&path, "t7"), None);
    assert_eq!(end_of(&path, "t3"), None);
    assert_eq!(end_of(&path, "t5"), None);
    assert_eq!(end_of(Path::new("/no/such/rollout"), "t1"), None);
    for id in ["claude", "omp", "pi"] {
        assert!(get(id).unwrap().unreported_end.is_none(), "{id}");
    }
}

#[test]
fn codex_patch_shows_the_files() {
    let hook = |extra: &str, patch: &str| {
        let input = serde_json::json!({ "command": patch });
        parse(
            "codex",
            &format!(
                r#"{{"hook_event_name":"PreToolUse","tool_name":"apply_patch","turn_id":"t1"{extra},"tool_input":{input}}}"#
            ),
        )
        .unwrap()
    };
    let one =
        "*** Begin Patch\n*** Update File: src/a b.rs\n@@\n-x\n+*** Add File: no\n*** End Patch";
    let r = hook("", one);
    assert_eq!(
        (r.detail.as_str(), r.prompt_id.as_str()),
        ("src/a b.rs", "t1")
    );
    let many = "*** Begin Patch\n*** Add File: a\n+1\n*** Delete File: b\n*** End Patch";
    assert_eq!(hook("", many).detail, "a, b");
    assert_eq!(hook("", "garbage").detail, "");
    let r = hook(r#","agent_id":"x","agent_type":"default""#, one);
    assert_eq!((r.state.as_str(), r.prompt_id.as_str()), ("", ""));
    assert_eq!(r.sub.unwrap().detail, "src/a b.rs");
}

#[test]
fn extension_subagents_do_not_touch_the_main_state() {
    for (status, want) in [
        ("started", "working"),
        ("completed", "done"),
        ("failed", "done"),
        ("aborted", "done"),
    ] {
        let r = parse(
            "omp",
            &format!(
                r#"{{"event":"subagent","agentId":"a1","agentType":"task","status":"{status}","detail":"d"}}"#
            ),
        )
        .unwrap();
        assert_eq!(r.state, "");
        let s = r.sub.unwrap();
        assert_eq!(
            (
                s.agent_id.as_str(),
                s.agent_type.as_str(),
                s.state.as_str(),
                s.detail.as_str()
            ),
            ("a1", "task", want, "d")
        );
    }
    assert!(parse("omp", r#"{"event":"subagent","status":"started"}"#).is_none());
}

#[test]
fn codex_hooks_read_like_claude() {
    let r = parse(
        "codex",
        r#"{"session_id":"s","transcript_path":"/t","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"}}"#,
    )
    .unwrap();
    assert_eq!(
        (r.state.as_str(), r.tool.as_str(), r.detail.as_str()),
        ("working", "Bash", "ls")
    );
    assert_eq!((r.session_id.as_str(), r.transcript.as_str()), ("s", "/t"));
    let r = parse(
        "codex",
        r#"{"hook_event_name":"Stop","last_assistant_message":"ok  then"}"#,
    )
    .unwrap();
    assert_eq!((r.state.as_str(), r.detail.as_str()), ("done", "ok then"));
    assert!(parse("codex", r#"{"hook_event_name":"Nope"}"#).is_none());
}

#[test]
fn claude_interrupt_hook_is_idle_with_record() {
    let r = parse(
        "claude",
        r#"{"session_id":"s","prompt_id":"p1","hook_event_name":"Interrupt","source":"user","reason":"permission_denied","via":"terminal"}"#,
    )
    .unwrap();
    assert_eq!((r.state.as_str(), r.detail.as_str()), ("idle", ""));
    assert_eq!(r.prompt_id, "p1");
    let i = r.interrupt.unwrap();
    assert_eq!(
        (i.source.as_str(), i.reason.as_str()),
        ("user", "permission_denied")
    );

    let r = parse("claude", r#"{"hook_event_name":"Interrupt"}"#).unwrap();
    assert_eq!(r.interrupt.unwrap().source, "other");
}

#[test]
fn claude_prompt_id_only_on_main_hooks() {
    let r = parse(
        "claude",
        r#"{"prompt_id":"p1","hook_event_name":"PostToolUse","tool_name":"Bash"}"#,
    )
    .unwrap();
    assert_eq!(r.prompt_id, "p1");
    assert!(r.interrupt.is_none());
    let r = parse(
        "claude",
        r#"{"prompt_id":"p1","agent_id":"a1","agent_type":"Explore","hook_event_name":"PermissionRequest","tool_name":"Bash"}"#,
    )
    .unwrap();
    assert_eq!((r.state.as_str(), r.prompt_id.as_str()), ("waiting", ""));
}

fn usage(id: &str, payload: Value) -> Option<Usage> {
    (get(id).unwrap().usage.unwrap())(payload.to_string().as_bytes())
}

fn context(u: &Usage) -> Option<(f64, f64, f64)> {
    let c = u.context_window.as_ref()?;
    Some((
        c.current_usage.as_ref()?.input_tokens?,
        c.window_tokens?,
        c.used_pct?,
    ))
}

fn count_line(tokens: u64, limits: Value) -> String {
    json!({"timestamp": "2026-12-28T04:25:10.956Z", "type": "event_msg", "payload": {
        "type": "token_count",
        "info": {
            "total_token_usage": {"total_tokens": 999_999},
            "last_token_usage": {"input_tokens": tokens - 20, "output_tokens": 20, "total_tokens": tokens},
            "model_context_window": 200_000
        },
        "rate_limits": limits
    }})
    .to_string()
}

fn limits(id: &str, primary: Value, secondary: Value) -> Value {
    json!({"limit_id": id, "primary": primary, "secondary": secondary, "plan_type": "pro"})
}

fn span(used: f64, minutes: Value) -> Value {
    json!({"used_percent": used, "window_minutes": minutes, "resets_at": 1_798_500_000})
}

struct Rollout {
    dir: tempfile::TempDir,
}

impl Rollout {
    fn of(lines: &[String]) -> Self {
        let dir = tempfile::tempdir().unwrap();
        fs::write(dir.path().join("rollout.jsonl"), lines.join("\n")).unwrap();
        Self { dir }
    }

    fn path(&self) -> std::path::PathBuf {
        self.dir.path().join("rollout.jsonl")
    }

    fn usage(&self, event: &str) -> Option<Usage> {
        usage(
            "codex",
            json!({"hook_event_name": event, "session_id": "s",
                "transcript_path": self.dir.path().join("rollout.jsonl")}),
        )
    }
}

fn windows(u: &Usage) -> Vec<(String, f64)> {
    u.rate_limits
        .iter()
        .flatten()
        .map(|(name, w)| (name.clone(), w.used_pct.unwrap()))
        .collect()
}

#[test]
fn only_the_status_line_reporter_has_no_usage_of_its_own() {
    for id in ids() {
        let ad = get(id).unwrap();
        assert_eq!(ad.usage.is_none(), ad.status_line_reporter, "{id}");
    }
}

#[test]
fn extension_usage_is_tokens_over_window() {
    for id in ["omp", "pi"] {
        let u = usage(
            id,
            json!({"event": "tool_result", "usage": {"tokens": 50_000, "contextWindow": 200_000, "percent": 25}}),
        )
        .unwrap();
        assert_eq!(context(&u), Some((50_000.0, 200_000.0, 25.0)), "{id}");
        assert!(u.rate_limits.is_none(), "{id}");
    }
}

#[test]
fn extension_usage_that_is_unknown_clears_the_old_one() {
    for blank in [
        json!({}),
        json!({"tokens": null, "contextWindow": 200_000, "percent": null}),
        json!({"tokens": 10, "contextWindow": 0}),
    ] {
        let got = usage("omp", json!({"event": "session_start", "usage": blank}));
        assert_eq!(got, Some(Usage::default()), "{blank}");
    }
    assert_eq!(usage("omp", json!({"event": "agent_start"})), None);
    let broken = (get("pi").unwrap().usage.unwrap())(b"{");
    assert_eq!(broken, None);
}

#[test]
fn codex_usage_reads_the_last_count() {
    let r = Rollout::of(&[
        count_line(10_000, Value::Null),
        count_line(
            50_000,
            limits("codex", span(12.5, json!(300)), span(40.0, json!(10_080))),
        ),
        json!({"type": "response_item", "payload": {"type": "message", "text": "\"token_count\""}})
            .to_string(),
        r#"{"type":"event_msg","payload":{"type":"token_count","info":{"#.to_owned(),
    ]);
    let u = r.usage("PostToolUse").unwrap();
    assert_eq!(context(&u), Some((50_000.0, 200_000.0, 25.0)));
    assert_eq!(
        windows(&u),
        [
            ("five_hour".to_owned(), 12.5),
            ("seven_day".to_owned(), 40.0)
        ]
    );
    assert_eq!(
        u.rate_limits.unwrap()["five_hour"].resets_at,
        Some(1_798_500_000.0)
    );
}

#[test]
fn codex_limits_are_the_accounts_not_one_models() {
    let r = Rollout::of(&[
        count_line(40_000, limits("codex", span(30.0, json!(299)), Value::Null)),
        count_line(
            60_000,
            limits("codex_bengalfox", span(99.0, json!(300)), Value::Null),
        ),
    ]);
    let u = r.usage("Stop").unwrap();
    assert_eq!(context(&u).unwrap().0, 60_000.0);
    assert!(u.rate_limits.is_none());
}

#[test]
fn codex_windows_are_named_by_their_length() {
    for (primary, secondary, want) in [
        (json!(43_200), json!(1_440), ["1d", "30d"]),
        (json!(60), json!(120), ["1h", "2h"]),
        (Value::Null, Value::Null, ["five_hour", "seven_day"]),
    ] {
        let r = Rollout::of(&[count_line(
            100,
            limits("codex", span(1.0, primary), span(2.0, secondary)),
        )]);
        let names: Vec<String> = windows(&r.usage("Stop").unwrap())
            .into_iter()
            .map(|(name, _)| name)
            .collect();
        assert_eq!(names, want);
    }
}

#[test]
fn codex_without_limits_reports_only_the_context() {
    for blank in [
        Value::Null,
        limits("codex", Value::Null, Value::Null),
        json!({"limit_id": "codex", "primary": {"used_percent": null}}),
    ] {
        let u = Rollout::of(&[count_line(100, blank)])
            .usage("Stop")
            .unwrap();
        assert!(u.context_window.is_some() && u.rate_limits.is_none());
    }
}

#[test]
fn codex_limits_of_an_earlier_turn_are_not_reported_as_new() {
    let r = Rollout::of(&[count_line(
        100,
        limits("codex", span(5.0, json!(300)), Value::Null),
    )]);
    for event in ["SessionStart", "UserPromptSubmit"] {
        let u = r.usage(event).unwrap();
        assert!(
            u.context_window.is_some() && u.rate_limits.is_none(),
            "{event}"
        );
    }
}

#[test]
fn a_new_codex_session_clears_the_old_usage() {
    let r = Rollout::of(&[json!({"type": "session_meta", "payload": {}}).to_string()]);
    assert_eq!(r.usage("SessionStart"), Some(Usage::default()));
    assert_eq!(r.usage("PostToolUse"), None);
    let missing = json!({"hook_event_name": "Stop", "transcript_path": "/no/such/rollout"});
    assert_eq!(usage("codex", missing), None);
    let null = json!({"hook_event_name": "Stop", "transcript_path": null});
    assert_eq!(usage("codex", null), None);
}

#[test]
fn codex_reads_only_the_end_of_the_record() {
    let filler = json!({"type": "response_item", "payload": {"text": "가".repeat(200_000)}});
    let far = Rollout::of(&[count_line(100, Value::Null), filler.to_string()]);
    assert_eq!(far.usage("PostToolUse"), None);
    let near = Rollout::of(&[filler.to_string(), count_line(20_000, Value::Null)]);
    assert_eq!(
        context(&near.usage("PostToolUse").unwrap()).unwrap().2,
        10.0
    );
}

#[test]
fn a_full_window_is_not_over_a_hundred() {
    let r = Rollout::of(&[count_line(260_000, Value::Null)]);
    assert_eq!(context(&r.usage("Stop").unwrap()).unwrap().2, 100.0);
}

#[cfg(unix)]
#[test]
fn installed_in_does_not_count_our_shims() {
    use std::os::unix::fs::PermissionsExt;
    let ad = get("claude").unwrap();
    let home = tempfile::tempdir().unwrap();
    let shims = home.path().join("bin").join("agent-shims");
    let own = shims.join("by-command").join("claude");
    let real = home.path().join("real");
    for dir in [&shims, &own, &real] {
        fs::create_dir_all(dir).unwrap();
        let exe = dir.join(ad.detect_cmd);
        fs::write(&exe, "#!/bin/sh\n").unwrap();
        fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
    }
    let path =
        |dirs: &[&std::path::Path]| std::env::join_paths(dirs).unwrap().into_string().unwrap();
    assert!(!ad.installed_in(""));
    assert!(!ad.installed_in(&path(&[&shims])));
    assert!(!ad.installed_in(&path(&[&own])));
    assert!(ad.installed_in(&path(&[&shims, &real])));
    assert!(!get("codex").unwrap().installed_in(&path(&[&real])));
}
