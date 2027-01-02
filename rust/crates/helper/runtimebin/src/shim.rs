//! CLAUDE_ACCOUNTS_SRS FR-CAC-83 — claude shim. 셸 훅이 `agent-shims` 를 PATH 맨 앞에 두므로 탭에서
//! `claude` 를 치면 이것이 먼저 돈다. 훅 인자와 계정 프로필을 넣고 진짜 claude 를 실행한다.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_gocompat::filepath;
use otter_gocompat::json;
use otter_shared_agentadapter::{Adapter, LaunchAccount, LaunchCtx, LaunchPlanFn};
use otter_shared_chatwire as chatwire;
use otter_shared_otterenv as otterenv;
use serde::Deserialize;
use serde::de::IgnoredAny;
use serde_json::{Map, Value, json};

use crate::RunFn;
use crate::budgets::{SHIM_BUDGET, SHIM_CHAT_DIAL_WAIT};
use crate::ctx::{Ctx, Env, errf};
use crate::http::{base_url, clean, http_json_within, self_tool_id, user_home_dir};

mod version;

pub(crate) const CLAUDE_CONFIG_DIR_ENV: &str = "CLAUDE_CONFIG_DIR";
const CLAUDE_ACCOUNT: &str = "Claude";
const ACTIVE_SOURCE: &str = "active";
const UNREADABLE_REPLY: &str = "서버 응답을 읽을 수 없음";
/// 주입하는 MCP 서버 이름이다. 도구는 `mcp__otterminal__chat_*` 로 보인다.
pub(crate) const CHAT_MCP_SERVER: &str = "otterminal";
const SELF_UPDATE: [&str; 3] = ["update", "upgrade", "install"];
const CLAUDE_UPKEEP: [&str; 8] = [
    "update",
    "upgrade",
    "install",
    "doctor",
    "--version",
    "-v",
    "--help",
    "-h",
];
const CLAUDE_SETTINGS: [&str; 5] = ["mcp", "auth", "plugin", "plugins", "setup-token"];
const OWN_TODO_TOOLS: [&str; 5] = [
    "TodoWrite",
    "TaskCreate",
    "TaskGet",
    "TaskList",
    "TaskUpdate",
];

#[cfg(windows)]
const PATH_FOLD_CASE: bool = true;
#[cfg(not(windows))]
const PATH_FOLD_CASE: bool = false;

/// 등록부가 shim 으로 선언한 명령 이름의 진입점이다. 계정 지정(CLAUDE_CONFIG_DIR)은 Claude Code 의
/// 규약이다 — 실행 계획(`launch_plan`)을 선언한 에이전트에는 쓰지 않는다.
///
/// `RunFn` 은 함수 포인터라 명령 이름을 붙잡지 못한다. 등록부 순서의 자리마다 진입점을 하나씩
/// 두고, 자리 번호로 이름을 다시 읽는다 (Go 판은 클로저로 이름을 붙잡았다).
pub(crate) fn runner(name: &str) -> Option<RunFn> {
    let i = otter_shared_agentadapter::shim_commands()
        .iter()
        .position(|c| *c == name)?;
    SHIM_RUNNERS.get(i).copied()
}

/// 등록부의 shim 명령 자리 수의 상한이다. 넘으면 시험 `helper_name_strips_executable_extension_only` 의
/// "shim 마다 helper 가 있다" 가 깨진다.
pub(crate) const SHIM_RUNNERS: [RunFn; 4] =
    [run_shim::<0>, run_shim::<1>, run_shim::<2>, run_shim::<3>];

fn run_shim<const I: usize>(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    match otter_shared_agentadapter::shim_commands().get(I) {
        Some(cmd) => run_agent_shim(ctx, cmd, args),
        None => 127,
    }
}

