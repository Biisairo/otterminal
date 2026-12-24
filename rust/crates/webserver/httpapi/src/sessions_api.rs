use http::StatusCode;
use otter_shared_agentrec as agentrec;
use otter_shared_httpresp::Response;
use otter_shared_otterlog::{infof, warnf};
use otter_shared_toolhub::ShellState;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_agentsession::Session;
use otter_webserver_domain_run::{self as run, Record};
use serde::{Deserialize, Serialize};

use crate::Server;
use crate::httperr::{decode_json_body, http_err, write_json, write_tool_io_error_code};
use crate::req::Req;
use crate::runs_recover::{RECOVER_RESUMED, RecoverTarget, coord_target, member_target};

#[derive(Clone)]
pub(crate) struct Seen {
    session_id: String,
    shell_pid: i64,
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct SessionReport {
    tool_id: String,
    agent: String,
    session_id: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ResumeReq {
    id: String,
    all: bool,
    force: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ResumeResult {
    tool_id: String,
    agent: String,
    outcome: &'static str,
    #[serde(skip_serializing_if = "String::is_empty")]
    reason: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    needs_force: bool,
}

#[derive(Serialize)]
struct ResumeResp {
    results: Vec<ResumeResult>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionView {
    tool_id: String,
    agent: String,
    resumable: bool,
    closed: bool,
}

fn plain_target(tool: &str, last: &Session) -> RecoverTarget {
    RecoverTarget {
        coord: true,
        tool_id: tool.to_owned(),
        agent: last.agent.clone(),
        session_id: last.session_id.clone(),
        ..RecoverTarget::default()
    }
}

fn run_target_in(rec: &Record, tool: &str) -> Option<RecoverTarget> {
    if rec.coordinator_tool_id == tool {
        return Some(coord_target(rec));
    }
    rec.members
        .iter()
        .rfind(|m| m.tool_id == tool)
        .map(member_target)
        .filter(|t| !t.ended)
}

impl Server {
    pub(crate) fn note_session(&self, tool: &str, agent: &str, session_id: &str) {
        let agent = agentrec::sanitize(agent, agentrec::TOOL_MAX);
        if let Err(e) = self.sessions.note(tool, &agent, session_id) {
            warnf!(None, "[session] 세션을 적지 못했다 tool={tool}: {e}");
        }
    }

    fn shell_pid_of(&self, tool: &str) -> Option<i64> {
        self.deps
            .tool_io
            .as_ref()?
            .list()
            .into_iter()
            .find(|t| t.id == tool)
            .map(|t| t.shell_pid)
    }

    pub(crate) fn session_seen(&self, tool: &str) -> Option<Seen> {
        let last = self.sessions.get(tool).filter(|s| !s.closed)?;
        Some(Seen {
            session_id: last.session_id,
            shell_pid: self.shell_pid_of(tool)?,
        })
    }

    pub(crate) fn close_left_session(&self, tool: &str, seen: &Seen) -> bool {
        if self.shell_pid_of(tool) != Some(seen.shell_pid) {
            return false;
        }
        if !self.agent_left(tool) && self.shell_state(tool, None) != ShellState::Idle {
            return false;
        }
        if let Err(e) = self.sessions.close(tool, &seen.session_id) {
            warnf!(None, "[session] 끝난 세션을 적지 못했다 tool={tool}: {e}");
        }
        true
    }

    pub(crate) fn watch_session_exit(&self, tool: &str) {
        let Some(seen) = self.session_seen(tool) else {
            return;
        };
        let tool = tool.to_owned();
        self.check_exit(move |s| s.close_left_session(&tool, &seen));
    }

    pub(crate) fn prune_sessions(&self, live: &dyn Fn(&str) -> bool) {
        let members = self.run_member_tools();
        if let Err(e) = self.sessions.prune(|id| members.contains(id) || live(id)) {
            warnf!(None, "[session] 사라진 탭의 세션을 지우지 못했다: {e}");
        }
    }

    fn session_target(&self, tool: &str) -> (RecoverTarget, Option<Record>) {
        let last = self.sessions.get(tool).unwrap_or_default();
        let found = self
            .runs()
            .map(|st| st.list())
            .unwrap_or_default()
            .into_iter()
            .filter(|rec| rec.state == run::OPEN)
            .find_map(|rec| run_target_in(&rec, tool).map(|t| (t, rec)));
        let Some((mut t, rec)) = found else {
            return (plain_target(tool, &last), None);
        };
        if t.session_id.is_empty() {
            t.session_id = last.session_id;
            t.agent = last.agent;
        }
        (t, Some(rec))
    }

    fn resume_session(
        &self,
        tool: &str,
        dirs: &[std::path::PathBuf],
        force: bool,
        single: bool,
    ) -> ResumeResult {
        let (target, rec) = self.session_target(tool);
        let res = self.recover_one(&target, dirs, force, single);
        infof!(
            None,
            "[session] resume tool={tool} outcome={} reason={}",
            res.outcome,
            res.reason
        );
        if res.outcome == RECOVER_RESUMED
            && let Some(rec) = rec
        {
            self.broadcast_run_changed(&rec);
        }
        ResumeResult {
            tool_id: res.tool_id,
            agent: res.agent,
            outcome: res.outcome,
            reason: res.reason,
            needs_force: res.needs_force,
        }
    }

    pub(crate) async fn api_tool_session(&self, r: &mut Req) -> Response {
        let tool = match self.resolve_tool_id(&r.q("id")) {
            Ok(id) => id,
            Err(res) => return res,
        };
        self.run_sync(r, move |s, _| {
            let (target, _) = s.session_target(&tool);
            write_json(&SessionView {
                resumable: s.recoverable(&target),
                closed: s.sessions.get(&tool).is_some_and(|l| l.closed),
                agent: target.agent,
                tool_id: tool,
            })
        })
        .await
    }

    pub(crate) async fn api_tool_session_report(&self, r: &mut Req) -> Response {
        let body: SessionReport = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool = self.caller_tool_id(r, &body.tool_id);
        if tool.is_empty() {
            return http_err(
                "toolId required",
                StatusCode::BAD_REQUEST,
                apierr::CODE_MISSING_ARG,
            );
        }
        self.run_sync(r, move |s, _| {
            s.note_session(&tool, &body.agent, &body.session_id);
            write_json(&serde_json::json!({"ok": true}))
        })
        .await
    }

    pub(crate) async fn api_tool_session_resume(&self, r: &mut Req) -> Response {
        let body: ResumeReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        if body.all != body.id.is_empty() || (body.all && body.force) {
            return write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_BAD_REQUEST,
                "id 와 all 가운데 하나만 준다. force 는 id 와 함께만 쓴다",
            );
        }
        let tools = if body.all {
            self.sessions
                .all()
                .into_iter()
                .filter(|s| !s.closed)
                .map(|s| s.tool_id)
                .collect()
        } else {
            match self.resolve_tool_id(&body.id) {
                Ok(id) => vec![id],
                Err(res) => return res,
            }
        };
        self.run_sync(r, move |s, _| {
            let dirs = s.agent_config_dirs();
            write_json(&ResumeResp {
                results: tools
                    .iter()
                    .map(|t| s.resume_session(t, &dirs, body.force, !body.all))
                    .collect(),
            })
        })
        .await
    }
}
