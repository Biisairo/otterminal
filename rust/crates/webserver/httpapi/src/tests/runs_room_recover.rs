//! PERF FR-RRM-1~5 (D-75~D-77): 트리 Run 이 잃은 방을 되살린다.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatwire as chatwire;
use otter_shared_toolipc::{ChatParams, ChatResult};
use serde_json::Value;

use super::golden_554::{RunEnv, run_env};
use super::support::*;
use crate::ChatDaemon;

/// 방을 기억하는 가짜 데몬이다. 없는 방의 규칙은 `no_such_room` 으로 거절한다.
#[derive(Default)]
struct RoomDaemon {
    rooms: Mutex<Vec<chatwire::Room>>,
    ops: Mutex<Vec<ChatParams>>,
    refuse_create: AtomicBool,
    records: AtomicBool,
}

impl RoomDaemon {
    fn with_room(id: &str, name: &str, purpose: &str) -> Arc<Self> {
        let d = Arc::new(Self::default());
        d.rooms.lock().unwrap().push(room(id, name, purpose));
        d
    }

    fn lose(&self, id: &str) {
        self.rooms.lock().unwrap().retain(|r| r.id != id);
    }

    fn ops(&self, op: &str) -> Vec<ChatParams> {
        self.ops
            .lock()
            .unwrap()
            .iter()
            .filter(|p| p.op == op)
            .cloned()
            .collect()
    }

    fn last_tree(&self) -> Option<chatwire::TreeArgs> {
        self.ops(chatwire::OP_TREE)
            .last()
            .map(|p| json::unmarshal(&p.args.0).unwrap())
    }
}

fn room(id: &str, name: &str, purpose: &str) -> chatwire::Room {
    chatwire::Room {
        id: id.to_owned(),
        kind: "group".to_owned(),
        name: name.to_owned(),
        purpose: purpose.to_owned(),
        ..chatwire::Room::default()
    }
}

fn ok_result<T: serde::Serialize>(v: &T) -> ChatResult {
    ChatResult {
        result: RawMessage(json::marshal(v).unwrap()),
        ..ChatResult::default()
    }
}

fn err_result(code: &str) -> ChatResult {
    ChatResult {
        error: Some(chatwire::Error {
            code: code.to_owned(),
            message: code.to_owned(),
        }),
        ..ChatResult::default()
    }
}

impl ChatDaemon for RoomDaemon {
    fn chat_ready(&self) -> bool {
        true
    }