pub(crate) fn run_agent_shim(ctx: &mut Ctx<'_>, cmd: &str, args: &[String]) -> i32 {
    let env = ctx.env;
    let home = env.get(otterenv::ENV_HOME);
    let real = find_real_command(env, cmd, &env.get("PATH"), &shim_dir_of(&home));
    if real.is_empty() {
        errf!(ctx, "{cmd} 를 찾을 수 없습니다\n");
        return 127;
    }
    let adapter = otter_shared_agentadapter::by_command(cmd);
    if let Some((adapter, plan)) = adapter.and_then(|a| Some((a, a.launch_plan?))) {
        return run_planned(ctx, adapter, plan, &home, &real, args);
    }
    let mut argv = vec![real.clone()];
    let mut environ = child_environ(env, &home, args);
    let upkeep = starts_with_any(args, &CLAUDE_UPKEEP);
    if !upkeep && !starts_with_any(args, &CLAUDE_SETTINGS) {
        argv.extend(claude_injection(env, cmd, &home));
    }
    argv.extend(args.iter().cloned());
    if !upkeep && env.get(CLAUDE_CONFIG_DIR_ENV).is_empty() {
        let dir = match claude_launch_dir(env) {
            Ok(dir) => dir,
            Err(reason) => return account_refused(ctx, CLAUDE_ACCOUNT, &reason),
        };
        if !dir.is_empty() {
            environ.push(format!("{CLAUDE_CONFIG_DIR_ENV}={dir}"));
        }
    }
    exec_with(ctx, &real, &argv, &environ)
}

fn starts_with_any(args: &[String], words: &[&str]) -> bool {
    args.first().is_some_and(|a| words.contains(&a.as_str()))
}

fn child_environ(env: &Env, home: &str, args: &[String]) -> Vec<String> {
    let mut environ = env.environ();
    let shims = shim_dir_of(home);
    if !shims.is_empty() && starts_with_any(args, &SELF_UPDATE) {
        let path = env.get("PATH");
        let kept =
            std::env::split_paths(&path).filter(|dir| !in_shim_dir(&dir.to_string_lossy(), &shims));
        if let Ok(kept) = std::env::join_paths(kept) {
            environ.push(format!("PATH={}", kept.to_string_lossy()));
        }
    }
    environ
}

fn claude_injection(env: &Env, cmd: &str, home: &str) -> Vec<String> {
    let mut out = shim_hook_args(cmd, home);
    let memory = shim_memory_prompt(home);
    if !memory.is_empty() {
        // FR-AMI-2: 한 토큰으로 붙인다 — 공백 구분이면 값이 사용자 인자와 섞인다. `--add-dir` 는
        // 쓰지 않는다: 처음 보는 폴더마다 신뢰 확인창이 뜨고 접근 권한이 따라온다 (D-AMI-1).
        out.push(format!("--append-system-prompt={memory}"));
    }
    out.extend(shim_chat_args(home, &self_tool_id(env)));
    out
}

fn account_refused(ctx: &mut Ctx<'_>, name: &str, reason: &str) -> i32 {
    errf!(
        ctx,
        "otterminal: {name} 계정 지정을 적용하지 못했습니다 ({reason})\n"
    );
    1
}

pub(crate) fn exec_with(ctx: &mut Ctx<'_>, real: &str, argv: &[String], environ: &[String]) -> i32 {
    match &ctx.env.shim_exec {
        Some(f) => f(real, argv, environ),
        None => exec_shim(ctx, real, argv, environ),
    }
}

fn run_planned(
    ctx: &mut Ctx<'_>,
    adapter: &Adapter,
    plan: LaunchPlanFn,
    home: &str,
    real: &str,
    args: &[String],
) -> i32 {
    let env = ctx.env;
    let mut argv = vec![real.to_owned()];
    let mut environ = child_environ(env, home, args);
    if !home.is_empty() {
        let user_home = user_home_dir(env);
        let mut launch = LaunchCtx {
            home: Path::new(home),
            real: Path::new(real),
            user_home: Path::new(&user_home),
            args,
            env: &|key| env.get(key),
            version: &|| version::installed(Path::new(home), Path::new(real)),
            account: None,
        };
        let assigned = if adapter.accounts.is_some_and(|a| (a.asks)(&launch))
            && has_accounts(Path::new(home), adapter.id)
        {
            match agent_launch_account(env, adapter.id) {
                Ok(assigned) => assigned,
                Err(reason) => return account_refused(ctx, adapter.id, &reason),
            }
        } else {
            None
        };
        launch.account = assigned.as_ref().map(|a| LaunchAccount {
            id: &a.id,
            login: &a.login,
            pinned: a.pinned,
        });
        let planned = match plan(&launch) {
            Ok(planned) => planned,
            Err(e) if e.kind() == io::ErrorKind::Unsupported => {
                return account_refused(ctx, adapter.id, &e.to_string());
            }
            Err(_) => return account_refused(ctx, adapter.id, "계정 폴더를 만들지 못함"),
        };
        argv.extend(planned.args);
        environ.extend(planned.env.iter().map(|(k, v)| format!("{k}={v}")));
    }
    argv.extend(args.iter().cloned());
    exec_with(ctx, real, &argv, &environ)
}

