//! 세션 이어가기 — 끊긴 에이전트 세션을 빈 셸에 재개줄로 되살린다 (Go `handlers_runs_recover.go`,
//! RUN_RECOVERY_SRS).
//!
//! 판정은 두 단계다. 기록만 보는 정적 판정(`recover_static`)은 목록의 버튼 근거이고, 셸을 보는
//! 동적 판정(`recover_dynamic`)은 실제로 넣기 직전에만 한다 (FR-RRC-26).

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

use otter_shared_agentadapter::{self as agentadapter, Adapter};
use otter_shared_toolhub::ShellState;
use serde::Serialize;

use crate::Server;
use crate::agent_gone::Presence;
use crate::status::Liveness;

pub(crate) const REASON_NO_TOOL: &str = "no-tool";
pub(crate) const REASON_NO_AGENT: &str = "no-agent";
pub(crate) const REASON_NO_RESUME: &str = "no-resume";
pub(crate) const REASON_NO_SESSION: &str = "no-session";
pub(crate) const REASON_BAD_SESSION: &str = "bad-session";
const REASON_RECOVERING: &str = "recovering";
pub(crate) const REASON_UNKNOWN: &str = "unknown";
pub(crate) const REASON_RUNNING_HERE: &str = "running-here";
pub(crate) const REASON_RUNNING_ELSEWHERE: &str = "running-elsewhere";
pub(crate) const REASON_BUSY: &str = "busy";

const RECOVER_RESUMED: &str = "resumed";
const RECOVER_SKIPPED: &str = "skipped";
const RECOVER_FAILED: &str = "failed";

/// 재개줄을 막 넣은 도구를 다시 건드리지 않는 시간이다 (FR-RRC-18).
const RECOVER_HOLD: Duration = Duration::from_secs(15);

/// 셸 판정을 바꿔 끼우는 자리다 — 시험만 채운다.
pub(crate) type RecoverProbe = Box<dyn Fn(&str, Option<&[i64]>) -> ShellState + Send + Sync>;
/// 설정 폴더 목록을 바꿔 끼우는 자리다 — 시험만 채운다.
pub(crate) type RecoverDirs = Box<dyn Fn() -> Vec<PathBuf> + Send + Sync>;

#[derive(Default)]
pub(crate) struct RecoverAux {
    pub(crate) probe: Option<RecoverProbe>,
    pub(crate) dirs: Option<RecoverDirs>,
    held: RecoverHolds,
}

/// Go `recoverHolds`.
#[derive(Default)]
struct RecoverHolds {
    at: Mutex<HashMap<String, Instant>>,
}

impl RecoverHolds {
    fn take(&self, tool_id: &str, now: Instant) -> bool {
        let mut at = self.at.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(t) = at.get(tool_id)
            && now.duration_since(*t) < RECOVER_HOLD
        {
            return false;
        }
        at.insert(tool_id.to_owned(), now);
        true
    }

    fn release(&self, tool_id: &str) {
        self.at
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(tool_id);
    }
}

/// Go `recoverTarget`.
#[derive(Clone, Default)]
pub(crate) struct RecoverTarget {
    pub(crate) tool_id: String,
    pub(crate) agent: String,
    pub(crate) session_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RecoverResult {
    pub(crate) tool_id: String,
    pub(crate) agent: String,
    pub(crate) outcome: &'static str,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub(crate) reason: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub(crate) needs_force: bool,
}

/// Go `recoverStatic`: 기록만으로 내릴 수 있는 판정. 되살릴 수 있으면 어댑터를 준다.
pub(crate) fn recover_static(
    t: &RecoverTarget,
    live: bool,
) -> Result<&'static Adapter, &'static str> {
    if t.tool_id.is_empty() || !live {
        return Err(REASON_NO_TOOL);
    }
    if t.agent.is_empty() {
        return Err(REASON_NO_AGENT);
    }
    let ad = match agentadapter::get(&t.agent) {
        Ok(ad) if ad.can_resume() => ad,
        _ => return Err(REASON_NO_RESUME),
    };
    if t.session_id.is_empty() {
        return Err(REASON_NO_SESSION);
    }
    if !agentadapter::valid_session_id(&t.session_id) {
        return Err(REASON_BAD_SESSION);
    }
    Ok(ad)
}

/// Go `recoverDynamic`: 모르면 강제 없이는 넣지 않는다 (FR-RRC-12).
pub(crate) fn recover_dynamic(
    reg_ok: bool,
    shell: ShellState,
    force: bool,
) -> (&'static str, bool) {
    if !force && (!reg_ok || shell == ShellState::Unknown) {
        return (REASON_UNKNOWN, true);
    }
    match shell {
        ShellState::Here => (REASON_RUNNING_HERE, false),
        ShellState::Elsewhere => (REASON_RUNNING_ELSEWHERE, false),
        ShellState::Busy => (REASON_BUSY, false),
        _ => ("", false),
    }
}

impl Server {
    /// Go `recoverable`: 복구 버튼의 근거 (FR-RRC-26). 생존을 모르면 살아 있는 쪽으로 읽는다.
    pub(crate) fn recoverable(&self, t: &RecoverTarget) -> bool {
        if t.tool_id.is_empty() {
            return false;
        }
        recover_static(t, self.tool_liveness(&t.tool_id) != Liveness::Dead).is_ok()
    }

