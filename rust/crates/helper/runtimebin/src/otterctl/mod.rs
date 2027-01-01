//! `otterctl` — otterminal 워크스페이스 원격 제어 CLI.

pub(crate) mod account;
pub(crate) mod chatmcp;
pub(crate) mod edge;
pub(crate) mod gitaccount;
pub(crate) mod hooks;
pub(crate) mod listworkspace;
pub(crate) mod notify;
pub(crate) mod order;
pub(crate) mod post;
pub(crate) mod promptlink;
pub(crate) mod rename;
pub(crate) mod rows;
pub(crate) mod session;
pub(crate) mod status;
pub(crate) mod statusline;
pub(crate) mod todo;
pub(crate) mod toolio;
pub(crate) mod whoami;

use serde_json::{Map, Value};

use crate::argparse::{ArgError, ArgSpec, atoi, is_help_arg, needs_value, unknown_arg};
use crate::ctx::{Ctx, errf, outf};
use crate::gitacct;
use crate::helptext::{OTTERCTL_HELP, layout_help};
use crate::http::self_tool_id;
use order::{set_name, set_positive_int, set_uuid};
use post::otterctl_post;
use rename::{RenameWant, otterctl_rename_confirmed};

type Raw = fn(&mut Ctx<'_>, &str, &[String]) -> i32;
type Flagged = fn(&mut Ctx<'_>, &str, &mut OtterctlParsed) -> i32;

/// otterctl 의 명령 하나다 (FR-RGS-43).
enum Command {
    /// 자기 인자를 스스로 읽는다.
    Raw(Raw),
    /// 레이아웃 플래그(parse_otterctl_flags)를 읽은 뒤 돈다.
    Flagged(Flagged),
    /// 플래그를 실어 그대로 보내는 원격 액션이다.
    Action(&'static str),
}

fn command(name: &str) -> Option<Command> {
    use Command::{Action, Flagged, Raw};
    Some(match name {
        "-h" | "--help" | "help" => Raw(|ctx, _, _| {
            outf!(ctx, "{OTTERCTL_HELP}");
            0
        }),
        "session" => Raw(|ctx, _, a| session::run_otterctl_session(ctx, a)),
        "todo" => Raw(|ctx, _, a| todo::run_otterctl_todo(ctx, a)),
        "send" => Raw(|ctx, _, a| post::otterctl_send(ctx, a)),
        "list-workspace" => Raw(|ctx, _, a| listworkspace::otterctl_list_workspace(ctx, a)),
        "who-am-i" => Raw(|ctx, _, a| whoami::otterctl_who_am_i(ctx, a)),
        "notify" => Raw(|ctx, _, a| notify::run_otterctl_notify(ctx, a)),
        "edges" => Raw(|ctx, _, a| edge::run_otterctl_edges(ctx, a)),
        "edge" => Raw(|ctx, _, a| edge::run_otterctl_edge(ctx, a)),
        "account" => Raw(|ctx, _, a| account::run_otterctl_account(ctx, a)),
        "git-account" => Raw(|ctx, _, a| gitaccount::run_otterctl_git_account(ctx, a)),
        "git-ssh" => Raw(|ctx, _, a| gitacct::run_git_ssh(ctx, a)),
        "git-credential" => Raw(|ctx, _, a| gitacct::run_git_credential(ctx, a)),
        "activity" => Raw(|ctx, _, a| hooks::run_otterctl_activity(ctx, a)),
        "agent-context" => Raw(|ctx, _, a| hooks::run_otterctl_agent_context(ctx, a)),
        "ctx-hook" => Raw(|ctx, _, a| hooks::run_otterctl_ctx_hook(ctx, a)),
        "statusline" => Raw(|ctx, _, a| statusline::run_otterctl_statusline(ctx, a)),
        "chat-mcp" => Raw(|ctx, _, a| chatmcp::run_otterctl_chat_mcp(ctx, a)),
        "chat-wait" => Raw(|ctx, _, a| hooks::run_otterctl_chat_wait(ctx, a)),
        "prompt-link" => Raw(|ctx, _, a| promptlink::run_otterctl_prompt_link(ctx, a)),
        "read-screen" | "read-output" => Raw(toolio::run_otterctl_read),
        "send-input" => Raw(|ctx, _, a| toolio::run_otterctl_send_input(ctx, a)),
        "msg" => Raw(|ctx, _, a| toolio::run_otterctl_msg(ctx, a)),
        "open-editor" => Raw(|ctx, _, a| toolio::run_otterctl_open_editor(ctx, a)),
        "open-url" => Raw(|ctx, _, a| crate::openurl::run_open_url(ctx, a)),
        "status" => Raw(|ctx, _, a| status::run_otterctl_status(ctx, a)),
        "wait" => Raw(|ctx, _, a| status::run_otterctl_wait(ctx, a)),
        "move-tab" | "move-window" | "move-group" => Raw(order::run_otterctl_move),
        "new-group" | "rename-group" | "delete-group" => Raw(order::run_otterctl_group),
        "list-groups" => Raw(|ctx, _, a| order::run_otterctl_list_groups(ctx, a)),

        "split-h" | "split-v" => Flagged(run_otterctl_split),
        "focus" => Flagged(run_otterctl_focus),
        "rename-tab" | "rename-window" => Flagged(run_otterctl_rename),
        "close-tab" | "close-window" => Flagged(run_otterctl_close),

        "new-window" => Action("newWindow"),
        "new-tab" => Action("newTab"),
        "window-next" => Action("windowNext"),
        "window-prev" => Action("windowPrev"),
        "tab-next" => Action("tabNext"),
        "tab-prev" => Action("tabPrev"),
        "tool-up" => Action("paneUp"),
        "tool-down" => Action("paneDown"),
        "tool-left" => Action("paneLeft"),
        "tool-right" => Action("paneRight"),
        _ => return None,
    })
}

pub(crate) fn run_otterctl(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let Some(cmd) = args.first() else {
        outf!(ctx, "{OTTERCTL_HELP}");
        return 0;
    };
    let rest = &args[1..];
    // NFR-ORD-1: 도움말을 청한 레이아웃 명령은 서버에 아무것도 보내지 않는다.
    let help = rest.iter().any(|a| is_help_arg(a));
    let Some(c) = command(cmd) else {
        if help {
            outf!(ctx, "{OTTERCTL_HELP}");
            return 0;
        }
        errf!(ctx, "모르는 명령: {cmd}\n");
        errf!(ctx, "{OTTERCTL_HELP}");
        return 2;
    };
    if let Command::Raw(f) = c {
        return f(ctx, cmd, rest);
    }
    if help {
        outf!(ctx, "{}", layout_help(cmd));
        return 0;
    }
    let mut parsed = match parse_layout_flags(cmd, rest) {
        Ok(p) => p,
        Err(e) => {
            errf!(ctx, "{cmd}: {e}\n");
            return 2;
        }
    };
    let action = match c {
        Command::Flagged(f) => return f(ctx, cmd, &mut parsed),
        Command::Raw(f) => return f(ctx, cmd, rest),
        Command::Action(a) => a,
    };
    if refuse_positional(ctx, cmd, &parsed) {
        return 2;
    }
    // FR-WBR-22: 새 창은 누가 열었든 홈에서 뜬다 — 호출자의 도구를 싣지 않는다.
    let args = parsed.build_args();
    otterctl_post(ctx, action, Value::Object(args))
}

fn refuse_positional(ctx: &mut Ctx<'_>, cmd: &str, parsed: &OtterctlParsed) -> bool {
    let extra = !parsed.positional.is_empty();
    if extra {
        errf!(ctx, "{cmd}: 받지 않는 인자다: {}\n", parsed.positional);
    }
    extra
}

fn run_otterctl_split(ctx: &mut Ctx<'_>, cmd: &str, parsed: &mut OtterctlParsed) -> i32 {
    let action = if cmd == "split-v" { "splitV" } else { "splitH" };
    if !parsed.positional.is_empty() {
        parsed.count = atoi(&parsed.positional).filter(|n| *n >= 2);
        if parsed.count.is_none() {
            errf!(
                ctx,
                "{cmd}: 나눌 칸 수는 2 이상의 정수다: {}\n",
                parsed.positional
            );
            return 2;
        }
    }
    otterctl_post(ctx, action, Value::Object(parsed.build_args()))
}

/// `close-tab`·`close-window` (FR-M9-4 / D-M9-4). 브라우저의 확인창에 답할 손이 없으므로 답을
/// 미리 싣는다: `--force` → `force:true`, `--background` → `force:true`+`keepTool:true`.
fn run_otterctl_close(ctx: &mut Ctx<'_>, cmd: &str, parsed: &mut OtterctlParsed) -> i32 {
    if parsed.force && parsed.background {
        errf!(
            ctx,
            "--force 와 --background 는 함께 쓸 수 없다 (닫기의 답은 하나다)\n"
        );
        return 2;
    }
    if refuse_positional(ctx, cmd, parsed) {
        return 2;
    }
    let mut args = parsed.build_args();
    if parsed.force || parsed.background {
        args.insert("force".into(), Value::Bool(true));
    }
    if parsed.background {
        args.insert("keepTool".into(), Value::Bool(true));
    }
    let action = if cmd == "close-window" {
        "closeWindow"
    } else {
        "closeTab"
    };
    otterctl_post(ctx, action, Value::Object(args))
}

fn run_otterctl_focus(ctx: &mut Ctx<'_>, _cmd: &str, parsed: &mut OtterctlParsed) -> i32 {
    if parsed.location.is_empty() && !parsed.positional.is_empty() {
        parsed.location = parsed.positional.clone();
    }
    if parsed.location.is_empty() {
        errf!(
            ctx,
            "usage: otterctl focus <uuid>  (list-workspace 의 uuid 컬럼 값)\n"
        );
        return 2;
    }
    let mut args = parsed.build_args();
    // 브라우저가 이 도구를 보이는 창에만 포커스를 보내게 한다 (다중 창).
    let pid = self_tool_id(ctx.env);
    if !pid.is_empty() {
        args.insert("sourcePane".into(), Value::from(pid));
    }
    otterctl_post(ctx, "focus", Value::Object(args))
}

fn run_otterctl_rename(ctx: &mut Ctx<'_>, cmd: &str, parsed: &mut OtterctlParsed) -> i32 {
    let action = if cmd == "rename-window" {
        "renameWindow"
    } else {
        "renameTab"
    };
    if parsed.name.is_empty() && !parsed.positional.is_empty() {
        parsed.name = parsed.positional.clone();
    }
    // FR-TAN-22: --auto 는 이름의 출처를 되돌린다. 이름과 함께 오면 거부한다.
    if parsed.auto {
        if !parsed.name.is_empty() {
            errf!(ctx, "--auto 와 이름은 함께 쓸 수 없다\n");
            return 2;
        }
        if parsed.location.is_empty() {
            errf!(ctx, "usage: otterctl rename-tab --at <uuid> --auto\n");
            return 2;
        }
        let want = RenameWant {
            tab_id: parsed.location.clone(),
            auto: true,
            ..Default::default()
        };
        return otterctl_rename_confirmed(ctx, action, parsed.build_args(), want);
    }
    if parsed.location.is_empty() || parsed.name.trim().is_empty() {
        errf!(
            ctx,
            "usage: otterctl {cmd} --at <uuid> <name>  (또는 --name <name>)\n"
        );
        return 2;
    }
    let want = RenameWant {
        tab_id: parsed.location.clone(),
        name: parsed.name.clone(),
        window: cmd == "rename-window",
        auto: false,
    };
    otterctl_rename_confirmed(ctx, action, parsed.build_args(), want)
}

/// 레이아웃 명령의 인자다.
#[derive(Default, Debug)]
pub(crate) struct OtterctlParsed {
    pub location: String,
    pub count: Option<i64>,
    pub keep_focus: bool,
    pub name: String,
    pub auto: bool,
    pub sandbox: String,
    pub workdir: String,
    pub cwd: String,
    pub positional: String,
    /// M9_SRS FR-M9-4: 닫기의 답. 둘은 배타다.
    pub force: bool,
    pub background: bool,
    /// ISSUE_AGENT_TREE_SRS FR-WGR-33 · FR-ORD-11: 만들 때의 자리.
    pub group: String,
    pub after: String,
    pub index: Option<i64>,
    given: Vec<String>,
}

impl OtterctlParsed {
    pub fn build_args(&self) -> Map<String, Value> {
        let mut out = Map::new();
        let mut put_str = |k: &str, v: &str| {
            if !v.is_empty() {
                out.insert(k.into(), Value::from(v));
            }
        };
        put_str("location", &self.location);
        put_str("name", &self.name);
        // FR-SBX-11·40, FR-WBR-23: 빈 값이면 키 자체를 싣지 않는다.
        put_str("sandbox", &self.sandbox);
        put_str("workdir", &self.workdir);
        put_str("cwd", &self.cwd);
        put_str("group", &self.group);
        put_str("after", &self.after);
        if let Some(c) = self.count {
            out.insert("count".into(), Value::from(c));
        }
        if self.keep_focus {
            out.insert("keepFocus".into(), Value::Bool(true));
        }
        if self.auto {
            out.insert("auto".into(), Value::Bool(true));
        }
        if let Some(i) = self.index {
            out.insert("index".into(), Value::from(i));
        }
        out
    }
}

fn flag_owners(flag: &str) -> &'static [&'static str] {
    match flag {
        "--cwd" | "--sandbox" | "--workdir" | "--group" => &["new-window"],
        "--after" | "--index" => &["new-tab"],
        "--auto" => &["rename-tab"],
        "--force" | "--background" => &["close-tab", "close-window"],
        "--name" => &[
            "new-window",
            "new-tab",
            "rename-tab",
            "rename-window",
            "open-editor",
        ],
        _ => &[],
    }
}

pub(crate) fn parse_layout_flags(cmd: &str, args: &[String]) -> Result<OtterctlParsed, String> {
    let p = parse_otterctl_flags(args)?;
    for flag in &p.given {
        let owners = flag_owners(flag);
        if !owners.is_empty() && !owners.contains(&cmd) {
            return Err(format!("{flag} 는 {} 에만 쓴다", owners.join("·")));
        }
    }
    if cmd == "new-window" && !p.location.is_empty() {
        return Err("--at 은 받지 않는다 — 새 창에는 기준 탭이 없다".to_owned());
    }
    Ok(p)
}

pub(crate) fn parse_otterctl_flags(args: &[String]) -> Result<OtterctlParsed, String> {
    let mut p = OtterctlParsed::default();
    let mut positional = Vec::new();
    let spec = ArgSpec {
        vals: &[
            "--at",
            "-l",
            "--name",
            "--sandbox",
            "--workdir",
            "--cwd",
            "--group",
            "--after",
            "--index",
        ],
        bools: &["--no-focus", "-n", "--auto", "--force", "--background"],
        // -h/--help 는 최상위 도움말의 몫이다 — 여기서는 건너뛴다.
        rest: true,
        strict_eq: true,
        ..Default::default()
    };
    let parsed = spec.parse(args, &mut positional, &mut |k, v| {
        let v = v.unwrap_or_default();
        p.given.push(k.to_owned());
        match k {
            "--at" | "-l" => p.location = v.to_owned(),
            "--name" => p.name = set_name(v)?,
            "--sandbox" => p.sandbox = v.to_owned(),
            "--workdir" => p.workdir = v.to_owned(),
            "--cwd" => p.cwd = v.to_owned(),
            "--group" => p.group = set_uuid(v)?,
            "--after" => p.after = set_uuid(v)?,
            "--index" => p.index = Some(set_positive_int(v)?),
            "--no-focus" | "-n" => p.keep_focus = true,
            "--auto" => p.auto = true,
            "--force" => p.force = true,
            _ => p.background = true,
        }
        Ok(())
    });
    match parsed {
        Err(ArgError::NeedsValue(a)) => return Err(needs_value(&a)),
        Err(ArgError::Unknown(a)) => return Err(unknown_arg(&a)),
        Err(ArgError::Invalid(_, why)) => return Err(why),
        Ok(_) => {}
    }
    p.positional = positional.join(" ");
    Ok(p)
}
