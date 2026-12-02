//! 트리 방 규칙 맞추기 (ISSUE_TREE_CHAT_SRS FR-ITR-1·2·3·10). 트리 Run 의 채팅 방에 사람 참가자와
//! 트리 멤버 세션을 넣는 일은 데몬이 하고(`tree` 연산), 서버는 Run 이 바뀔 때 멤버의 도구 목록을 맞춘다.
//! 방이 데몬에 없으면 같은 이름·목적으로 되살린다 (PERF FR-RRM-1~5, D-75~D-77).

use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, PoisonError};

use http::StatusCode;
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatwire as chatwire;
use otter_shared_httpresp::Response;
use otter_shared_otterlog::{errorf, infof};
use otter_shared_toolipc::ChatParams;
use otter_webserver_domain_run::{self as run, Record};
use serde::{Deserialize, Serialize};

use crate::Server;
use crate::httperr::{decode_json_body, write_json, write_tool_io_error};
use crate::req::Req;
use crate::runs::{RunFail, extra1, write_run_error};
use crate::toolio::{ENVELOPE_SERVER_SENDER, agent_envelope};

const NO_SUCH_ROOM: &str = "no_such_room";

/// 트리 방 일을 한 줄로 세운다 — 늦게 끝난 맞추기가 언제나 지금 기록을 싣고, 트리의 되살리기는 한 번에 하나다
/// (ISSUE_TREE_CHAT_SRS FR-ITR-3, PERF FR-RRM-5). 트리마다 마지막 되살리기 실패를 둔다 (D-77).
#[derive(Default)]
pub(crate) struct TreeRooms {
    one: Mutex<()>,
    failed: Mutex<HashMap<String, String>>,
}

impl TreeRooms {
    /// 트리의 마지막 되살리기 실패다. 없으면 빈 문자열이다.
    pub(crate) fn failure(&self, tree: &str) -> String {
        self.failed
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(tree)
            .cloned()
            .unwrap_or_default()
    }

    fn set_failure(&self, tree: &str, why: Option<String>) {
        let mut f = self.failed.lock().unwrap_or_else(PoisonError::into_inner);
        match why {
            Some(w) => f.insert(tree.to_owned(), w),
            None => f.remove(tree),
        };
    }
}

/// 방 확인의 결과다.
pub(crate) enum RoomFix {
    Kept(String),
    Restored(String),
    Recreated(String),
}

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct RoomBody {
    run_id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RoomAnswer<'a> {
    chat_room: &'a str,
    recreated: bool,
    restored: bool,
}

