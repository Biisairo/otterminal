//! 로컬 API `/api/chat` (Go `chat_api.go`, PEER_CHAT_SRS §3.11).
//!
//! 채팅은 데몬에 있다(NFR-PCH-5). 서버는 화면의 요청을 데몬의 사람 참가자 연산 하나로 넘기고,
//! 데몬이 민 글과 바뀜을 SSE 로 방송한다. 서버는 글을 들지 않는다 (FR-PCH-85).

use std::collections::BTreeSet;

use http::{HeaderValue, StatusCode, header};
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use otter_shared_httpresp::{self as httpresp, Response};
use otter_shared_otterlog::warnf;
use otter_shared_termtext as termtext;
use otter_shared_toolipc::{CHAT_KIND_CHANGED, CHAT_KIND_MSG, ChatEvent, ChatParams, ChatResult};
use otter_webserver_apierr as apierr;
use otter_webserver_domain_telegram::{ChatImage, ChatPost};
use serde::Serialize;

use crate::Server;
use crate::httperr::{JSON_BODY_LIMIT, code_fail, mark};
use crate::inbox::{ChatRef, Late};
use crate::req::Req;
use crate::tools_api::off_thread;

/// Go `ChatDaemon`: 데몬 채팅의 접합면이다. 합성 루트가 toolclient 를 감싸 구현한다.
pub trait ChatDaemon: Send + Sync {
    /// 데몬이 chat 기능을 말하는가다. 부를 때마다 묻는다.
    fn chat_ready(&self) -> bool;
    /// 오류 문구는 Go `err.Error()` 다.
    fn chat(&self, p: ChatParams) -> Result<ChatResult, String>;
}

/// Go `chatErrors`: 데몬의 채팅 코드 → HTTP 상태와 와이어 코드. 없는 코드는 400 chat_bad_request 다.
pub(crate) fn chat_error(code: &str) -> (StatusCode, &'static str) {
    match code {
        ci::CODE_UNSUPPORTED => (
            StatusCode::UNSUPPORTED_MEDIA_TYPE,
            apierr::CODE_CHAT_IMAGE_UNSUPPORTED,
        ),
        ci::CODE_TOO_LARGE => (
            StatusCode::PAYLOAD_TOO_LARGE,
            apierr::CODE_CHAT_IMAGE_TOO_LARGE,
        ),
        ci::CODE_GONE => (StatusCode::NOT_FOUND, apierr::CODE_CHAT_IMAGE_GONE),
        ci::CODE_BAD => (StatusCode::BAD_GATEWAY, apierr::CODE_CHAT_IMAGE_BAD),
        ci::CODE_TIMEOUT => (StatusCode::GATEWAY_TIMEOUT, apierr::CODE_CHAT_IMAGE_TIMEOUT),
        "too_large" => (StatusCode::PAYLOAD_TOO_LARGE, apierr::CODE_CHAT_TOO_LARGE),
        "rate_limited" => (
            StatusCode::TOO_MANY_REQUESTS,
            apierr::CODE_CHAT_RATE_LIMITED,
        ),
        "not_in_room" => (StatusCode::CONFLICT, apierr::CODE_CHAT_NOT_IN_ROOM),
        "no_such_room" => (StatusCode::NOT_FOUND, apierr::CODE_CHAT_NO_SUCH_ROOM),
        "no_such_participant" => (StatusCode::NOT_FOUND, apierr::CODE_CHAT_NO_SUCH_PARTICIPANT),
        chatwire::CODE_DAEMON_UNAVAILABLE => (
            StatusCode::SERVICE_UNAVAILABLE,
            apierr::CODE_CHAT_UNAVAILABLE,
        ),
        chatwire::CODE_BAD_CODE => (StatusCode::FORBIDDEN, apierr::CODE_CHAT_BAD_CODE),
        chatwire::CODE_LOCKED => (StatusCode::LOCKED, apierr::CODE_CHAT_LOCKED),
        chatwire::CODE_NO_HELPER => (StatusCode::CONFLICT, apierr::CODE_CHAT_NO_HELPER),
        _ => (StatusCode::BAD_REQUEST, apierr::CODE_CHAT_BAD_REQUEST),
    }
}

fn create_error(code: &str) -> (StatusCode, &'static str) {
    if code == chatwire::CODE_BAD_REQUEST {
        return (StatusCode::CONFLICT, apierr::CODE_CHAT_ROOMS_FULL);
    }
    chat_error(code)
}

