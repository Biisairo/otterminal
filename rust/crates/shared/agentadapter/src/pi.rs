use crate::ext::{self, ext_args};
use crate::launch::{LaunchCtx, LaunchPlan};
use crate::{Adapter, Handoff, PolicyInjection, Signals};

const ID: &str = "pi";

pub(crate) static ADAPTER: Adapter = Adapter {
    id: ID,
    detect_cmd: ID,
    launch: &[ID],
    policy_injection: PolicyInjection {
        flags: &["-e"],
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
    resume: Some(|id| vec!["--session".to_owned(), id.to_owned()]),
    session_pids: None,
    install_assets: Some(|s| ext::install(s, &ADAPTER)),
    launch_plan: Some(launch_plan),
    prompt_link: true,
    queue: None,
    handoff: Handoff::Extension,
    chat_by_tool: true,
    ask_tool: "",
    reply_line: ext::reply_line,
    unreported_end: None,
};

fn launch_plan(c: &LaunchCtx<'_>) -> LaunchPlan {
    if c.args.first().is_some_and(|a| subcommand_like(a)) {
        return LaunchPlan::default();
    }
    LaunchPlan {
        args: ext_args(c, ID),
        ..LaunchPlan::default()
    }
}

fn subcommand_like(word: &str) -> bool {
    word.starts_with(|c: char| c.is_ascii_lowercase())
        && word.chars().all(|c| c.is_ascii_lowercase() || c == '-')
}