impl Server {
    /// POST /api/runs/room (PERF FR-RRM-4): Run 의 트리 방을 확인하고, 없으면 되살린다.
    pub(crate) async fn api_run_room(&self, r: &mut Req) -> Response {
        if let Err(res) = self.runs_ready() {
            return res;
        }
        let body: RoomBody = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        self.run_sync(r, move |s, _| match s.fix_run_room(&body.run_id) {
            Ok(RoomFix::Kept(room)) => write_json(&RoomAnswer {
                chat_room: &room,
                recreated: false,
                restored: false,
            }),
            Ok(RoomFix::Restored(room)) => write_json(&RoomAnswer {
                chat_room: &room,
                recreated: false,
                restored: true,
            }),
            Ok(RoomFix::Recreated(room)) => write_json(&RoomAnswer {
                chat_room: &room,
                recreated: true,
                restored: false,
            }),
            Err(RoomFixError::Run(e)) => {
                write_run_error(&RunFail::of(e), extra1("runId", &body.run_id))
            }
            Err(RoomFixError::Daemon(e)) if e == chatwire::CODE_DAEMON_UNAVAILABLE => {
                write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, &e)
            }
            Err(RoomFixError::Daemon(e)) => write_tool_io_error(StatusCode::BAD_GATEWAY, &e),
        })
        .await
    }

    /// 트리 방이 있는 Run 이 바뀌면 그 트리 방의 규칙을 맞춘다. 데몬 IPC 는 막히므로 블로킹 스레드에서 한다.
    pub(crate) fn sync_tree_room(&self, rec: &Record) {
        if rec.chat_room.is_empty() {
            return;
        }
        let Some(srv) = self.arc() else {
            return;
        };
        let (tree, room) = (rec.tree.clone(), rec.chat_room.clone());
        let job = move || {
            let _one = srv
                .tree_rooms
                .one
                .lock()
                .unwrap_or_else(PoisonError::into_inner);
            let _ = srv.fix_tree_room(&tree, &room);
        };
        match tokio::runtime::Handle::try_current() {
            Ok(h) => {
                h.spawn_blocking(job);
            }
            Err(_) => job(),
        }
    }

    /// 데몬에 붙었다(기동·재접속). 열린 트리 Run 의 방마다 규칙을 한 번 맞춘다 — 그 사이 잃은 방은 되살린다
    /// (FR-RRM-3).
    pub fn sync_tree_rooms(&self) {
        let Some(st) = self.runs() else {
            return;
        };
        let mut seen = BTreeSet::new();
        for rec in st.list() {
            if rec.state == run::OPEN && seen.insert((rec.tree.clone(), rec.chat_room.clone())) {
                self.sync_tree_room(&rec);
            }
        }
    }

    /// 열린 트리 Run 의 방 되살리기 실패다. 화면이 경고로 그린다 (D-77).
    pub(crate) fn run_room_error(&self, rec: &Record) -> String {
        if rec.state != run::OPEN || rec.chat_room.is_empty() {
            return String::new();
        }
        self.tree_rooms.failure(&rec.tree)
    }

    /// 데몬에 있는 방의 이름·목적이다. 모르면 빈 값이다 (D-76).
    pub(crate) fn chat_room_label(&self, room: &str) -> (String, String) {
        let Some(d) = self.deps.chat_daemon.clone().filter(|d| d.chat_ready()) else {
            return Default::default();
        };
        let rooms = call(d.as_ref(), chatwire::OP_ROOMS, &chatwire::Ok::default())
            .ok()
            .and_then(|r| json::unmarshal::<chatwire::Rooms>(&r.0).ok())
            .and_then(|r| r.rooms)
            .unwrap_or_default();
        rooms
            .into_iter()
            .find(|r| r.id == room)
            .map(|r| (r.name, r.purpose))
            .unwrap_or_default()
    }

    /// Run 의 방을 확인하고 없으면 되살린다 (FR-RRM-4). Run 은 줄을 잡은 뒤에 읽는다 — 앞선 되살리기가 바꾼
    /// 방을 본다.
    pub(crate) fn fix_run_room(&self, run_id: &str) -> Result<RoomFix, RoomFixError> {
        let _one = self
            .tree_rooms
            .one
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        let st = self
            .runs()
            .ok_or(RoomFixError::Run(run::Error::UnknownRun))?;
        let rec = st
            .get(run_id)
            .ok_or(RoomFixError::Run(run::Error::UnknownRun))?;
        if rec.state != run::OPEN {
            return Err(RoomFixError::Run(run::Error::RunClosed));
        }
        if rec.chat_room.is_empty() {
            return Err(RoomFixError::Run(run::Error::InvalidArgument(
                "트리 방이 없는 Run 이다".to_owned(),
            )));
        }
        self.fix_tree_room(&rec.tree, &rec.chat_room)
            .map_err(RoomFixError::Daemon)
    }

    /// 지금 기록으로 규칙을 다시 만든다: 열린 트리 Run 의 조정자와 멤버 도구. 열린 Run 이 없으면 규칙을 닫는다.
    /// 열린 Run 의 방이 데몬에 없으면 되살린다. 부르는 쪽이 줄(`tree_rooms.one`)을 잡는다.
    fn fix_tree_room(&self, tree: &str, room: &str) -> Result<RoomFix, String> {
        let Some(d) = self.deps.chat_daemon.clone() else {
            return Err(chatwire::CODE_DAEMON_UNAVAILABLE.to_owned());
        };
        let Some(st) = self.runs() else {
            return Err(chatwire::CODE_DAEMON_UNAVAILABLE.to_owned());
        };
        if !d.chat_ready() {
            return Err(chatwire::CODE_DAEMON_UNAVAILABLE.to_owned());
        }
        let open = open_tree_runs(st, tree, room);
        match send_rule(d.as_ref(), room, &open) {
            Ok(()) => {
                remember_record(d.as_ref(), st, tree, room, &open);
                Ok(RoomFix::Kept(room.to_owned()))
            }
            Err(code) if code == NO_SUCH_ROOM && !open.is_empty() => {
                if restore_room(d.as_ref(), room, &open) {
                    self.tree_rooms.set_failure(tree, None);
                    infof!(None, "[run] 트리 방 되세움 tree={tree} room={room}");
                    return Ok(RoomFix::Restored(room.to_owned()));
                }
                let res = self.recreate_room(d.as_ref(), st, tree, room, &open);
                self.tree_rooms
                    .set_failure(tree, res.as_ref().err().cloned());
                if let Err(e) = &res {
                    errorf!(
                        None,
                        "[run] 트리 방 되살리기 실패 tree={tree} room={room}: {e}"
                    );
                    if let Some(rec) = open.first() {
                        self.broadcast_run_changed_only(rec);
                    }
                }
                res.map(RoomFix::Recreated)
            }
            Err(e) => {
                infof!(None, "[run] 트리 방 규칙 거절 room={room}: {e}");
                Err(e)
            }
        }
    }

    /// 같은 이름·목적의 새 방을 만들고, 트리의 열린 Run 들을 새 방으로 옮기고, 규칙을 새 방에 세운 뒤 알린다
    /// (FR-RRM-1·2). 새 방 id 를 돌려준다.
    fn recreate_room(
        &self,
        d: &dyn crate::ChatDaemon,
        st: &run::Store,
        tree: &str,
        room: &str,
        open: &[Record],
    ) -> Result<String, String> {
        let first = &open[0];
        let args = chatwire::CreateArgs {
            name: non_empty(&first.chat_room_name, tree),
            purpose: non_empty(&first.chat_room_purpose, &first.objective),
        };
        let res =
            call(d, chatwire::OP_CREATE, &args).map_err(|e| format!("방 만들기 거절: {e}"))?;
        let made: chatwire::RoomResult =
            json::unmarshal(&res.0).map_err(|e| format!("방 만들기 답을 읽지 못했다: {e}"))?;
        let new = made.room.id;
        let moved = st
            .retarget_room(tree, room, &new)
            .map_err(|e| format!("Run 기록을 바꾸지 못했다: {e}"))?;
        send_rule(d, &new, &moved).map_err(|e| format!("새 방 {new} 규칙 거절: {e}"))?;
        remember_record(d, st, tree, &new, &moved);
        infof!(None, "[run] 트리 방 되살림 tree={tree} {room} → {new}");
        self.announce_room(tree, room, &new, &moved);
        for rec in &moved {
            self.broadcast_run_changed_only(rec);
        }
        Ok(new)
    }

    /// 조정자·멤버 도구에 새 방을 알린다 (FR-RRM-2).
    fn announce_room(&self, tree: &str, old: &str, new: &str, moved: &[Record]) {
        let to: BTreeSet<&str> = moved
            .iter()
            .flat_map(|r| {
                std::iter::once(r.coordinator_tool_id.as_str())
                    .chain(r.members.iter().map(|m| m.tool_id.as_str()))
            })
            .filter(|t| !t.is_empty())
            .collect();
        let text = format!(
            "[트리 방 바뀜] 트리 {tree} 의 방을 잃어(데몬에 방이 없다) 새로 만들었다.\n옛 방: {old}\n새 방: {new}\n이제부터 트리 방은 {new} 다. chat_send 의 room 을 바꿔 쓴다."
        );
        for t in to {
            if let Err(e) =
                self.deliver_envelope(t, &agent_envelope(ENVELOPE_SERVER_SENDER, t, &text))
            {
                infof!(None, "[run] 트리 방 바뀜 알림 실패 to={t}: {e}");
            }
        }
    }
}