fn create_problem(raw: &[u8]) -> Option<&'static str> {
    let Ok(a) = json::unmarshal::<chatwire::CreateArgs>(raw) else {
        return Some(apierr::CODE_CHAT_BAD_REQUEST);
    };
    if a.name.is_empty() || !termtext::line(&a.name, chatwire::MAX_NAME) {
        return Some(apierr::CODE_CHAT_NAME_INVALID);
    }
    (!termtext::line(&a.purpose, chatwire::MAX_PURPOSE))
        .then_some(apierr::CODE_CHAT_PURPOSE_INVALID)
}

/// 본문을 그대로 싣고 끝에 줄바꿈을 붙인 JSON 응답이다 (Go `w.Write(append(body, '\n'))`).
pub(crate) fn raw_json(status: StatusCode, body: &[u8]) -> Response {
    let mut b = Vec::with_capacity(body.len() + 1);
    b.extend_from_slice(body);
    b.push(b'\n');
    let mut res = http::Response::new(httpresp::full(b));
    *res.status_mut() = status;
    res.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    res
}

const NANOS_PER_MS: i128 = 1_000_000;
const KIND_AGENT: &str = "agent";
const UNLINKED_TEXT: &str = "[otterminal] 이 탭의 claude 와 연결되어 있지 않아 이 글을 아직 전하지 못했다. 연결되면 이어서 전한다. 계속 받지 못하면 그 탭에서 claude 를 다시 띄운다.";
const DEFERRED_TEXT: &str = "[otterminal] 이 탭은 사용자가 멈춰 두어 이 글을 아직 받지 못했다. 그 탭에서 한 번 입력하면 그 턴이 끝난 뒤에 이어서 받는다.";
const UNANSWERED_TEXT: &str = "[otterminal] 이 탭의 에이전트가 이 글에 답하지 않고 일을 끝냈다. 자세한 것은 그 탭의 터미널에서 본다.";

#[derive(Serialize)]
struct ChatMsgArgs<'a> {
    msg: &'a chatwire::Message,
}