    fn chat(&self, p: ChatParams) -> Result<ChatResult, String> {
        self.ops.lock().unwrap().push(p.clone());
        let mut rooms = self.rooms.lock().unwrap();
        Ok(match p.op.as_str() {
            chatwire::OP_TREE => {
                let a: chatwire::TreeArgs = json::unmarshal(&p.args.0).unwrap();
                if !a.close && !rooms.iter().any(|r| r.id == a.room) {
                    err_result("no_such_room")
                } else {
                    ok_result(&chatwire::Ok { ok: true })
                }
            }
            chatwire::OP_CREATE => {
                if self.refuse_create.load(Ordering::SeqCst) {
                    return Ok(err_result("rate_limited"));
                }
                let a: chatwire::CreateArgs = json::unmarshal(&p.args.0).unwrap();
                let r = room(&format!("room-{}", rooms.len() + 2), &a.name, &a.purpose);
                rooms.push(r.clone());
                ok_result(&chatwire::RoomResult {
                    room: r,
                    ..Default::default()
                })
            }
            chatwire::OP_RECORD if self.records.load(Ordering::SeqCst) => {
                let a: chatwire::RoomArgs = json::unmarshal(&p.args.0).unwrap();
                if !rooms.iter().any(|r| r.id == a.room) {
                    return Ok(err_result("no_such_room"));
                }
                ok_result(&chatwire::RoomRecord {
                    b: RawMessage(format!(r#"{{"id":"{}"}}"#, a.room).into_bytes()),
                    s: "sig".to_owned(),
                })
            }
            chatwire::OP_ADOPT => {
                let a: chatwire::RoomRecord = json::unmarshal(&p.args.0).unwrap();
                let b: Value = serde_json::from_slice(&a.b.0).unwrap();
                let r = room(b["id"].as_str().unwrap(), "트리", "목적");
                if !rooms.iter().any(|x| x.id == r.id) {
                    rooms.push(r.clone());
                }
                ok_result(&chatwire::RoomResult {
                    room: r,
                    ..Default::default()
                })
            }
            chatwire::OP_ROOMS => ok_result(&chatwire::Rooms {
                rooms: Some(rooms.clone()),
            }),
            _ => ok_result(&chatwire::Ok { ok: true }),
        })
    }
}

async fn post(env: &RunEnv, target: &str, body: &str) -> (u16, Value) {
    let r = call(
        &env.srv,
        "POST",
        target,
        &[("Content-Type", "application/json")],
        body,
        LOCAL,
    )
    .await;
    (
        r.status,
        serde_json::from_str(&r.body).unwrap_or(Value::Null),
    )
}

async fn run_view(env: &RunEnv, id: &str) -> Value {
    let r = get(&env.srv, &format!("/api/runs?id={id}")).await;
    serde_json::from_str(&r.body).unwrap()
}

async fn eventually(what: &str, mut cond: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(3);
    while Instant::now() < deadline {
        if cond() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    panic!("{what}: 시간 초과");
}

/// 방 room-1(이름 "트리", 목적 "목적")에 조정자 tool-a 와 멤버 tool-b 가 든 트리 Run 을 연다.
async fn tree_run(d: &Arc<RoomDaemon>) -> (RunEnv, String, String) {
    let d2: Arc<dyn ChatDaemon> = d.clone();
    let env = run_env(true, move |deps| deps.chat_daemon = Some(d2));
    let (code, out) = post(
        &env,
        "/api/runs",
        &format!(
            r#"{{"objective":"o","projection":"dedicated-window","windowId":"win-1","toolId":"tool-a","tree":"perf:2","issueDir":{},"chatRoom":"room-1"}}"#,
            jq(&issue_dir())
        ),
    )
    .await;
    assert_eq!(code, 200, "{out}");
    assert_eq!(
        (&out["chatRoomName"], &out["chatRoomPurpose"]),
        (&Value::from("트리"), &Value::from("목적")),
        "방을 열 때 데몬에서 이름·목적을 읽어 둔다 (D-76)"
    );
    let run_id = out["id"].as_str().unwrap().to_owned();
    let (code, out) = post(
        &env,
        "/api/runs/members",
        &format!(r#"{{"runId":"{run_id}","role":"perf:2","agent":"claude","id":"tab-b","assign":{{"issue":"2"}}}}"#),
    )
    .await;
    assert_eq!(code, 200, "{out}");
    let member = out["id"].as_str().unwrap().to_owned();
    eventually("멤버까지 든 규칙", || {
        d.last_tree()
            .is_some_and(|a| a.room == "room-1" && a.tools.unwrap_or_default().len() == 2)
    })
    .await;
    (env, run_id, member)
}

/// FR-RRM-1~3: 데몬에 다시 붙었을 때 방이 없으면 같은 이름·목적으로 되살리고, Run 의 방을 바꾸고, 규칙을 새 방에
/// 세우고, 조정자·멤버에게 옛 방·새 방을 알린다. 그 뒤의 프리앰블은 새 방을 싣는다.
#[tokio::test(flavor = "multi_thread")]
async fn lost_room_is_recreated_on_resync() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    let (env, run_id, member) = tree_run(&d).await;
    env.io.pastes.lock().unwrap().clear();
    d.lose("room-1");
    env.srv.chat_resync();
    eventually("새 방에 규칙", || {
        d.last_tree().is_some_and(|a| {
            let t = a.tools.unwrap_or_default();
            a.room == "room-2"
                && !a.close
                && t.contains(&"tool-a".to_owned())
                && t.contains(&"tool-b".to_owned())
        })
    })
    .await;
    let created = d.ops(chatwire::OP_CREATE);
    assert_eq!(created.len(), 1);
    let a: chatwire::CreateArgs = json::unmarshal(&created[0].args.0).unwrap();
    assert_eq!((&*a.name, &*a.purpose), ("트리", "목적"));
    assert_eq!(run_view(&env, &run_id).await["chatRoom"], "room-2");
    eventually("조정자·멤버에게 알림", || {
        let p = env.io.pastes.lock().unwrap();
        ["tool-a", "tool-b"].iter().all(|t| {
            p.iter()
                .any(|(to, _, text)| to == t && text.contains("room-1") && text.contains("room-2"))
        })
    })
    .await;
    let r = get(&env.srv, &format!("/api/runs/preamble?member={member}")).await;
    assert!(r.body.contains("트리 방: room-2"), "{}", r.body);
}

/// FR-RRM-4: 수동 API. 방이 살아 있으면 새로 만들지 않고 그렇다고 답한다. 잃었으면 되살린다.
#[tokio::test(flavor = "multi_thread")]
async fn manual_recreate() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    let (env, run_id, _) = tree_run(&d).await;
    let body = format!(r#"{{"runId":"{run_id}"}}"#);
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 200, "{out}");
    assert_eq!(
        (&out["recreated"], &out["chatRoom"]),
        (&Value::from(false), &Value::from("room-1"))
    );
    assert!(d.ops(chatwire::OP_CREATE).is_empty());

    d.lose("room-1");
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 200, "{out}");
    assert_eq!(
        (&out["recreated"], &out["chatRoom"]),
        (&Value::from(true), &Value::from("room-2"))
    );
    assert_eq!(d.ops(chatwire::OP_CREATE).len(), 1);

    let (code, out) = post(&env, "/api/runs/room", r#"{"runId":"nope"}"#).await;
    assert_eq!(code, 404, "{out}");
}

/// FR-RRM-5: 되살리기에 실패하면 Run 응답에 roomError 가 남고, 다음 성공에서 지워진다.
#[tokio::test(flavor = "multi_thread")]
async fn failed_recreate_shows_on_run() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    let (env, run_id, _) = tree_run(&d).await;
    d.refuse_create.store(true, Ordering::SeqCst);
    d.lose("room-1");
    let body = format!(r#"{{"runId":"{run_id}"}}"#);
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 502, "{out}");
    let v = run_view(&env, &run_id).await;
    assert!(
        v["roomError"]
            .as_str()
            .is_some_and(|e| e.contains("rate_limited")),
        "{v}"
    );
    assert_eq!(v["chatRoom"], "room-1");
    let g = get(&env.srv, &format!("/api/runs/{run_id}/graph")).await;
    let g: Value = serde_json::from_str(&g.body).unwrap();
    assert!(
        g["roomError"]
            .as_str()
            .is_some_and(|e| e.contains("rate_limited")),
        "{g}"
    );

    d.refuse_create.store(false, Ordering::SeqCst);
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 200, "{out}");
    let v = run_view(&env, &run_id).await;
    assert!(v.get("roomError").is_none(), "{v}");
}

