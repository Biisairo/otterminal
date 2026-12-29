//! omp(oh my pi) 선언 (OMP_AGENT_SUPPORT_SRS 묶음 A).

use std::io;

use otter_shared_otterenv::ENV_TOOL_ID;
use otter_shared_platform::write_file_if_changed;

use crate::ext::{self, ext_args};
use crate::install::InstallSpec;
use crate::launch::{LaunchCtx, LaunchPlan};
use crate::{Adapter, Handoff, PolicyInjection, Signals};

const ID: &str = "omp";
const CONFIG_FILE: &str = "omp-config.yml";
const CONFIG: &str = "todo:\n  enabled: false\n";

pub(crate) static ADAPTER: Adapter = Adapter {
    id: ID,
    detect_cmd: ID,
    launch: &[ID],
    policy_injection: PolicyInjection {
        flags: &["-e", "--config"],
        session_scoped: true,
        shim: true,
    },
    hook_parse: ext::parse_hook,
    signals: Signals {
        idle: true,
        working: true,
        waiting: true,
        done: true,
        ended: true,
        tool_detail: true,
        session: true,
    },
    activity_from_notify: false,
    status_line_reporter: false,
    usage: Some(ext::usage),
    // `omp --resume=<value>` (FR-RRC-2).
    resume: Some(|id| vec![format!("--resume={id}")]),
    session_pids: None,
    install_assets: Some(install),
    launch_plan: Some(launch_plan),
    accounts: None,
    prompt_link: true,
    queue: None,
    handoff: Handoff::Extension,
    chat_by_tool: true,
    ask_tool: "ask",
    reply_line: ext::reply_line,
    unreported_end: None,
};

const PLAIN: &[&str] = &[
    "--help",
    "-h",
    "--version",
    "-v",
    "acp",
    "agents",
    "auth-broker",
    "auth-gateway",
    "bench",
    "browser-relay",
    "cleanse",
    "commit",
    "completions",
    "compress",
    "config",
    "dry-balance",
    "gallery",
    "gc",
    "grep",
    "grievances",
    "install",
    "models",
    "plugin",
    "ps",
    "read",
    "say",
    "search",
    "setup",
    "share",
    "shell",
    "ssh",
    "stats",
    "tiny-models",
    "token",
    "ttsr",
    "update",
    "usage",
    "worktree",
];

fn install(s: &InstallSpec) -> io::Result<()> {
    write_file_if_changed(&s.dir.join(CONFIG_FILE), CONFIG.as_bytes(), 0o644)?;
    ext::install(s, &ADAPTER)
}

fn launch_plan(c: &LaunchCtx<'_>) -> io::Result<LaunchPlan> {
    if c.args.first().is_some_and(|a| PLAIN.contains(&a.as_str())) {
        return Ok(LaunchPlan::default());
    }
    let mut args = ext_args(c, ID);
    if !args.is_empty() && !(c.env)(ENV_TOOL_ID).is_empty() {
        args.extend(c.asset(CONFIG_FILE).map(|p| format!("--config={p}")));
    }
    Ok(LaunchPlan {
        args,
        ..LaunchPlan::default()
    })
}