impl Server {
    pub(crate) async fn api_chat_get(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_STATE).await
    }

    pub(crate) async fn api_chat_create(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_CREATE).await
    }

    pub(crate) async fn api_chat_direct(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_DIRECT).await
    }

    pub(crate) async fn api_chat_join(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_JOIN).await
    }

    pub(crate) async fn api_chat_leave(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_LEAVE).await
    }

    pub(crate) async fn api_chat_send(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_SEND).await
    }

    /// 사람 명령이다. 본문에 OTP 코드가 든다 (§3.12).
    /// ISSUE_TREE_CHAT_SRS FR-CAL-7: 사람 참가자의 방별 알림 단계.
    pub(crate) async fn api_chat_notify(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_NOTIFY).await
    }

    pub(crate) async fn api_chat_history(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_HISTORY).await
    }

    pub(crate) async fn api_chat_kill(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_KILL).await
    }

    pub(crate) async fn api_chat_kick(&self, r: &mut Req) -> Response {
        self.chat_do(r, chatwire::OP_KICK).await
    }

    /// Go `chatDo`: 연산 op 하나를 데몬에 넘긴다. state 가 아니면 요청 본문이 그 op 의 인자다.
    async fn chat_do(&self, r: &mut Req, op: &str) -> Response {
        // 데몬이 배선되지 않은 서버는 준비되지 않은 데몬과 같다 (DIRECT_MODE_REMOVAL_SRS FR-DMR-22).
        let Some(d) = self.deps.chat_daemon.clone() else {
            return chat_restart();
        };
        let ready = {
            let d = d.clone();
            off_thread(move || d.chat_ready()).await.unwrap_or(false)
        };
        if !ready {
            return chat_restart();
        }
        let mut p = ChatParams {
            op: op.to_owned(),
            ..ChatParams::default()
        };
        if op != chatwire::OP_STATE {
            let raw = match r.read_body(JSON_BODY_LIMIT).await {
                Ok(b) => b,
                Err(e) => {
                    return mark(
                        &e,
                        code_fail(
                            otter_shared_httpreq::status(&e),
                            apierr::body_read_code(&e),
                            "read body",
                        ),
                    );
                }
            };
            if !json::valid(&raw) {
                return code_fail(
                    StatusCode::BAD_REQUEST,
                    apierr::CODE_CHAT_BAD_REQUEST,
                    "body is not JSON",
                );
            }
            if op == chatwire::OP_CREATE
                && let Some(code) = create_problem(&raw)
            {
                return code_fail(StatusCode::BAD_REQUEST, code, "invalid name or purpose");
            }
            p.args = RawMessage(raw.to_vec());
        }
        // 웹에서 보낸 내 글은 데몬이 나에게 밀지 않는다 — 성공하면 여기서 토픽에 올리고, 데몬이 돌려준 그 글을 모든 화면에
        // 방송한다 (FR-TGT-7, CHAT_COLLAB_SRS FR-CCB-54).
        let sent = (op == chatwire::OP_SEND)
            .then(|| json::unmarshal::<chatwire::SendArgs>(&p.args.0).ok())
            .flatten();
        let changes = op != chatwire::OP_STATE && op != chatwire::OP_HISTORY;
        let daemon = d.clone();
        let res = match off_thread(move || d.chat(p)).await {
            Some(Ok(res)) => {
                if changes && res.error.is_none() {
                    self.refresh_full_topic("chat");
                    self.telegram_chat_changed();
                    if let Some(a) = sent {
                        let got = json::unmarshal::<chatwire::SendResult>(&res.result.0).ok();
                        let id = got.as_ref().map(|s| s.msg.id.clone()).unwrap_or_default();
                        self.telegram_chat_post(my_post(a, id));
                        if let Some(s) = got {
                            self.chat_broadcast(&s.msg);
                            let known = !s.msg.id.is_empty();
                            let state =
                                off_thread(move || known.then(|| read_state(daemon.as_ref()))?);
                            if let Some(st) = state.await.flatten() {
                                self.submit_user_chat(&st, &s.msg);
                            }
                        }
                    }
                }
                res
            }
            Some(Err(e)) => {
                return code_fail(
                    StatusCode::BAD_GATEWAY,
                    apierr::CODE_CHAT_UNREACHABLE,
                    &format!("daemon: {e}"),
                );
            }
            None => {
                return code_fail(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    apierr::CODE_INTERNAL,
                    "internal error",
                );
            }
        };
        if let Some(e) = &res.error {
            let (status, code) = if op == chatwire::OP_CREATE {
                create_error(&e.code)
            } else {
                chat_error(&e.code)
            };
            return code_fail(status, code, &e.message);
        }
        raw_json(StatusCode::OK, &res.result.0)
    }

    /// Go `ChatPushed`: 데몬의 chat push 다. 글은 chat_message 로, 바뀜은 chat_changed 로 방송한다.
    /// 읽기 루프에서 불리므로 데몬 RPC 를 기다리지 않는다.
    pub fn chat_pushed(&self, ev: &ChatEvent) {
        if ev.chat_kind == CHAT_KIND_MSG {
            if let Some(m) = &ev.chat {
                self.chat_broadcast(m);
                self.telegram_chat_post(pushed_post(m));
            }
        } else if ev.chat_kind == CHAT_KIND_CHANGED {
            self.refresh_full_topic("chat");
            self.telegram_chat_changed();
        }
    }

    /// 글 하나를 웹 채팅 창에 `chat_message` 로 방송한다.
    pub(crate) fn chat_broadcast(&self, m: &chatwire::Message) {
        if let Some(c) = self.commands() {
            c.broadcast(&otter_webserver_envelope::payload(
                "chat_message",
                Some(&ChatMsgArgs { msg: m }),
            ));
        }
    }

    pub(crate) fn submit_user_chat(&self, st: &chatwire::State, m: &chatwire::Message) {
        let text = user_chat_text(m);
        for tool in chat_tools(st, m) {
            let chat = ChatRef {
                room: m.room.clone(),
                id: m.id.clone(),
            };
            let late = self.inbox.enqueue_chat(&tool, &text, chat);
            self.tell_deferred(&tool, late);
        }
    }

    pub(crate) fn tell_deferred(&self, tool: &str, late: Vec<Late>) {
        self.post_notes(
            tool,
            late.into_iter()
                .map(|l| {
                    (
                        l.chat,
                        if l.linked {
                            DEFERRED_TEXT
                        } else {
                            UNLINKED_TEXT
                        },
                    )
                })
                .collect(),
        );
    }

    pub(crate) fn tell_unanswered(&self, tool: &str, chat: ChatRef) {
        self.post_notes(tool, vec![(chat, UNANSWERED_TEXT)]);
    }

    fn post_notes(&self, tool: &str, notes: Vec<(ChatRef, &'static str)>) {
        if notes.is_empty() {
            return;
        }
        let Some(d) = self.deps.chat_daemon.clone() else {
            return;
        };
        let tool = tool.to_owned();
        std::thread::spawn(move || {
            for (c, text) in notes {
                let args = chatwire::NoteArgs {
                    tool: tool.clone(),
                    room: c.room,
                    reply: c.id,
                    text: text.to_owned(),
                };
                let Ok(raw) = json::marshal(&args) else {
                    continue;
                };
                let res = d.chat(ChatParams {
                    op: chatwire::OP_NOTE.to_owned(),
                    args: RawMessage(raw),
                });
                let failed = res.map_or_else(Some, |r| r.error.map(|e| e.code));
                if let Some(e) = failed {
                    warnf!(None, "chat: 안내를 올리지 못했다 tool={tool}: {e}");
                }
            }
        });
    }

    /// Go `ChatResync`: 데몬에 다시 붙은 뒤다. 끊긴 동안의 바뀜을 잃었으므로 화면이 다시 읽게 한다.
    pub fn chat_resync(&self) {
        self.refresh_full_topic("chat");
        self.telegram_chat_changed();
    }
}

