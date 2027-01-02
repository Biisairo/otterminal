//! Go 기준선 `otterminal/internal/shared/agentadapter` 의 Rust 포팅. RUST_PORT_SRS 참고.
//!
//! 에이전트별 지식을 선언 테이블 하나로 모은다 (RUN_ORCHESTRATION_SRS FR-ADP-1~6).
//! 이 crate 는 정책을 담지 않는다 (FR-ADP-6). 확인하지 못한 값은 비워 둔다.

mod claude;
mod codex;
mod codex_home;
mod codex_record;
mod codex_usage;
mod ext;
mod handoff;
mod homes;
mod install;
mod launch;
mod omp;
mod pi;
mod pi_home;
mod resume;

use std::fmt;
use std::path::{Path, PathBuf};

use otter_gocompat::json::{self, RawMessage};
use otter_gocompat::{filepath, strconv};
use otter_shared_statusline::Usage;
use serde::Deserialize;

pub use claude::CLAUDE_ID;
pub use ext::ext_file;
pub use handoff::{Handoff, NO_SKILL_FLAG};
pub use install::InstallSpec;
pub use launch::{
    Accounts, LaunchAccount, LaunchCtx, LaunchPlan, LaunchPlanFn, LoginSource, OwnLogin, Version,
    parse_version,
};
pub use resume::valid_session_id;

/// 어댑터 조회·재개줄의 오류. `Display` 는 Go 의 오류 문구와 같다.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    /// `ErrUnknownAgent` (FR-ADP-3).
    UnknownAgent { id: String },
    /// `ErrNoResume` (RUN_RECOVERY_SRS FR-RRC-1).
    NoResume { agent: String },
    /// `ErrBadSession` (FR-RRC-4).
    BadSession,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnknownAgent { id } => write!(
                f,
                "unknown_agent: {} (알려진 것: {})",
                strconv::quote(id),
                ids().join(", ")
            ),
            Self::NoResume { agent } => write!(f, "no_resume: {agent}"),
            Self::BadSession => f.write_str("bad_session"),
        }
    }
}

impl std::error::Error for Error {}

/// 에이전트 훅 이벤트(stdin JSON)를 파싱한 결과다. 상태 값은 활동 어휘를 그대로 쓴다.
/// 신호를 주지 않는 에이전트에서는 곁들이 값이 비어 있다 — "모른다"다 (FR-CBG-5).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Report {
    pub state: String,
    pub tool: String,
    pub detail: String,
    pub session_id: String,
    /// 대화 기록 파일의 경로다. 내용은 싣지 않는다 (NFR-4).
    pub transcript: String,
    /// 서브에이전트 활동 (FR-ASV-2·5). `state` 가 비면 main 상태는 보고하지 않는다.
    pub sub: Option<SubReport>,
    /// 훅 이름 (FR-TGB-80).
    pub hook: String,
    /// 사람의 답을 기다리는 훅의 도구 입력 원문. 비면 Go 의 nil 이다 (FR-TGB-81).
    pub input: RawMessage,
    pub input_over: bool,
    pub prompt_id: String,
    pub interrupt: Option<InterruptReport>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct InterruptReport {
    pub source: String,
    pub reason: String,
}

/// `Report::input` 의 상한이다 (FR-TGB-81).
pub const BRIDGE_INPUT_MAX: usize = 16 << 10;

/// 서브에이전트 하나의 활동 보고다 (FR-ASV-5).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct SubReport {
    pub agent_id: String,
    pub agent_type: String,
    pub state: String,
    pub tool: String,
    pub detail: String,
}

/// 세션 스코프 정책 주입 방식 (FR-ADP-5). 값(경로)은 런타임의 것이라 플래그 이름만 둔다.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PolicyInjection {
    pub flags: &'static [&'static str],
    pub session_scoped: bool,
    /// 셸 함수 대신 PATH shim(`bin/agent-shims/<명령>`)이 붙이는가 (FR-CAC-83).
    pub shim: bool,
}

/// 이 에이전트가 실제로 낼 수 있는 신호의 선언이다 (FR-AEV-2·3).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Signals {
    pub idle: bool,
    pub working: bool,
    pub waiting: bool,
    pub done: bool,
    pub ended: bool,
    pub tool_detail: bool,
    pub session: bool,
}

/// 훅 stdin JSON 을 활동 보고로 바꾼다. 받지 않는 입력이면 `None` (FR-ADP-2).
pub type HookParseFn = fn(&[u8]) -> Option<Report>;
/// 세션 등록부에서 그 세션의 pid 들. 등록부를 읽지 못하면 `None` — "모른다" (FR-RRC-5).
pub type SessionPidsFn = fn(&str, &[PathBuf]) -> Option<Vec<i64>>;

pub type QueueFn = fn(&Path, &str, &str) -> Vec<String>;

pub type UsageFn = fn(&[u8]) -> Option<Usage>;

pub type ReplyLineFn = fn(&[u8]) -> Option<String>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TurnEnd {
    Failed(String),
    Interrupted,
}

pub type TurnEndFn = fn(&Path, &str) -> Option<TurnEnd>;

