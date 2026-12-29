use std::collections::BTreeMap;
use std::io;
use std::path::Path;

use otter_gocompat::json::{self, RawMessage};
use otter_shared_activity as activity;
use otter_shared_otterenv::{ENV_HOME, ENV_TOOL_ID};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256};

use crate::codex_home::{
    self, HOME_ENV, SQLITE_ENV, account_env, default_env, has_skill, leave_account, origin,
    overlay_env,
};
use crate::handoff::NO_SKILL_FLAG;
use crate::launch::{LaunchCtx, LaunchPlan, LoginSource, Version};
use crate::{
    Accounts, Adapter, Handoff, PolicyInjection, Report, Signals, bridge_input, claude,
    codex_record, codex_usage,
};

const ID: &str = "codex";
const HOOKS_SINCE: Version = (0, 149, 0);
const NO_DAEMON_SINCE: Version = (0, 160, 0);
const HOOK_TIMEOUT_SEC: u32 = 600;
const LAST_HOOK_TIMEOUT_SEC: u32 = 3;
const MCP_KEY: &str = "mcp_servers.otterminal";
const NO_PLAN_TOOL: &str = "tools.update_plan.enabled=false";
const ASK_EVENT: &str = "PreToolUse";
const ACTIVITY: &str = "activity";
const CONTEXT_EVENT: &str = "SessionStart";
const NOTE_EVENTS: &[&str] = &["PostToolUse", "UserPromptSubmit"];
const NPM_WRAPPER: &str = "cmd";
const NPM_SCRIPT: &str = "node_modules/@openai/codex/bin/codex.js";
const PATCH_TOOL: &str = "apply_patch";
const ASK_TOOL: &str = "request_user_input";
const PATCH_MARKS: &[&str] = &["*** Add File: ", "*** Update File: ", "*** Delete File: "];

#[cfg(windows)]
const FLAGS_SOURCE: &str = r"C:\<session-flags>\config.toml";
#[cfg(not(windows))]
const FLAGS_SOURCE: &str = "/<session-flags>/config.toml";

const HOOKS: &[(&str, &str, u32)] = &[
    ("SessionStart", "session_start", HOOK_TIMEOUT_SEC),
    ("SessionEnd", "session_end", LAST_HOOK_TIMEOUT_SEC),
    ("UserPromptSubmit", "user_prompt_submit", HOOK_TIMEOUT_SEC),
    ("PreToolUse", "pre_tool_use", HOOK_TIMEOUT_SEC),
    ("PostToolUse", "post_tool_use", HOOK_TIMEOUT_SEC),
    ("PermissionRequest", "permission_request", HOOK_TIMEOUT_SEC),
    ("PreCompact", "pre_compact", HOOK_TIMEOUT_SEC),
    ("PostCompact", "post_compact", HOOK_TIMEOUT_SEC),
    ("SubagentStart", "subagent_start", HOOK_TIMEOUT_SEC),
    ("SubagentStop", "subagent_stop", HOOK_TIMEOUT_SEC),
    ("Stop", "stop", HOOK_TIMEOUT_SEC),
    ("Interrupt", "interrupt", LAST_HOOK_TIMEOUT_SEC),
];

pub(crate) static ADAPTER: Adapter = Adapter {
    id: ID,
    detect_cmd: ID,
    launch: &[ID],
    policy_injection: PolicyInjection {
        flags: &["-c"],
        session_scoped: true,
        shim: true,
    },
    hook_parse: parse_hook,
    signals: Signals {
        idle: true,
        working: true,
        waiting: true,
        done: true,
        ended: true,
        tool_detail: true,
        session: true,
    },
    activity_from_notify: true,
    status_line_reporter: false,
    usage: Some(codex_usage::usage),
    resume: Some(|id| vec!["resume".to_owned(), id.to_owned()]),
    session_pids: None,
    install_assets: Some(|s| ADAPTER.install_handoff(s)),
    launch_plan: Some(launch_plan),
    accounts: Some(Accounts {
        login_file: codex_home::LOGIN,
        source: LoginSource::Own(codex_home::OWN_LOGIN),
        asks: asks_account,
    }),
    prompt_link: true,
    queue: Some(queue_argv),
    handoff: Handoff::Skill,
    chat_by_tool: true,
    ask_tool: ASK_TOOL,
    reply_line: codex_record::reply_line,
    unreported_end: Some(codex_record::unreported_end),
};