pub(crate) fn read_state(d: &dyn ChatDaemon) -> Option<chatwire::State> {
    let res = d
        .chat(ChatParams {
            op: chatwire::OP_STATE.to_owned(),
            ..ChatParams::default()
        })
        .ok()?;
    if res.error.is_some() {
        return None;
    }
    json::unmarshal(&res.result.0).ok()
}

fn chat_tools(st: &chatwire::State, m: &chatwire::Message) -> BTreeSet<String> {
    st.rooms
        .iter()
        .flatten()
        .filter(|r| !m.id.is_empty() && r.id == m.room)
        .flat_map(|r| r.people.iter().flatten())
        .filter(|p| p.kind == KIND_AGENT && !p.tool.is_empty())
        .filter(|p| m.call.is_empty() || m.call.contains(&p.id))
        .map(|p| p.tool.clone())
        .collect()
}

pub(crate) fn user_chat_text(m: &chatwire::Message) -> String {
    let mut s = format!(
        "[otterminal 채팅] 사용자가 채팅으로 한 말이다. 답은 chat_send 로 room=\"{}\", reply_to=\"{}\" 을 넣어 보낸다.",
        m.room, m.id
    );
    if !m.images.is_empty() {
        s.push_str(&format!(
            " 이미지 {}장이 붙어 있다. chat_read 로 읽는다.",
            m.images.len()
        ));
    }
    s.push('\n');
    s.push_str(&m.text);
    s
}

/// 데몬이 사람 참가자에게 민 글 (ISSUE_TREE_CHAT_SRS FR-TGT-7).
pub(crate) fn pushed_post(m: &chatwire::Message) -> ChatPost {
    ChatPost {
        room: m.room.clone(),
        from: m.from.clone(),
        from_label: m.from_label.clone(),
        text: m.text.clone(),
        at_ms: m.at,
        call: m.call.clone(),
        called: m.called,
        mine: false,
        id: m.id.clone(),
        reply: m.reply.clone(),
        images: m
            .images
            .iter()
            .map(|r| ChatImage {
                node: r.node.clone(),
                id: r.id.clone(),
            })
            .collect(),
    }
}

/// 웹에서 보낸 내 글. 시각은 지금이다.
fn my_post(a: chatwire::SendArgs, id: String) -> ChatPost {
    let now = time::OffsetDateTime::now_utc().unix_timestamp_nanos() / NANOS_PER_MS;
    ChatPost {
        room: a.room,
        text: a.text,
        at_ms: i64::try_from(now).unwrap_or_default(),
        call: a.call.unwrap_or_default(),
        mine: true,
        id,
        reply: a.reply,
        images: a
            .images
            .unwrap_or_default()
            .into_iter()
            .map(|id| ChatImage {
                node: String::new(),
                id,
            })
            .collect(),
        ..ChatPost::default()
    }
}

pub(crate) fn chat_restart() -> Response {
    code_fail(
        StatusCode::CONFLICT,
        apierr::CODE_CHAT_DAEMON_RESTART,
        "restart the daemon to use chat",
    )
}