/// 에이전트 하나의 선언이다 (FR-ADP-1). `Option` 필드의 `None` 은 "하지 않는다"는 선언이다.
#[derive(Debug, Clone, Copy)]
pub struct Adapter {
    pub id: &'static str,
    pub detect_cmd: &'static str,
    pub launch: &'static [&'static str],
    pub policy_injection: PolicyInjection,
    pub hook_parse: HookParseFn,
    pub signals: Signals,
    /// 활동을 `notify` 경로로도 보고한다 (FR-AAC-31).
    pub activity_from_notify: bool,
    /// statusLine 프록시가 사용량을 보고한다 (FR-ASV-20).
    pub status_line_reporter: bool,
    pub usage: Option<UsageFn>,
    /// 세션 id 로 재개할 때 Launch 뒤에 붙일 인자 (FR-RRC-1).
    pub resume: Option<fn(&str) -> Vec<String>>,
    pub session_pids: Option<SessionPidsFn>,
    /// 디스크에 놓아야 할 것을 쓴다 (FR-AAC-1).
    pub install_assets: Option<fn(&InstallSpec) -> std::io::Result<()>>,
    pub launch_plan: Option<LaunchPlanFn>,
    pub accounts: Option<Accounts>,
    pub prompt_link: bool,
    pub queue: Option<QueueFn>,
    pub handoff: Handoff,
    pub chat_by_tool: bool,
    pub ask_tool: &'static str,
    pub reply_line: ReplyLineFn,
    pub unreported_end: Option<TurnEndFn>,
}

/// 선언 전부다. id 순으로 둔다.
static REGISTRY: [&Adapter; 4] = [
    &claude::ADAPTER,
    &codex::ADAPTER,
    &omp::ADAPTER,
    &pi::ADAPTER,
];

/// 에이전트 id 로 어댑터를 찾는다. 알 수 없는 id 는 오류다 — 폴백하지 않는다 (FR-ADP-3).
pub fn get(id: &str) -> Result<&'static Adapter, Error> {
    REGISTRY
        .iter()
        .copied()
        .find(|a| a.id == id)
        .ok_or_else(|| Error::UnknownAgent { id: id.to_owned() })
}

/// 선언된 에이전트 id 를 정렬해 낸다.
pub fn ids() -> Vec<&'static str> {
    let mut out: Vec<_> = REGISTRY.iter().map(|a| a.id).collect();
    out.sort_unstable();
    out
}

fn sorted() -> impl Iterator<Item = &'static Adapter> {
    ids().into_iter().filter_map(|id| get(id).ok())
}

pub fn account_agents() -> Vec<&'static Adapter> {
    sorted().filter(|a| a.accounts.is_some()).collect()
}

pub fn is_ask_tool(tool: &str) -> bool {
    !tool.is_empty() && REGISTRY.iter().any(|a| a.ask_tool == tool)
}

/// statusLine 사용량을 보고하는 에이전트의 id (FR-ASV-20). 여럿이면 id 순으로 첫째다.
pub fn status_line_reporter() -> Option<&'static str> {
    sorted().find(|a| a.status_line_reporter).map(|a| a.id)
}

/// PATH shim 으로 정책을 주입하는 에이전트의 명령 이름 (FR-CAC-83).
pub fn shim_commands() -> Vec<&'static str> {
    sorted()
        .filter(|a| a.policy_injection.shim)
        .map(|a| a.detect_cmd)
        .collect()
}

/// 전경 프로그램 이름이 그 어댑터의 실행 파일인 어댑터 (PEER_NETWORK_SRS §1.4).
pub fn by_command(name: &str) -> Option<&'static Adapter> {
    if name.is_empty() {
        return None;
    }
    REGISTRY.iter().copied().find(|a| a.detect_cmd == name)
}

pub fn takes_link(id: &str, session_id: &str) -> bool {
    get(id).is_ok_and(|a| a.prompt_link && !(a.activity_from_notify && session_id.is_empty()))
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Block {
    #[serde(rename = "type")]
    kind: String,
    text: String,
}

fn spoken(content: &RawMessage, kind: &str) -> Option<String> {
    let blocks: Vec<Block> = json::unmarshal(&content.0).ok()?;
    let text: String = blocks
        .into_iter()
        .filter(|b| b.kind == kind)
        .map(|b| b.text)
        .collect();
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

fn bridge_input(input: &RawMessage) -> (RawMessage, bool) {
    if input.0.len() > BRIDGE_INPUT_MAX {
        (RawMessage::default(), true)
    } else {
        (input.clone(), false)
    }
}

impl Adapter {
    /// 이 어댑터의 실행 파일이 이 기계에 있는가. OTTERMINAL_AGENT_BIN_DIR 을 먼저, 그다음 PATH 를 본다.
    pub fn installed(&self) -> bool {
        let dir = std::env::var(otter_shared_otterenv::ENV_AGENT_BIN_DIR).unwrap_or_default();
        if !dir.is_empty()
            && otter_shared_platform::look_path(&filepath::join(&[dir.as_str(), self.detect_cmd]))
                .is_some()
        {
            return true;
        }
        otter_shared_platform::look_path(self.detect_cmd).is_some()
    }

    pub fn installed_in(&self, path_env: &str) -> bool {
        let shims = otter_shared_otterenv::agent_shims_dir_in(std::path::Path::new(
            otter_shared_otterenv::BIN_DIR,
        ));
        std::env::split_paths(path_env)
            .filter(|dir| dir.is_absolute() && !dir.ancestors().any(|d| d.ends_with(&shims)))
            .any(|dir| {
                otter_shared_platform::look_path_in(self.detect_cmd, &dir.to_string_lossy())
                    .is_some()
            })
    }
}