fn bin_of(home: &str) -> String {
    filepath::join(&[home, otterenv::BIN_DIR])
}

pub(crate) fn shim_dir_of(home: &str) -> String {
    if home.is_empty() {
        return String::new();
    }
    otterenv::agent_shims_dir_in(Path::new(&bin_of(home)))
        .to_string_lossy()
        .into_owned()
}

/// 기존 셸 래퍼와 같은 규칙으로, 있을 때만 붙이는 훅 인자다.
fn shim_hook_args(cmd: &str, home: &str) -> Vec<String> {
    if home.is_empty() {
        return Vec::new();
    }
    let bin = bin_of(home);
    let hooks = otterenv::agent_hooks_dir_in(Path::new(&bin));
    let settings = filepath::join(&[&*hooks.to_string_lossy(), &format!("{cmd}.json")]);
    let mut out = Vec::new();
    if fs::metadata(&settings).is_ok_and(|m| m.is_file()) {
        out.push("--settings".to_owned());
        out.push(settings);
    }
    for name in ["agent-plugin", "agent-mod"] {
        let dir = filepath::join(&[&*bin, name]);
        if fs::metadata(&dir).is_ok_and(|m| m.is_dir()) {
            out.push("--plugin-dir".to_owned());
            out.push(dir);
        }
    }
    out
}

/// 채팅 MCP 주입 인자다 (PEER_CHAT_SRS FR-PCH-50, §3.10). 데몬의 채팅 소켓에 붙을 때만 붙인다 —
/// 옛 데몬·꺼진 데몬에서는 주입하지 않는다 (NFR-PCH-5). `=` 꼴 한 토큰이어야 가변 인자 옵션이
/// 사용자 인자를 삼키지 않는다. 도구 여덟 개는 허락 없이 쓴다 (D-PCH-36).
fn shim_chat_args(home: &str, tool: &str) -> Vec<String> {
    if home.is_empty() || tool.is_empty() {
        return Vec::new();
    }
    let p = otter_shared_platform::current();
    if p.ipc
        .dial(&chatwire::socket_path(Path::new(home)), SHIM_CHAT_DIAL_WAIT)
        .is_err()
    {
        return Vec::new();
    }
    let command = filepath::join(&[
        home,
        otterenv::BIN_DIR,
        &format!("otterctl{}", p.paths.exe_suffix()),
    ]);
    let mut env = Map::new();
    env.insert(otterenv::ENV_HOME.to_owned(), json!(home));
    env.insert(otterenv::ENV_TOOL_ID.to_owned(), json!(tool));
    let mut servers = Map::new();
    servers.insert(
        CHAT_MCP_SERVER.to_owned(),
        json!({"type": "stdio", "command": command, "args": ["chat-mcp"], "env": env}),
    );
    let Ok(blob) = json::marshal(&json!({ "mcpServers": servers })) else {
        return Vec::new();
    };
    vec![
        format!("--disallowedTools={}", OWN_TODO_TOOLS.join(",")),
        format!("--mcp-config={}", String::from_utf8_lossy(&blob)),
        format!("--allowedTools=mcp__{CHAT_MCP_SERVER}"),
    ]
}

/// 주입 메모리(agent-memory/CLAUDE.md)의 내용이다. 없거나 읽지 못하면 빈 값이다 — 그때는 주입
/// 없이 claude 를 띄운다 (FR-AMI-4).
pub(crate) fn shim_memory_prompt(home: &str) -> String {
    if home.is_empty() {
        return String::new();
    }
    let path = filepath::join(&[home, otterenv::BIN_DIR, "agent-memory", "CLAUDE.md"]);
    if !fs::metadata(&path).is_ok_and(|m| m.is_file()) {
        return String::new();
    }
    fs::read(&path)
        .map(|b| String::from_utf8_lossy(&b).into_owned())
        .unwrap_or_default()
}

/// 서버에 이 실행의 계정을 묻는다. 서버가 꺼져 있으면(연결 거부) 기본 계정이다(`None`). 오류이면
/// 실행하지 않는다 (D-CAC-25).
fn ask_launch(env: &Env, path: &str) -> Result<Option<Vec<u8>>, String> {
    ask_launch_with(env, path, Map::new()).map_err(|refusal| refusal.reason)
}

#[derive(Default)]
struct LaunchRefusal {
    reason: String,
    message: String,
}