    pub(crate) fn shell_state(&self, tool_id: &str, pids: Option<&[i64]>) -> ShellState {
        if let Some(p) = &self.recover.probe {
            return p(tool_id, pids);
        }
        match self.tools(None) {
            Some(h) => h.shell_probe(tool_id, pids),
            None => ShellState::Unknown,
        }
    }

    /// Go `agentConfigDirs`: 세션 등록부를 볼 설정 폴더들이다. 계정 서비스가 있으면 그 목록이다.
    pub(crate) fn agent_config_dirs(&self) -> Vec<PathBuf> {
        if let Some(d) = &self.recover.dirs {
            return d();
        }
        if let Some(ca) = &self.ca {
            return ca.svc.config_dirs();
        }
        match std::env::home_dir().filter(|h| !h.as_os_str().is_empty()) {
            Some(home) => {
                vec![otter_webserver_domain_claudeacct::ClaudePaths::default_for(&home).config_home]
            }
            None => Vec::new(),
        }
    }

    fn session_place(&self, t: &RecoverTarget) -> ShellState {
        if self.inbox.listening(&t.tool_id) {
            return ShellState::Here;
        }
        let others: Vec<Presence> = self
            .sessions
            .all()
            .into_iter()
            .filter(|s| {
                s.tool_id != t.tool_id && s.agent == t.agent && s.session_id == t.session_id
            })
            .filter(|s| self.tool_liveness(&s.tool_id) != Liveness::Dead)
            .map(|s| self.agent_presence(&s.tool_id))
            .collect();
        if others.contains(&Presence::Here) {
            ShellState::Elsewhere
        } else if others.contains(&Presence::Unknown) {
            ShellState::Unknown
        } else {
            ShellState::Idle
        }
    }

    pub(crate) fn recover_one(
        &self,
        t: &RecoverTarget,
        dirs: &[PathBuf],
        force: bool,
        single: bool,
    ) -> RecoverResult {
        let mut out = RecoverResult {
            tool_id: t.tool_id.clone(),
            agent: t.agent.clone(),
            outcome: RECOVER_SKIPPED,
            reason: String::new(),
            needs_force: false,
        };
        let live = !t.tool_id.is_empty() && self.tool_liveness(&t.tool_id) != Liveness::Dead;
        let ad = match recover_static(t, live) {
            Ok(ad) => ad,
            Err(why) => {
                out.reason = why.to_owned();
                return out;
            }
        };
        if !self.recover.held.take(&t.tool_id, Instant::now()) {
            out.reason = REASON_RECOVERING.to_owned();
            return out;
        }
        let (known, pids, reg_ok) = match ad.session_pids {
            Some(f) => match f(&t.session_id, dirs) {
                Some(p) => (None, Some(p), true),
                None => (None, None, false),
            },
            None => match self.session_place(t) {
                ShellState::Idle => (None, None, true),
                ShellState::Unknown => (None, None, false),
                found => (Some(found), None, true),
            },
        };
        let shell = known.unwrap_or_else(|| self.shell_state(&t.tool_id, pids.as_deref()));
        let (why, needs_force) = recover_dynamic(reg_ok, shell, force);
        if !why.is_empty() {
            self.recover.held.release(&t.tool_id);
            out.reason = why.to_owned();
            out.needs_force = needs_force && single;
            return out;
        }
        let res = ad
            .resume_line(&t.session_id)
            .map_err(|e| e.to_string())
            .and_then(|line| self.deliver_to_tool(&t.tool_id, &line, true));
        if let Err(e) = res {
            self.recover.held.release(&t.tool_id);
            out.outcome = RECOVER_FAILED;
            out.reason = e;
            return out;
        }
        out.outcome = RECOVER_RESUMED;
        out
    }
}
