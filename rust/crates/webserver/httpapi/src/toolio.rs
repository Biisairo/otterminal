//! 에이전트 접합면의 도구 입출력 (Go `handlers_toolio.go`, SKILL_INJECTION_SRS FR-API-1/2/3).
//! `otterctl read-screen`·`read-output`·`send-input`·`msg` 가 부른다. 공용 도우미는 다른 하위
//! 이슈의 종단도 쓴다.

use std::sync::Arc;

use http::StatusCode;
use otter_shared_agentadapter as agentadapter;
use otter_shared_agentrec as agentrec;
use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use serde::{Deserialize, Serialize};

use crate::Server;
use crate::ToolHub;
use crate::ansi::go_string;
use crate::httperr::{decode_json_body, write_json, write_tool_io_error};
use crate::inbox::{ChatRef, Enqueued, Linked, Outcome, Queue};
use crate::req::Req;
use crate::toolhub::{ToolError, with_req};

const NO_TERMINAL: &str = "터미널이 없다";
const CLEAR_BUSY: &str = "전체 화면 프로그램이 화면을 쓰고 있어 지울 수 없다";
const MSG_BARE_SHELL: &str = "보내지 않았습니다. 그 탭에는 에이전트가 없고 셸만 있어 글이 명령으로 실행될 수 있습니다. 셸에 명령을 넣으려면 otterctl send-input 을 쓰세요";

#[derive(Debug, PartialEq, Eq)]
pub(crate) enum DeliverError {
    BareShell,
    Failed(String),
}

/// 서버가 보낸 봉투의 발신자 이름이다.
#[allow(dead_code)]
pub(crate) const ENVELOPE_SERVER_SENDER: &str = "otterminal-server";

impl Server {
    #[allow(dead_code)]
    /// Go `tools(r)`: 요청 ID 를 데몬 RPC 로그에 싣는 허브. 허브가 없으면 `None` 이다.
    pub(crate) fn tools(&self, r: Option<&Req>) -> Option<Arc<dyn ToolHub>> {
        let hub = self.deps.tools.clone()?;
        match r {
            Some(r) => Some(with_req(hub, r.rid())),
            None => Some(hub),
        }
    }

    /// Go `toolIOReady`: 입출력 접합면이 배선됐는가. 아니면 503 이다.
    pub(crate) fn tool_io_ready(&self) -> Result<(), Response> {
        if self.deps.tool_io.is_none() || self.deps.work_index.is_none() {
            return Err(write_tool_io_error(
                StatusCode::SERVICE_UNAVAILABLE,
                "tool io unavailable",
            ));
        }
        Ok(())
    }

    /// Go `resolveToolID`: 식별자(uuid·toolId)를 살아 있는 도구 ID 로 푼다.
    pub(crate) fn resolve_tool_id(&self, id: &str) -> Result<String, Response> {
        if id.is_empty() {
            return Err(write_tool_io_error(StatusCode::BAD_REQUEST, "id 누락"));
        }
        let tool_id = self.resolve_tool_strict(id)?;
        let has = self
            .deps
            .tool_io
            .as_ref()
            .is_some_and(|io| io.has(&tool_id));
        if !has {
            return Err(write_tool_io_error(
                StatusCode::NOT_FOUND,
                &format!("tool 없음: {tool_id}"),
            ));
        }
        Ok(tool_id)
    }

    /// Go `resolveSender`: 빈 발신자는 그대로 둔다.
    pub(crate) fn resolve_sender(&self, from: &str) -> Result<String, Response> {
        if from.is_empty() {
            return Ok(String::new());
        }
        self.resolve_tool_strict(from)
    }