impl From<&str> for LaunchRefusal {
    fn from(reason: &str) -> Self {
        Self {
            reason: reason.to_owned(),
            ..Self::default()
        }
    }
}

fn ask_launch_with(
    env: &Env,
    path: &str,
    mut body: Map<String, Value>,
) -> Result<Option<Vec<u8>>, LaunchRefusal> {
    let id = self_tool_id(env);
    if !id.is_empty() {
        body.insert("toolId".to_owned(), json!(id));
    }
    let Ok(cwd) = std::env::current_dir() else {
        return Err("현재 폴더를 알 수 없음".into());
    };
    body.insert("cwd".to_owned(), json!(cwd.to_string_lossy()));
    let url = format!("{}{path}", base_url(env));
    let budget = env.shim_budget.unwrap_or(SHIM_BUDGET);
    let r = http_json_within("POST", &url, &Value::Object(body), budget);
    if r.err.is_some() {
        if r.refused {
            return Ok(None);
        }
        if r.timeout {
            return Err("서버가 제때 답하지 않음".into());
        }
        return Err("서버에 연결하지 못함".into());
    }
    if r.status != 200 {
        #[derive(Deserialize, Default)]
        #[serde(default)]
        struct E {
            code: String,
            message: String,
        }
        let e = json::unmarshal::<E>(&r.body).unwrap_or_default();
        return Err(LaunchRefusal {
            reason: format!("HTTP {} {}", r.status, e.code).trim().to_owned(),
            message: if r.status < 500 {
                clean(&e.message)
            } else {
                String::new()
            },
        });
    }
    Ok(Some(r.body))
}

fn claude_launch_dir(env: &Env) -> Result<String, String> {
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct Res {
        #[serde(rename = "configDir")]
        config_dir: String,
    }
    let Some(body) = ask_launch(env, otter_shared_apipath::CLAUDE_ACCOUNTS_LAUNCH)? else {
        return Ok(String::new());
    };
    json::unmarshal::<Res>(&body)
        .map(|res| res.config_dir)
        .map_err(|_| UNREADABLE_REPLY.to_owned())
}

struct Assigned {
    id: String,
    login: PathBuf,
    pinned: bool,
}

fn agent_launch_account(env: &Env, agent: &str) -> Result<Option<Assigned>, String> {
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct Res {
        #[serde(rename = "accountId")]
        account_id: String,
        source: String,
        #[serde(rename = "loginFile")]
        login_file: String,
    }
    let path = format!(
        "{}?agent={agent}",
        otter_shared_apipath::AGENT_ACCOUNTS_LAUNCH
    );
    let mut own = Map::new();
    own.insert("pid".to_owned(), json!(std::process::id()));
    let asked = ask_launch_with(env, &path, own).map_err(|refusal| {
        if refusal.message.is_empty() {
            refusal.reason
        } else {
            refusal.message
        }
    });
    let Some(body) = asked? else {
        return Ok(None);
    };
    let Ok(res) = json::unmarshal::<Res>(&body) else {
        return Err(UNREADABLE_REPLY.to_owned());
    };
    if res.account_id.is_empty() {
        return Ok(None);
    }
    if res.login_file.is_empty() {
        return Err(UNREADABLE_REPLY.to_owned());
    }
    Ok(Some(Assigned {
        id: res.account_id,
        login: PathBuf::from(res.login_file),
        pinned: res.source != ACTIVE_SOURCE,
    }))
}

fn has_accounts(home: &Path, agent: &str) -> bool {
    #[derive(Deserialize, Default)]
    #[serde(default)]
    struct List {
        accounts: Vec<IgnoredAny>,
    }
    let list = home
        .join(otterenv::AGENT_ACCOUNTS_DIR)
        .join(agent)
        .join(otterenv::ACCOUNTS_FILE);
    match fs::read(list) {
        Ok(text) => json::unmarshal::<List>(&text).map_or(true, |list| !list.accounts.is_empty()),
        Err(e) => e.kind() != io::ErrorKind::NotFound,
    }
}

/// PATH 에서 shim 폴더와, shim 자신과 같은 파일을 빼고 진짜 명령을 찾는다.
pub(crate) fn find_real_command(env: &Env, cmd: &str, path_env: &str, shim_dir: &str) -> String {
    let me = std::env::current_exe().ok();
    for dir in std::env::split_paths(path_env) {
        let dir = dir.to_string_lossy();
        if dir.is_empty() || in_shim_dir(&dir, shim_dir) {
            continue;
        }
        for c in command_candidates(env, &dir, cmd) {
            let Ok(st) = fs::metadata(&c) else { continue };
            if !st.is_file() || !is_executable(&st) {
                continue;
            }
            if me.as_deref().is_some_and(|me| same_file(me, Path::new(&c))) {
                continue;
            }
            return c;
        }
    }
    String::new()
}