/// 수동 되살리기의 실패다.
pub(crate) enum RoomFixError {
    Run(run::Error),
    Daemon(String),
}

fn non_empty(v: &str, or: &str) -> String {
    if v.is_empty() { or } else { v }.to_owned()
}

fn open_tree_runs(st: &run::Store, tree: &str, room: &str) -> Vec<Record> {
    st.list()
        .into_iter()
        .filter(|r| r.state == run::OPEN && r.tree == tree && r.chat_room == room)
        .collect()
}

fn remember_record(
    d: &dyn crate::ChatDaemon,
    st: &run::Store,
    tree: &str,
    room: &str,
    open: &[Record],
) {
    if open.is_empty() || open.iter().all(|r| r.chat_room_record.is_some()) {
        return;
    }
    let Ok(raw) = call(
        d,
        chatwire::OP_RECORD,
        &chatwire::RoomArgs {
            room: room.to_owned(),
        },
    ) else {
        return;
    };
    let Ok(rr) = json::unmarshal::<chatwire::RoomRecord>(&raw.0) else {
        return;
    };
    if rr.b.0.is_empty() || rr.s.is_empty() {
        return;
    }
    let rec = run::RoomRecord {
        b: String::from_utf8_lossy(&rr.b.0).into_owned(),
        s: rr.s,
    };
    if let Err(e) = st.set_room_record(tree, room, &rec) {
        infof!(None, "[run] 트리 방 기록 저장 실패 room={room}: {e}");
    }
}

