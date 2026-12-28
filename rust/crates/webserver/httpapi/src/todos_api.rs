use std::time::Duration;

use http::StatusCode;
use otter_gocompat::json;
use otter_shared_agentadapter as agentadapter;
use otter_shared_agentrec as agentrec;
use otter_shared_httpresp::{self as httpresp, Response};
use otter_shared_otterlog::warnf;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_todo::{By, Error, GO_ON, Item, Op, Patch};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::Server;
use crate::httperr::{decode_json_body, write_json, write_tool_io_error_code};
use crate::inbox::{Delay, Enqueued};
use crate::req::Req;
use crate::state_topics::to_value;

const DELIVERY_NONE: &str = "none";
const DELIVERY_QUEUED: &str = "queued";
const DELIVERY_HELD: &str = "held";
const DELIVERY_PASTED: &str = "pasted";
const WAIT_TURN: &str = "turn";
const WAIT_STOPPED: &str = "stopped";
const WAIT_UNLINKED: &str = "unlinked";
const REASON_STALLED: &str = "todo_stalled";
const TAB_GONE: &str = "맡은 탭이 사라졌다";
pub(crate) const AGENT_GONE: &str = "맡은 에이전트가 끝났다";
const EXIT_CHECKS: u32 = 5;
pub(crate) const EXIT_CHECK_EVERY: Duration = Duration::from_secs(2);