fn in_shim_dir(dir: &str, shim_dir: &str) -> bool {
    if shim_dir.is_empty() {
        return false;
    }
    let (dir, shim_dir) = (filepath::clean(dir), filepath::clean(shim_dir));
    if PATH_FOLD_CASE {
        return Path::new(&dir.to_lowercase()).starts_with(shim_dir.to_lowercase());
    }
    Path::new(&dir).starts_with(shim_dir)
}

#[cfg(not(windows))]
fn command_candidates(_env: &Env, dir: &str, cmd: &str) -> Vec<String> {
    vec![filepath::join(&[dir, cmd])]
}

#[cfg(windows)]
fn command_candidates(env: &Env, dir: &str, cmd: &str) -> Vec<String> {
    let mut exts = env.get("PATHEXT");
    if exts.is_empty() {
        exts = ".COM;.EXE;.BAT;.CMD".to_owned();
    }
    exts.split(';')
        .filter(|e| !e.is_empty())
        .map(|e| filepath::join(&[dir, &format!("{cmd}{}", e.to_lowercase())]))
        .collect()
}

#[cfg(unix)]
fn is_executable(st: &fs::Metadata) -> bool {
    use std::os::unix::fs::PermissionsExt;
    st.permissions().mode() & 0o111 != 0
}

#[cfg(not(unix))]
fn is_executable(_: &fs::Metadata) -> bool {
    true
}

#[cfg(unix)]
fn same_file(a: &Path, b: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    match (fs::metadata(a), fs::metadata(b)) {
        (Ok(x), Ok(y)) => x.dev() == y.dev() && x.ino() == y.ino(),
        _ => false,
    }
}

#[cfg(not(unix))]
fn same_file(a: &Path, b: &Path) -> bool {
    match (fs::canonicalize(a), fs::canonicalize(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => false,
    }
}

fn exec_error(e: &io::Error) -> String {
    e.raw_os_error()
        .map_or_else(|| e.to_string(), otter_gocompat::oserr::errno_string)
}

fn command_of(path: &str, argv: &[String], environ: &[String]) -> std::process::Command {
    let mut c = std::process::Command::new(path);
    c.args(argv.iter().skip(1)).env_clear();
    for kv in environ {
        if let Some((k, v)) = kv.split_once('=') {
            c.env(k, v);
        }
    }
    c
}

/// 자기 자신을 진짜 명령으로 바꾼다. 신호와 종료 코드가 그대로 간다 (FR-CAC-83 ⑥).
#[cfg(unix)]
fn exec_shim(ctx: &mut Ctx<'_>, path: &str, argv: &[String], environ: &[String]) -> i32 {
    use std::os::unix::process::CommandExt;
    let mut c = command_of(path, argv, environ);
    if let Some(a0) = argv.first() {
        c.arg0(a0);
    }
    otter_shared_platform::restore_nofile_on_exec(&mut c);
    let e = c.exec();
    errf!(
        ctx,
        "{} 를 실행하지 못했습니다: {}\n",
        filepath::base(path),
        exec_error(&e)
    );
    126
}

/// 진짜 claude 를 자식으로 띄우고 종료 코드를 그대로 돌려준다 (FR-CAC-83 ⑥).
#[cfg(not(unix))]
fn exec_shim(ctx: &mut Ctx<'_>, path: &str, argv: &[String], environ: &[String]) -> i32 {
    run_child(ctx, path, argv, environ)
}

pub(crate) fn wait_with(ctx: &mut Ctx<'_>, real: &str, argv: &[String], environ: &[String]) -> i32 {
    match &ctx.env.shim_exec {
        Some(f) => f(real, argv, environ),
        None => run_child(ctx, real, argv, environ),
    }
}

fn run_child(ctx: &mut Ctx<'_>, path: &str, argv: &[String], environ: &[String]) -> i32 {
    match command_of(path, argv, environ).status() {
        Ok(st) => st.code().unwrap_or(-1),
        Err(e) => {
            errf!(
                ctx,
                "{} 를 실행하지 못했습니다: {}\n",
                filepath::base(path),
                exec_error(&e)
            );
            126
        }
    }
}