#[derive(Deserialize, Default)]
#[serde(default)]
struct NotifyEvent {
    #[serde(rename = "type")]
    kind: String,
    #[serde(rename = "last-assistant-message")]
    last_message: String,
    hook_event_name: String,
    turn_id: String,
    tool_name: String,
    tool_input: RawMessage,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct PatchInput {
    command: String,
}

pub(crate) fn parse_hook(data: &[u8]) -> Option<Report> {
    let ev: NotifyEvent = json::unmarshal(data).ok()?;
    if !ev.hook_event_name.is_empty() {
        return claude::parse_hook(data).map(|r| with_codex_fields(r, ev));
    }
    (ev.kind == "agent-turn-complete").then(|| Report {
        state: activity::DONE.to_owned(),
        detail: ev.last_message,
        ..Report::default()
    })
}

fn with_codex_fields(mut r: Report, ev: NotifyEvent) -> Report {
    if ev.tool_name == PATCH_TOOL {
        let patch: PatchInput = json::unmarshal(&ev.tool_input.0).unwrap_or_default();
        let files = patched_files(&patch.command);
        match &mut r.sub {
            Some(sub) => sub.detail = files,
            None => r.detail = files,
        }
        (r.input, r.input_over) = (RawMessage::default(), false);
    }
    if r.sub.is_none() && ev.tool_name == ASK_TOOL && ev.hook_event_name == ASK_EVENT {
        r.state = activity::WAITING.to_owned();
        (r.input, r.input_over) = bridge_input(&ev.tool_input);
    }
    if r.sub.is_none() {
        r.prompt_id = ev.turn_id;
    }
    r
}

fn patched_files(patch: &str) -> String {
    patch
        .lines()
        .filter_map(|line| PATCH_MARKS.iter().find_map(|mark| line.strip_prefix(mark)))
        .map(str::trim)
        .collect::<Vec<_>>()
        .join(", ")
}

const CHAT_COMMANDS: &[&str] = &["resume", "fork"];
const LOGIN_COMMANDS: &[&str] = &["login", "logout"];
const INFO_FLAGS: &[&str] = &["-h", "--help", "-V", "--version"];
const PLAIN_COMMANDS: &[&str] = &[
    "agents",
    "exec",
    "e",
    "review",
    "login",
    "logout",
    "mcp",
    "mcp-server",
    "plugin",
    "app-server",
    "remote-control",
    "app",
    "apply",
    "a",
    "cloud",
    "completion",
    "update",
    "doctor",
    "sandbox",
    "debug",
    "queue",
    "archive",
    "delete",
    "unarchive",
    "migrate-rollouts",
    "migrate-nfs-db",
    "exec-server",
    "features",
    "help",
];
const VALUE_FLAGS: &[&str] = &[
    "-c",
    "--config",
    "--enable",
    "--disable",
    "--remote",
    "--remote-auth-token-env",
    "--env",
    "-i",
    "--image",
    "-m",
    "--model",
    "--local-provider",
    "-p",
    "--profile",
    "-s",
    "--sandbox",
    "-C",
    "--cd",
    "--add-dir",
    "-a",
    "--ask-for-approval",
];

fn first_word(args: &[String]) -> Option<&str> {
    let mut rest = args.iter().map(String::as_str);
    while let Some(arg) = rest.next() {
        if arg == "--" {
            return None;
        }
        if VALUE_FLAGS.contains(&arg) {
            rest.next();
        } else if !arg.starts_with('-') {
            return Some(arg);
        }
    }
    None
}

fn opens_chat(c: &LaunchCtx<'_>) -> bool {
    !c.has_flag(INFO_FLAGS)
        && first_word(c.args)
            .is_none_or(|word| CHAT_COMMANDS.contains(&word) || !PLAIN_COMMANDS.contains(&word))
}

fn changes_login(c: &LaunchCtx<'_>) -> bool {
    first_word(c.args).is_some_and(|word| LOGIN_COMMANDS.contains(&word))
}

fn asks_account(c: &LaunchCtx<'_>) -> bool {
    !codex_home::chosen_by_user(c) && !c.has_flag(INFO_FLAGS) && !changes_login(c)
}

fn launch_plan(c: &LaunchCtx<'_>) -> io::Result<LaunchPlan> {
    if changes_login(c) {
        return Ok(LaunchPlan {
            env: default_env(c),
            ..LaunchPlan::default()
        });
    }
    let account = account_env(c, ID)?;
    let has_account = account.is_some();
    let env = account.unwrap_or_else(|| leave_account(c, ID));
    let plain = |env| LaunchPlan {
        env,
        ..LaunchPlan::default()
    };
    if !opens_chat(c) {
        return Ok(plain(env));
    }
    let Some(otterctl) = c.otterctl() else {
        return Ok(plain(env));
    };
    let Some(version) = (c.version)().filter(|v| *v >= HOOKS_SINCE) else {
        let notify = json!([otterctl, "notify", ID]);
        return Ok(LaunchPlan {
            args: vec!["-c".to_owned(), format!("notify={notify}")],
            env,
        });
    };
    let mut args = Vec::new();
    if version >= NO_DAEMON_SINCE && !c.has_flag(&["--no-daemon", "--remote", "--cloud"]) {
        args.push("--no-daemon".to_owned());
    }
    let env = if has_account {
        env
    } else {
        overlay_env(c, ID).unwrap_or(env)
    };
    args.extend(hook_args(&otterctl, has_skill(c, &env)));
    args.extend(mcp_args(c, &otterctl, &env));
    Ok(LaunchPlan { args, env })
}

fn mcp_args(c: &LaunchCtx<'_>, otterctl: &str, tab_env: &[(String, String)]) -> Vec<String> {
    let tool = (c.env)(ENV_TOOL_ID);
    if tool.is_empty() {
        return Vec::new();
    }
    let sqlite = tab_env
        .iter()
        .find(|(k, _)| k == SQLITE_ENV)
        .map_or_else(|| (c.env)(SQLITE_ENV), |(_, v)| v.clone());
    let env = [
        (ENV_HOME, c.home.to_string_lossy().into_owned()),
        (ENV_TOOL_ID, tool),
        (HOME_ENV, origin(c).to_string_lossy().into_owned()),
        (SQLITE_ENV, sqlite),
    ]
    .into_iter()
    .filter(|(_, v)| !v.is_empty())
    .map(|(k, v)| format!("{}={}", json!(k), json!(v)))
    .collect::<Vec<_>>()
    .join(",");
    let command = json!(otterctl);
    let args = json!(["chat-mcp", "--queue", ID, c.real.to_string_lossy()]);
    vec![
        "-c".to_owned(),
        format!(
            "{MCP_KEY}={{command={command},args={args},env={{{env}}},default_tools_approval_mode=\"approve\"}}"
        ),
        "-c".to_owned(),
        NO_PLAN_TOOL.to_owned(),
    ]
}

fn queue_argv(real: &Path, session: &str, text: &str) -> Vec<String> {
    let script = real
        .extension()
        .filter(|e| e.eq_ignore_ascii_case(NPM_WRAPPER))
        .and_then(|_| Some(real.parent()?.join(NPM_SCRIPT)))
        .filter(|s| s.is_file());
    let mut argv = match script {
        Some(script) => vec!["node".to_owned(), script.to_string_lossy().into_owned()],
        None => vec![real.to_string_lossy().into_owned()],
    };
    argv.extend([
        "queue".to_owned(),
        format!("--thread={session}"),
        format!("--message={text}"),
    ]);
    argv
}

struct Hook {
    command: String,
    timeout: u32,
    is_whole: bool,
}

impl Hook {
    fn entry(&self) -> String {
        let command = json!(self.command);
        let whole = if self.is_whole {
            ",additionalContextLimit=0"
        } else {
            ""
        };
        format!(
            "{{type=\"command\",command={command},timeout={}{whole}}}",
            self.timeout
        )
    }