#[derive(Deserialize, Default)]
#[serde(default)]
struct ChangeReq {
    id: String,
    from: String,
    op: String,
    item: String,
    rev: u64,
    before: Option<String>,
    title: String,
    memo: String,
    after: Vec<String>,
    patch: Patch,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct HandOverReq {
    from: String,
    to: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct DelegateReq {
    id: String,
    from: String,
    item: String,
    rev: u64,
    to: String,
    agent: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AutoReq {
    id: String,
    from: String,
    on: Option<bool>,
}

#[derive(Serialize)]
struct TodoView {
    #[serde(rename = "toolId")]
    tool_id: String,
    items: Vec<Item>,
    undelivered: bool,
    waiting: &'static str,
    auto: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    delivery: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    prompt: Option<&'static str>,
}

#[derive(Serialize)]
struct Refused {
    error: String,
    todo: TodoView,
}

fn status_of(e: &Error) -> StatusCode {
    match e {
        Error::UnknownItem => StatusCode::NOT_FOUND,
        Error::StaleItem | Error::NotReady | Error::Cycle | Error::Delegated | Error::Received => {
            StatusCode::CONFLICT
        }
        Error::ReasonRequired | Error::BadTitle => StatusCode::BAD_REQUEST,
        Error::Write(_) => StatusCode::INTERNAL_SERVER_ERROR,
    }
}

impl ChangeReq {
    fn into_op(self) -> Option<Op> {
        Some(match self.op.as_str() {
            "add" => Op::Add {
                title: self.title,
                memo: self.memo,
                after: self.after,
                before: self.before,
            },
            "edit" => Op::Edit {
                id: self.item,
                rev: self.rev,
                patch: self.patch,
            },
            "move" => Op::Move {
                id: self.item,
                before: self.before,
            },
            "remove" => Op::Remove {
                id: self.item,
                rev: self.rev,
            },
            _ => return None,
        })
    }
}

impl Server {
    fn todo_view(&self, tool: &str, delivery: Option<&'static str>) -> TodoView {
        let t = self.todos.get(tool).unwrap_or_default();
        let undelivered = !t.pending.is_empty() || !t.sent.is_empty();
        let waiting = if !undelivered {
            ""
        } else {
            match self.inbox.delay(tool) {
                Delay::Turn => WAIT_TURN,
                Delay::Stopped => WAIT_STOPPED,
                Delay::Unlinked => WAIT_UNLINKED,
            }
        };
        TodoView {
            tool_id: tool.to_owned(),
            items: t.items,
            undelivered,
            waiting,
            auto: !t.auto_off,
            delivery,
            prompt: None,
        }
    }

    pub(crate) fn todo_screen(&self, tool: &str) -> Value {
        if self.todos.get(tool).is_none() && self.resolve_tool_id(tool).is_err() {
            return Value::Null;
        }
        let view = self.todo_view(tool, None);
        let left = self
            .agent_watch
            .left(tool)
            .filter(|_| view.items.is_empty());
        let mut out = to_value(&view);
        if let Some(items) = left {
            out["left"] = to_value(&items);
        }
        out
    }

    pub(crate) async fn api_todo_get(&self, r: &mut Req) -> Response {
        match self.resolve_tool_id(&r.q("id")) {
            Ok(tool) => write_json(&self.todo_view(&tool, None)),
            Err(res) => res,
        }
    }

    fn todo_caller(&self, r: &Req, from: &str) -> Result<String, Response> {
        let caller = self.resolve_sender(&self.caller_tool_id(r, from))?;
        if caller.is_empty() && r.header("Origin").is_empty() {
            return Err(write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_MISSING_ARG,
                "누가 고치는지 알 수 없다. otterminal 화면이나 탭 안에서 고친다",
            ));
        }
        Ok(caller)
    }

    fn todo_refused(&self, tool: &str, e: &Error) -> Response {
        httpresp::fail_json(
            status_of(e),
            e.code(),
            &Refused {
                error: e.to_string(),
                todo: self.todo_view(tool, None),
            },
        )
    }

    pub(crate) async fn api_todo_delegate(&self, r: &mut Req) -> Response {
        let body: DelegateReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let caller = match self.todo_caller(r, &body.from) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let to = match self.resolve_tool_id(&body.to) {
            Ok(id) => id,
            Err(res) => return res,
        };
        if to == tool || !(caller.is_empty() || caller == tool) {
            return write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_BAD_REQUEST,
                "자기 목록의 항목만, 다른 탭에 맡길 수 있다",
            );
        }
        self.run_sync(move |s| {
            if let Err(e) = s.todos.delegate(&tool, &body.item, body.rev, &to) {
                return s.todo_refused(&tool, &e);
            }
            let starts_with_prompt =
                agentadapter::get(&body.agent).is_ok_and(|a| a.queue.is_some());
            if starts_with_prompt && s.hush_todo(&to) {
                return write_json(&TodoView {
                    prompt: Some(GO_ON),
                    ..s.todo_view(&tool, Some(DELIVERY_QUEUED))
                });
            }
            write_json(&s.todo_view(&tool, Some(s.push_todo(&to))))
        })
        .await
    }

    fn hush_todo(&self, tool: &str) -> bool {
        let told = self
            .todos
            .take_notice(tool)
            .and_then(|_| self.todos.settle_notice(tool, true));
        if let Err(e) = &told {
            warnf!(
                None,
                "[todo] 첫 지시로 알린 것을 적지 못했다 tool={tool}: {e}"
            );
        }
        told.is_ok()
    }

    pub(crate) fn agent_left(&self, tool: &str) -> bool {
        let shown = self.foreground_of(tool);
        !shown.is_empty() && agentadapter::get(&shown).is_err()
    }

    pub(crate) fn lose_worker(&self, worker: &str, why: &str) -> bool {
        match self.todos.lose(worker, why) {
            Ok(told) => {
                for t in told {
                    self.push_todo(&t);
                }
                true
            }
            Err(e) => {
                warnf!(
                    None,
                    "[todo] 맡은 쪽이 사라진 것을 적지 못했다 tool={worker}: {e}"
                );
                false
            }
        }
    }

    pub(crate) fn check_exit(&self, gone: impl Fn(&Server) -> bool + Send + 'static) {
        let Some(srv) = self.arc() else {
            return;
        };
        std::thread::spawn(move || {
            for _ in 0..EXIT_CHECKS {
                std::thread::sleep(EXIT_CHECK_EVERY);
                if gone(&srv) {
                    return;
                }
            }
        });
    }

    pub(crate) async fn api_todo_auto(&self, r: &mut Req) -> Response {
        let body: AutoReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        if let Err(res) = self.todo_caller(r, &body.from) {
            return res;
        }
        let Some(on) = body.on else {
            return write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_MISSING_ARG,
                "on 이 필요하다",
            );
        };
        self.run_sync(move |s| {
            if let Err(e) = s.todos.set_auto(&tool, on) {
                return write_tool_io_error_code(status_of(&e), e.code(), &e.to_string());
            }
            let _ = s.inbox.enqueue_todo(&tool);
            write_json(&s.todo_view(&tool, None))
        })
        .await
    }

    pub(crate) fn tell_stalled_todo(&self, tool: &str) {
        let judge = self.deps.attn_daemon.clone();
        let Some(d) = judge.filter(|_| self.daemon_judges()) else {
            self.attention().signal_attention(tool, REASON_STALLED);
            return;
        };
        let req = agentrec::NotifyReport {
            tool_id: tool.to_owned(),
            reason: REASON_STALLED.to_owned(),
        };
        std::thread::spawn(move || {
            let blob = json::marshal(&req).unwrap_or_default();
            if let Err(e) = d.report(agentrec::METHOD_NOTIFY, &blob) {
                warnf!(
                    None,
                    "[todo] 멈춘 것을 데몬에 알리지 못했다 tool={}: {e}",
                    req.tool_id
                );
            }
        });
    }