fn restore_room(d: &dyn crate::ChatDaemon, room: &str, open: &[Record]) -> bool {
    let Some(rec) = open.iter().find_map(|r| r.chat_room_record.clone()) else {
        return false;
    };
    let args = chatwire::RoomRecord {
        b: RawMessage(rec.b.into_bytes()),
        s: rec.s,
    };
    let Ok(raw) = call(d, chatwire::OP_ADOPT, &args) else {
        return false;
    };
    let same = json::unmarshal::<chatwire::RoomResult>(&raw.0).is_ok_and(|r| r.room.id == room);
    same && send_rule(d, room, open).is_ok()
}

/// 방의 규칙을 보낸다. 열린 Run 이 없으면 규칙을 닫는다. 실패는 데몬의 코드(또는 IPC 오류)다.
fn send_rule(d: &dyn crate::ChatDaemon, room: &str, open: &[Record]) -> Result<(), String> {
    let mut args = chatwire::TreeArgs {
        room: room.to_owned(),
        close: open.is_empty(),
        ..chatwire::TreeArgs::default()
    };
    if !args.close {
        let tools: BTreeSet<String> = open
            .iter()
            .flat_map(|r| {
                std::iter::once(r.coordinator_tool_id.clone())
                    .chain(r.members.iter().map(|m| m.tool_id.clone()))
            })
            .filter(|t| !t.is_empty())
            .collect();
        args.tools = Some(tools.into_iter().collect());
    }
    call(d, chatwire::OP_TREE, &args).map(|_| ())
}

/// 사람 참가자로 채팅 연산 하나를 부른다. 데몬의 거절은 `<code>`, IPC 실패는 그 문구다.
fn call<T: serde::Serialize>(
    d: &dyn crate::ChatDaemon,
    op: &str,
    args: &T,
) -> Result<RawMessage, String> {
    let raw = json::marshal(args).map_err(|e| e.to_string())?;
    let r = d.chat(ChatParams {
        op: op.to_owned(),
        args: RawMessage(raw),
    })?;
    match r.error {
        Some(e) => Err(e.code),
        None => Ok(r.result),
    }
}