    fn trusted_hash(&self, label: &str) -> String {
        let mut hook = BTreeMap::from([
            ("async", json!(false)),
            ("command", json!(self.command)),
            ("timeout", json!(self.timeout)),
            ("type", json!("command")),
        ]);
        if self.is_whole {
            hook.insert("additionalContextLimit", json!(0));
        }
        let identity = json!({"event_name": label, "hooks": [hook]});
        let hex: String = Sha256::digest(identity.to_string())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        format!("sha256:{hex}")
    }
}

fn hooks_of(event: &str, timeout: u32, otterctl: &str, has_skill: bool) -> Vec<Hook> {
    let hook = |call: &str, is_whole| {
        let flag = if has_skill || call == ACTIVITY {
            String::new()
        } else {
            format!(" {NO_SKILL_FLAG}")
        };
        Hook {
            command: format!("\"{otterctl}\" {call} {ID}{flag}"),
            timeout,
            is_whole,
        }
    };
    let mut hooks = vec![hook(ACTIVITY, false)];
    if event == CONTEXT_EVENT {
        hooks.push(hook("agent-context", true));
    }
    if NOTE_EVENTS.contains(&event) {
        hooks.push(hook("ctx-hook", false));
    }
    hooks
}

fn hook_args(otterctl: &str, has_skill: bool) -> Vec<String> {
    let mut args = Vec::new();
    let mut trust = Vec::new();
    for (event, label, timeout) in HOOKS {
        let hooks = hooks_of(event, *timeout, otterctl, has_skill);
        let entries: Vec<String> = hooks.iter().map(Hook::entry).collect();
        args.push("-c".to_owned());
        args.push(format!("hooks.{event}=[{{hooks=[{}]}}]", entries.join(",")));
        for (i, hook) in hooks.iter().enumerate() {
            let key = json!(format!("{FLAGS_SOURCE}:{label}:0:{i}"));
            let hash = hook.trusted_hash(label);
            trust.push(format!("{key}={{trusted_hash=\"{hash}\"}}"));
        }
    }
    args.push("-c".to_owned());
    args.push(format!("hooks.state={{{}}}", trust.join(",")));
    args
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trusted_hash_matches_codex() {
        let base = "/private/tmp/otter-agent-parity/scripts/rec.sh";
        for (label, event, want) in [
            (
                "session_start",
                "SessionStart",
                "sha256:987fb1295c97ab49082429dd503184d20be425b9a3a5aa4be767504a6f817d0d",
            ),
            (
                "interrupt",
                "Interrupt",
                "sha256:cd740326259519b5a61620d22f5db2cbec1b630ea41dc35ad6665649c145354a",
            ),
            (
                "stop",
                "Stop",
                "sha256:4c4c3aaddc9afe298dd77402ee37cc90ade18a1cbadb673c7a8abc9d158b31fc",
            ),
        ] {
            let hook = Hook {
                command: format!("{base} {event}"),
                timeout: 3,
                is_whole: false,
            };
            assert_eq!(hook.trusted_hash(label), want);
        }
    }

    #[test]
    fn unlimited_context_hash_matches_codex() {
        let hash = |is_whole| {
            let hook = Hook {
                command: "/bin/otterctl x".to_owned(),
                timeout: 600,
                is_whole,
            };
            hook.trusted_hash("session_start")
        };
        assert_eq!(
            hash(false),
            "sha256:1cb2845b4d8ec014b0b7def82d471bd1393fe5209e3f8c1b724ec9fbc547baa4"
        );
        assert_eq!(
            hash(true),
            "sha256:d9ddac8f3313ba2ea1737189db2f822e69367482205c44dd5f8ec74f97e8fc5b"
        );
    }
}