    pub(crate) async fn api_todo_change(&self, r: &mut Req) -> Response {
        let mut body: ChangeReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let caller = match self.todo_caller(r, &body.from) {
            Ok(id) => id,
            Err(res) => return res,
        };
        if let Some(a) = body.patch.assignee.as_mut().filter(|a| !a.is_empty())
            && let Ok(id) = self.resolve_tool_id(a)
        {
            *a = id;
        }
        let Some(op) = body.into_op() else {
            return write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_BAD_REQUEST,
                "op 는 add·edit·move·remove 중 하나다",
            );
        };
        let by = if caller.is_empty() {
            By::User
        } else if caller == tool {
            By::Owner
        } else {
            By::Agent(caller)
        };
        self.run_sync(move |s| s.change_todo(&tool, &by, op)).await
    }

    fn change_todo(&self, tool: &str, by: &By, op: Op) -> Response {
        let givers = self.todos.delegators(tool);
        if let Err(e) = self.todos.apply(tool, by, op) {
            return self.todo_refused(tool, &e);
        }
        self.agent_watch.forget_left(tool);
        for g in givers {
            self.push_todo(&g);
        }
        let delivery = if *by == By::Owner {
            DELIVERY_NONE
        } else {
            self.push_todo(tool)
        };
        write_json(&self.todo_view(tool, Some(delivery)))
    }

    pub(crate) fn prune_todos(&self, live: &dyn Fn(&str) -> bool) {
        for t in self.todos.tools() {
            if !live(&t) {
                self.lose_worker(&t, TAB_GONE);
            }
        }
        if let Err(e) = self.todos.prune(live) {
            warnf!(None, "[todo] 사라진 탭의 Todo 를 지우지 못했다: {e}");
        }
    }

    pub(crate) fn hand_over_todo(&self, from: &str, to: &str) -> bool {
        let moved = self.todos.hand_over(from, to);
        match &moved {
            Ok(()) => self.retarget_todo_tabs(from, to),
            Err(e) => warnf!(None, "[todo] 넘기지 못했다 from={from} to={to}: {e}"),
        }
        moved.is_ok()
    }

    pub(crate) async fn api_todo_hand_over(&self, r: &mut Req) -> Response {
        let body: HandOverReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let from = match self.resolve_sender(&self.caller_tool_id(r, &body.from)) {
            Ok(id) if id.is_empty() => {
                return write_tool_io_error_code(
                    StatusCode::BAD_REQUEST,
                    apierr::CODE_MISSING_ARG,
                    "넘기는 탭을 알 수 없다",
                );
            }
            Ok(id) => id,
            Err(res) => return res,
        };
        let to = match self.resolve_tool_id(&body.to) {
            Ok(id) => id,
            Err(res) => return res,
        };
        self.run_sync(move |s| {
            if s.hand_over_todo(&from, &to) {
                write_json(&s.todo_view(&to, Some(s.push_todo(&to))))
            } else {
                write_tool_io_error_code(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    apierr::CODE_INTERNAL,
                    "Todo 를 저장하지 못했다",
                )
            }
        })
        .await
    }

    fn push_todo(&self, tool: &str) -> &'static str {
        if !self.todos.untold(tool) {
            return DELIVERY_NONE;
        }
        let mut put = self.inbox.enqueue_todo(tool);
        if put == Enqueued::NoTarget && self.shows_link_taker(tool) {
            self.inbox.mark_by_link(tool);
            put = self.inbox.enqueue_todo(tool);
        }
        match put {
            Enqueued::Queued => DELIVERY_QUEUED,
            Enqueued::Held => DELIVERY_HELD,
            Enqueued::NoTarget if self.paste_todo(tool) => DELIVERY_PASTED,
            Enqueued::NoTarget => DELIVERY_HELD,
        }
    }

    pub(crate) fn paste_todo(&self, tool: &str) -> bool {
        if !self.todos.untold(tool) {
            return false;
        }
        let shown = self.foreground_of(tool);
        if self.inbox.is_by_link(tool)
            || agentadapter::takes_link(&shown, "")
            || agentadapter::get(&shown).is_err()
        {
            return false;
        }
        let text = match self.todos.take_notice(tool) {
            Ok(Some(text)) => text,
            Ok(None) => return false,
            Err(e) => {
                warnf!(None, "[todo] 전할 변경을 꺼내지 못했다 tool={tool}: {e}");
                return false;
            }
        };
        let sent = self.deliver_to_tool(tool, &text, true);
        if let Err(e) = &sent {
            warnf!(None, "[todo] 변경을 전하지 못했다 tool={tool}: {e}");
        }
        if let Err(e) = self.todos.settle_notice(tool, sent.is_ok()) {
            warnf!(None, "[todo] 전달 결과를 저장하지 못했다 tool={tool}: {e}");
        }
        sent.is_ok()
    }
}