    /// Go `resolveToolStrict`: 좌표 라벨이면 400, 그 밖의 실패는 404 다 (FR-IDU-9).
    pub(crate) fn resolve_tool_strict(&self, ident: &str) -> Result<String, Response> {
        let Some(idx) = &self.deps.work_index else {
            return Err(write_tool_io_error(
                StatusCode::SERVICE_UNAVAILABLE,
                "tool io unavailable",
            ));
        };
        idx.resolve_strict(ident).map_err(|err| {
            let label = err
                .downcast_ref::<otter_shared_workspace::Error>()
                .is_some_and(otter_shared_workspace::Error::is_label_identifier);
            let status = if label {
                StatusCode::BAD_REQUEST
            } else {
                StatusCode::NOT_FOUND
            };
            write_tool_io_error(status, &err.to_string())
        })
    }

    /// Go `deliverToTool`.
    pub(crate) fn deliver_to_tool(
        &self,
        tool_id: &str,
        text: &str,
        submit: bool,
    ) -> Result<(), String> {
        match &self.deps.tool_io {
            Some(io) => io
                .send_paste(tool_id, text.as_bytes(), submit)
                .map_err(|e| e.to_string()),
            None => Err("tool io unavailable".to_owned()),
        }
    }

    /// 에이전트 메시지를 보낸다 (AGENT_PROMPT_SUBMIT_SRS FR-PSM-40·42). 연결로 글을 받는 에이전트가 도는 탭이면 큐에 넣고
    /// `queued`·`held`, 셸만 있으면 거절, 아니면 입력에 넣고 제출해 `pasted` 다.
    pub(crate) fn deliver_envelope(
        &self,
        tool_id: &str,
        envelope: &str,
    ) -> Result<&'static str, DeliverError> {
        let mut put = self.inbox.enqueue(tool_id, Queue::Agent, envelope);
        if put == Enqueued::NoTarget && self.shows_link_taker(tool_id) {
            self.inbox.mark_by_link(tool_id);
            put = self.inbox.enqueue(tool_id, Queue::Agent, envelope);
        }
        match put {
            Enqueued::Queued => Ok(DELIVERY_QUEUED),
            Enqueued::Held => Ok(DELIVERY_HELD),
            Enqueued::NoTarget if self.at_prompt(tool_id) => Err(DeliverError::BareShell),
            Enqueued::NoTarget => self
                .deliver_to_tool(tool_id, envelope, true)
                .map(|()| DELIVERY_PASTED)
                .map_err(DeliverError::Failed),
        }
    }

    fn at_prompt(&self, tool_id: &str) -> bool {
        self.tools(None).is_some_and(|h| h.at_prompt(tool_id))
    }

    pub(crate) fn shows_link_taker(&self, tool_id: &str) -> bool {
        agentadapter::takes_link(&self.foreground_of(tool_id), "")
    }

    pub(crate) fn foreground_of(&self, tool_id: &str) -> String {
        self.deps
            .tool_io
            .as_ref()
            .and_then(|io| io.list().into_iter().find(|t| t.id == tool_id))
            .map(|t| t.foreground_name)
            .unwrap_or_default()
    }

    pub(crate) async fn api_tool_inbox_wait(&self, _r: &mut Req) -> Response {
        write_json(&InboxResp {
            messages: Vec::new(),
        })
    }

    pub(crate) async fn api_tool_prompt_wait(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let tool_id = match self.resolve_tool_id(&r.q("id")) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let link = r.q("link");
        if link.is_empty() {
            return write_tool_io_error(StatusCode::BAD_REQUEST, "link 누락");
        }
        let attached = if r.q("queue").is_empty() {
            self.inbox.attach_link(&tool_id, &link)
        } else {
            let known = self.queue_session(&tool_id);
            self.inbox.attach_queue(&tool_id, &link, &known)
        };
        let (n, rx) = match attached {
            Linked::Closed => return write_json(&PromptWaitResp::closed()),
            Linked::Wait(n, rx) => (n, rx),
        };
        self.mark_state_topics(crate::state_topics::T_ACTIVITY);
        tokio::select! {
            _ = r.ctx.cancelled() => {
                self.inbox.detach_link(&tool_id, n);
                self.watch_agent(&tool_id);
                self.mark_state_topics(crate::state_topics::T_ACTIVITY);
                write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, "canceled")
            }
            got = rx => match got {
                Ok(Some(o)) => write_json(&PromptWaitResp {
                    closed: false,
                    offer: Some(OfferResp { as_user: o.as_user, id: o.id, mid: o.mid, session: o.session, text: o.text }),
                }),
                Ok(None) => write_json(&PromptWaitResp::closed()),
                Err(_) => write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, "replaced"),
            },
        }
    }

    fn queue_session(&self, tool_id: &str) -> String {
        self.sessions
            .get(tool_id)
            .filter(|s| !s.closed)
            .filter(|s| agentadapter::get(&s.agent).is_ok_and(|a| a.queue.is_some()))
            .map(|s| s.session_id)
            .unwrap_or_default()
    }

    pub(crate) async fn api_tool_prompt_result(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let body: PromptResultReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool_id = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        if let Some(chat) = body.unanswered {
            self.tell_unanswered(&tool_id, chat);
            return write_json(&PromptResultResp { ok: true });
        }
        if let Some(room) = body.answered {
            self.inbox.answered(&tool_id, &room);
            return write_json(&PromptResultResp { ok: true });
        }
        let clean = |s: &str| agentrec::sanitize(s, agentrec::DETAIL_MAX);
        if !body.error.is_empty() {
            infof!(
                None,
                "[inbox] mod 오류 tool={tool_id} {}",
                clean(&body.error)
            );
            return write_json(&PromptResultResp { ok: true });
        }
        infof!(
            None,
            "[inbox] 결과 tool={tool_id} result={} reason={}",
            clean(&body.result),
            clean(&body.reason)
        );
        let outcome = match body.result.as_str() {
            RESULT_QUEUED => Outcome::Queued,
            RESULT_ENTERED => Outcome::Entered,
            RESULT_MISSED => Outcome::Missed,
            _ => Outcome::Dropped,
        };
        let late = self.inbox.settle(&tool_id, &body.offer, outcome);
        self.tell_deferred(&tool_id, late);
        write_json(&PromptResultResp { ok: true })
    }

    pub(crate) async fn api_tool_chat_unread(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let body: ChatUnreadReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool_id = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        self.inbox.set_unread(&tool_id, body.total, body.called);
        write_json(&PromptResultResp { ok: true })
    }

    /// GET /api/tools/output?id=&bytes=&strip=1. `strip=1`(read-screen)은 데몬 화면 상태의 글자,
    /// 아니면(read-output) 링의 바이트다 (FR-TRM-8, D-22).
    pub(crate) async fn api_tool_output(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let q = r.query();
        let tool_id = match self.resolve_tool_id(&q.get_or_empty("id")) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let mut n: i64 = 0;
        let v = q.get_or_empty("bytes");
        if !v.is_empty() {
            match v.parse::<i64>() {
                Ok(p) => n = p,
                Err(_) => {
                    return write_tool_io_error(
                        StatusCode::BAD_REQUEST,
                        &format!("bytes 는 정수여야 한다: {v}"),
                    );
                }
            }
        }
        let n = usize::try_from(n).unwrap_or(0);
        let io = self.deps.tool_io.as_ref();
        let out = if q.get_or_empty("strip") == "1" {
            io.and_then(|io| io.screen_text(&tool_id, n))
                .map(|text| (text, 0))
        } else {
            io.and_then(|io| io.snapshot(&tool_id))
                .map(|(mut data, dropped)| {
                    if n > 0 && data.len() > n {
                        data.drain(..data.len() - n);
                    }
                    (go_string(&data), dropped)
                })
        };
        let Some((text, dropped)) = out else {
            return write_tool_io_error(StatusCode::NOT_FOUND, &format!("tool 없음: {tool_id}"));
        };
        write_json(&OutputBody {
            dropped,
            text,
            tool_id,
        })
    }

    /// POST /api/tools/input {id, text, execute}.
    pub(crate) async fn api_tool_input(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let body: InputReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let tool_id = match self.resolve_tool_id(&body.id) {
            Ok(id) => id,
            Err(res) => return res,
        };
        if let Err(e) = self.deliver_to_tool(&tool_id, &body.text, body.execute) {
            return write_tool_io_error(StatusCode::INTERNAL_SERVER_ERROR, &e);
        }
        infof!(
            None,
            "[toolio] input tool={tool_id} id={} execute={} textLen={}",
            body.id,
            body.execute,
            body.text.len()
        );
        write_json(&InputResp {
            execute: body.execute,
            len: body.text.len(),
            tool_id,
        })
    }

    pub(crate) async fn api_tool_clear(&self, r: &mut Req) -> Response {
        self.clear_tool(r).await.unwrap_or_else(|res| res)
    }

    async fn clear_tool(&self, r: &mut Req) -> Result<Response, Response> {
        self.tool_io_ready()?;
        let body: ClearReq = decode_json_body(r, 0).await?;
        let tool_id = self.resolve_tool_id(&body.id)?;
        let Some(hub) = self.tools(Some(r)) else {
            return Err(write_tool_io_error(StatusCode::NOT_FOUND, NO_TERMINAL));
        };
        let done = tokio::task::spawn_blocking(move || hub.clear_tool(&tool_id))
            .await
            .unwrap_or_else(|e| Err(ToolError::Other(e.to_string())));
        match done {
            Ok(true) => Ok(write_json(&ClearResp { ok: true })),
            Ok(false) => Err(write_tool_io_error(StatusCode::CONFLICT, CLEAR_BUSY)),
            Err(ToolError::NotFound(_)) => {
                Err(write_tool_io_error(StatusCode::NOT_FOUND, NO_TERMINAL))
            }
            Err(e) => Err(write_tool_io_error(StatusCode::BAD_GATEWAY, &e.to_string())),
        }
    }

    /// POST /api/tools/message {to, from, message}: 봉투로 감싸 대상의 입력에 넣고 제출한다.
    pub(crate) async fn api_tool_message(&self, r: &mut Req) -> Response {
        if let Err(res) = self.tool_io_ready() {
            return res;
        }
        let body: MessageReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        if body.message.is_empty() {
            return write_tool_io_error(StatusCode::BAD_REQUEST, "message 누락");
        }
        let tool_id = match self.resolve_tool_id(&body.to) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let from_tool_id = match self.resolve_sender(&body.from) {
            Ok(id) => id,
            Err(res) => return res,
        };
        let sender = envelope_sender(&from_tool_id);
        let envelope = agent_envelope(&sender, &tool_id, &body.message);
        let delivery = match self.deliver_envelope(&tool_id, &envelope) {
            Ok(d) => d,
            Err(DeliverError::BareShell) => {
                return write_tool_io_error(StatusCode::CONFLICT, MSG_BARE_SHELL);
            }
            Err(DeliverError::Failed(e)) => {
                return write_tool_io_error(StatusCode::INTERNAL_SERVER_ERROR, &e);
            }
        };
        infof!(
            None,
            "[toolio] message from={sender}(input={}) to={tool_id}(input={}) msgLen={} delivery={delivery}",
            body.from,
            body.to,
            body.message.len()
        );
        write_json(&MessageResp {
            delivery,
            from: sender,
            len: body.message.len(),
            to: tool_id.clone(),
            tool_id,
        })
    }
}