/// FR-RRM-5: 같은 트리의 되살리기는 동시에 하나다 — 겹친 계기가 방을 둘 만들지 않는다.
#[tokio::test(flavor = "multi_thread")]
async fn one_recovery_at_a_time() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    let (env, run_id, _) = tree_run(&d).await;
    d.lose("room-1");
    env.srv.chat_resync();
    env.srv.chat_resync();
    let body = format!(r#"{{"runId":"{run_id}"}}"#);
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 200, "{out}");
    eventually("새 방에 규칙", || {
        d.last_tree().is_some_and(|a| a.room == "room-2")
    })
    .await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(d.ops(chatwire::OP_CREATE).len(), 1);
}

#[tokio::test(flavor = "multi_thread")]
async fn lost_room_is_restored_with_same_id() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    d.records.store(true, Ordering::SeqCst);
    let (env, run_id, _) = tree_run(&d).await;
    let mut has_record = false;
    for _ in 0..600 {
        if run_view(&env, &run_id).await["chatRoomRecord"]["s"] == "sig" {
            has_record = true;
            break;
        }
        tokio::time::sleep(Duration::from_millis(5)).await;
    }
    assert!(has_record, "{}", run_view(&env, &run_id).await);
    env.io.pastes.lock().unwrap().clear();
    d.lose("room-1");
    env.srv.chat_resync();
    eventually("같은 방에 규칙", || {
        d.ops(chatwire::OP_ADOPT).len() == 1
            && d.last_tree()
                .is_some_and(|a| a.room == "room-1" && !a.close)
    })
    .await;
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert!(d.ops(chatwire::OP_CREATE).is_empty(), "새 방을 만들었다");
    assert_eq!(run_view(&env, &run_id).await["chatRoom"], "room-1");
    assert!(
        env.io.pastes.lock().unwrap().is_empty(),
        "방이 같은데 알렸다"
    );

    d.lose("room-1");
    let body = format!(r#"{{"runId":"{run_id}"}}"#);
    let (code, out) = post(&env, "/api/runs/room", &body).await;
    assert_eq!(code, 200, "{out}");
    assert_eq!(
        (&out["chatRoom"], &out["recreated"], &out["restored"]),
        (
            &Value::from("room-1"),
            &Value::from(false),
            &Value::from(true)
        )
    );

    let (code, out) = post(
        &env,
        "/api/runs/close",
        &format!(r#"{{"runId":"{run_id}","force":true}}"#),
    )
    .await;
    assert_eq!(code, 200, "{out}");
    let closed = env.srv.runs().unwrap().get(&run_id);
    assert!(
        closed.is_none_or(|r| r.chat_room_record.is_none()),
        "닫아도 기록이 남았다"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn without_record_falls_back_to_new_room() {
    let d = RoomDaemon::with_room("room-1", "트리", "목적");
    let (env, run_id, _) = tree_run(&d).await;
    assert!(
        run_view(&env, &run_id)
            .await
            .get("chatRoomRecord")
            .is_none()
    );
    d.lose("room-1");
    env.srv.chat_resync();
    eventually("새 방에 규칙", || {
        d.last_tree().is_some_and(|a| a.room == "room-2")
    })
    .await;
    assert!(d.ops(chatwire::OP_ADOPT).is_empty());
}
