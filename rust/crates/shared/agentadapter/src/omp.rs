//! omp(oh my pi) 선언 (OMP_AGENT_SUPPORT_SRS 묶음 A).

use crate::ext::{self, ext_args};
use crate::launch::{LaunchCtx, LaunchPlan};
use crate::{Adapter, PolicyInjection, Signals};

const ID: &str = "omp";
const PLUGIN_DIR: &str = "agent-plugin";

pub(crate) static ADAPTER: Adapter = Adapter {
    id: ID,
    detect_cmd: ID,
    launch: &[ID],
    policy_injection: PolicyInjection {
        flags: &["-e", "--plugin-dir"],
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
    // `omp --resume=<value>` (FR-RRC-2).
    resume: Some(|id| vec![format!("--resume={id}")]),
    session_pids: None,
    install_assets: Some(|s| ext::install(s, ID)),
    launch_plan: Some(launch_plan),
    prompt_link: true,
    queue: None,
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

fn launch_plan(c: &LaunchCtx<'_>) -> LaunchPlan {
    if c.args.first().is_some_and(|a| PLAIN.contains(&a.as_str())) {
        return LaunchPlan::default();
    }
    let mut args = ext_args(c, ID);
    let plugin = c.bin().join(PLUGIN_DIR);
    if plugin.is_dir() {
        args.push("--plugin-dir".to_owned());
        args.push(plugin.to_string_lossy().into_owned());
    }
    LaunchPlan {
        args,
        ..LaunchPlan::default()
    }
}