/// Go `agentEnvelope`: 받는 쪽 에이전트가 신뢰 채널로 알아보는 봉투다.
pub(crate) fn agent_envelope(from: &str, to_tool_id: &str, body: &str) -> String {
    // Go 배치 `15:04:05`(지역 시각).
    let t = otter_gocompat::time::now_local();
    let ts = format!("{:02}:{:02}:{:02}", t.hour(), t.minute(), t.second());
    format!(
        "[OTTERMINAL-AGENT-MSG from={from} to={to_tool_id} ts={ts}]\n{}\n[/OTTERMINAL-AGENT-MSG]",
        quote_envelope(body)
    )
}

/// Go `quoteEnvelope`: 본문 안의 봉투 표지를 깨뜨려 가짜 봉투를 막는다.
pub(crate) fn quote_envelope(msg: &str) -> String {
    const CLOSE: &str = "[/OTTERMINAL-AGENT-MSG";
    const OPEN: &str = "[OTTERMINAL-AGENT-MSG";
    let mut out = String::with_capacity(msg.len());
    let mut rest = msg;
    while !rest.is_empty() {
        if let Some(r) = rest.strip_prefix(CLOSE) {
            out.push_str("[\\/OTTERMINAL-AGENT-MSG");
            rest = r;
        } else if let Some(r) = rest.strip_prefix(OPEN) {
            out.push_str("[\\OTTERMINAL-AGENT-MSG");
            rest = r;
        } else {
            let c = rest.chars().next().unwrap_or_default();
            out.push(c);
            rest = &rest[c.len_utf8()..];
        }
    }
    out
}

/// Go `envelopeSender`.
pub(crate) fn envelope_sender(from_tool_id: &str) -> String {
    if from_tool_id.is_empty() {
        "unknown".to_owned()
    } else {
        from_tool_id.to_owned()
    }
}

/// 응답 키는 Go `map[string]any` 라 이름 순이다.
#[derive(Serialize)]
struct OutputBody {
    dropped: i64,
    text: String,
    #[serde(rename = "toolId")]
    tool_id: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ClearReq {
    id: String,
}

#[derive(Serialize)]
struct ClearResp {
    ok: bool,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct InputReq {
    id: String,
    text: String,
    execute: bool,
}

#[derive(Serialize)]
struct InputResp {
    execute: bool,
    len: usize,
    #[serde(rename = "toolId")]
    tool_id: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct MessageReq {
    to: String,
    from: String,
    message: String,
}

/// `POST /api/tools/message` 의 `delivery` 값이다 (FR-AMW-7).
pub(crate) const DELIVERY_QUEUED: &str = "queued";
pub(crate) const DELIVERY_PASTED: &str = "pasted";
pub(crate) const DELIVERY_HELD: &str = "held";

#[derive(Serialize)]
struct InboxResp {
    messages: Vec<String>,
}

const RESULT_QUEUED: &str = "queued";
const RESULT_ENTERED: &str = "entered";
const RESULT_MISSED: &str = "missed";

#[derive(Deserialize, Default)]
#[serde(default)]
struct ChatUnreadReq {
    id: String,
    total: i64,
    called: i64,
}

#[derive(Serialize)]
struct OfferResp {
    #[serde(rename = "asUser")]
    as_user: bool,
    id: String,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    mid: bool,
    #[serde(skip_serializing_if = "String::is_empty")]
    session: String,
    text: String,
}

#[derive(Serialize)]
struct PromptWaitResp {
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    closed: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    offer: Option<OfferResp>,
}

impl PromptWaitResp {
    fn closed() -> Self {
        Self {
            closed: true,
            offer: None,
        }
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct PromptResultReq {
    id: String,
    offer: String,
    result: String,
    reason: String,
    error: String,
    unanswered: Option<ChatRef>,
    answered: Option<String>,
}

#[derive(Serialize)]
struct PromptResultResp {
    ok: bool,
}

#[derive(Serialize)]
struct MessageResp {
    /// `queued`(연결로 건넨다) · `held`(남겨 두었다) · `pasted`(입력에 넣고 제출했다) (FR-PSM-42).
    delivery: &'static str,
    from: String,
    len: usize,
    to: String,
    #[serde(rename = "toolId")]
    tool_id: String,
}
