use std::collections::BTreeMap;

use otter_gocompat::json::{self, RawMessage};
use otter_shared_edgemesh::{Frame, Upper, sign_frame};

use crate::frame::{
    FRAME_LOG_HAVE, FRAME_LOG_NONE, FRAME_LOG_OPS, FRAME_LOG_WANT, LogHave, LogNone, LogOps,
    LogWant, OpBody,
};
use crate::tests::*;
use crate::*;

fn history_texts(n: &TestNode, pid: &str, room: &str) -> Vec<String> {
    n.history(pid, room)
        .map(|v| v.into_iter().map(|m| m.text).collect())
        .unwrap_or_default()
}

fn frames_of<T: serde::de::DeserializeOwned>(f: &FakePeer, t: &str) -> Vec<T> {
    f.got
        .lock()
        .unwrap()
        .iter()
        .filter(|fr| fr.t == t)
        .filter_map(|fr| json::unmarshal::<T>(&fr.b.0).ok())
        .collect()
}

fn plain<T: serde::Serialize>(t: &str, v: &T) -> Frame {
    Frame {
        t: t.into(),
        b: RawMessage(json::marshal(v).unwrap()),
        s: String::new(),
    }
}

#[test]
fn late_joiner_gets_history_without_delivery() {
    rt().block_on(async {
        let (a, b) = (new_test_node("a"), new_test_node("b"));
        let _k = link(&a, &b);
        let pa = a.register("a/x", KIND_AGENT);
        let pb = b.register("b/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.send(&pa.id, &room.id, "하나").unwrap();
        a.send(&pa.id, &room.id, "둘").unwrap();
        let marker = a.register("a/marker", KIND_AGENT);
        eventually("B 가 글 뒤의 상태를 받는다", || {
            b.online().participants.iter().any(|m| m.id == marker.id)
        })
        .await;
        eventually("B 가 방을 본다", || b.room_visible(&pb.id, &room.id)).await;
        b.join(&pb.id, &room.id).unwrap();
        eventually("B 가 지난 글을 받는다", || {
            history_texts(&b, &pb.id, &room.id) == ["하나", "둘"]
        })
        .await;
        never("지난 글을 참가자에게 넘긴다", || {
            !b.deliveries(&pb.id).is_empty()
        })
        .await;
    });
}

#[test]
fn reconnect_delivers_missed_messages() {
    rt().block_on(async {
        let (a, b) = (new_test_node("a"), new_test_node("b"));
        let cut = link(&a, &b);
        let pa = a.register("a/x", KIND_AGENT);
        let pb = b.register("b/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        eventually("B 가 방을 본다", || b.room_visible(&pb.id, &room.id)).await;
        b.join(&pb.id, &room.id).unwrap();
        eventually("A 가 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        cut.cancel();
        eventually("끊긴다", || !a.node_online(&b.fp())).await;
        a.send(&pa.id, &room.id, "갈라진 동안").unwrap();
        let _k = link(&a, &b);
        eventually("B 가 놓친 글을 받는다", || {
            b.deliveries(&pb.id).iter().any(|m| m.text == "갈라진 동안")
        })
        .await;
        assert_eq!(history_texts(&b, &pb.id, &room.id), ["갈라진 동안"]);
        never("두 번 넘긴다", || b.deliveries(&pb.id).len() > 1).await;
    });
}

#[test]
fn hole_is_requested_and_filled() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        let mut f = new_fake_peer(&a);
        let from = f.pid("fp1");
        let rec = a.record_of(&room);
        f.state(
            vec![part(from.clone(), "f/x", std::slice::from_ref(&room))],
            vec![rec],
            Some(&[a.fp()]),
        )
        .await;
        eventually("참가자를 본다", || a.first_room_members(&pa.id) == 2).await;
        let m0 = f.op(&room, &from, "0");
        let skipped = f
            .writer(&from)
            .write(&room, "1", &[], None, &[], now_ms())
            .unwrap();
        let m2 = f.op(&room, &from, "2");
        f.write(&m0).await;
        f.write(&m2).await;
        eventually("빈 자리를 요청한다", || {
            !frames_of::<LogWant>(&f, FRAME_LOG_WANT).is_empty()
        })
        .await;
        let w = frames_of::<LogWant>(&f, FRAME_LOG_WANT).remove(0);
        assert_eq!((w.room.as_str(), w.from, w.to), (room.as_str(), 1, 1));
        assert_eq!(
            (w.req.as_str(), w.node.as_str()),
            (a.fp().as_str(), f.fp().as_str())
        );
        f.write(&plain(
            FRAME_LOG_OPS,
            &LogOps {
                rid: w.rid,
                room: room.clone(),
                ops: vec![OpBody::of(&skipped)],
                more: false,
            },
        ))
        .await;
        eventually("빈 글을 넘긴다", || a.deliveries(&pa.id).len() == 3).await;
        let texts: Vec<String> = a.deliveries(&pa.id).into_iter().map(|m| m.text).collect();
        assert_eq!(texts, ["0", "2", "1"]);
        assert!(a.lock().replicas[&room].holes().is_empty());
    });
}

async fn join_fake(a: &TestNode, f: &mut FakePeer, via: &TestNode, room: &str) {
    let part = part(f.pid("fp1"), "f/x", &[room.to_string()]);
    f.state(vec![part], vec![a.record_of(room)], Some(&[via.fp()]))
        .await;
}

async fn write_with_hole(f: &mut FakePeer, room: &str) {
    let from = f.pid("fp1");
    let m0 = f.op(room, &from, "0");
    f.op(room, &from, "1");
    let m2 = f.op(room, &from, "2");
    f.write(&m0).await;
    f.write(&m2).await;
}

fn wants_hole(f: &FakePeer) -> bool {
    frames_of::<LogWant>(f, FRAME_LOG_WANT)
        .iter()
        .any(|w| (w.from, w.to) == (1, 1))
}

#[test]
fn hole_seen_before_link_opens_is_requested() {
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .max_blocking_threads(1)
        .build()
        .unwrap();
    rt.block_on(async {
        let (open, gate) = std::sync::mpsc::channel::<()>();
        tokio::task::spawn_blocking(move || gate.recv());
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        let mut f = new_fake_peer(&a);
        join_fake(&a, &mut f, &a, &room).await;
        write_with_hole(&mut f, &room).await;
        eventually("열리기 전에 글을 받는다", || {
            a.deliveries(&pa.id).len() == 2
        })
        .await;
        assert!(!a.node_online(&f.fp()) && !wants_hole(&f));
        drop(open);
        eventually("열린 뒤 빈 자리를 요청한다", || wants_hole(&f)).await;
    });
}

#[test]
fn hole_request_lost_with_link_is_repeated() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        let mut f = new_fake_peer(&a);
        join_fake(&a, &mut f, &a, &room).await;
        until_online_part(&a, &f.pid("fp1")).await;
        write_with_hole(&mut f, &room).await;
        eventually("빈 자리를 요청한다", || wants_hole(&f)).await;
        f.kill.cancel();
        eventually("끊긴다", || !a.node_online(&f.fp())).await;
        f.relink(&a);
        join_fake(&a, &mut f, &a, &room).await;
        eventually("다시 이어진 뒤 요청한다", || wants_hole(&f)).await;
    });
}

#[test]
fn hole_request_lost_two_hops_away_is_repeated() {
    rt().block_on(async {
        let (a, b) = (new_test_node("a"), new_test_node("b"));
        let _k = link(&a, &b);
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        let mut f = new_fake_peer(&b);
        join_fake(&a, &mut f, &b, &room).await;
        until_online_part(&a, &f.pid("fp1")).await;
        write_with_hole(&mut f, &room).await;
        eventually("빈 자리를 요청한다", || wants_hole(&f)).await;
        f.kill.cancel();
        eventually("끊긴다", || !a.node_online(&f.fp())).await;
        f.relink(&b);
        join_fake(&a, &mut f, &b, &room).await;
        eventually("다시 이어진 뒤 요청한다", || wants_hole(&f)).await;
    });
}

#[test]
fn repeated_topology_changes_keep_pending_bounded() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        let mut f = new_fake_peer(&a);
        join_fake(&a, &mut f, &a, &room).await;
        until_online_part(&a, &f.pid("fp1")).await;
        write_with_hole(&mut f, &room).await;
        eventually("빈 자리를 요청한다", || wants_hole(&f)).await;
        for _ in 0..20 {
            Upper::changed(&*a.svc);
        }
        assert!(a.lock().logs.pending_wants() <= 2);
    });
}

#[test]
fn catchup_crosses_two_hops() {
    rt().block_on(async {
        let (a, b, c) = (new_test_node("a"), new_test_node("b"), new_test_node("c"));
        let _k = [link(&a, &b), link(&b, &c)];
        let pa = a.register("a/x", KIND_AGENT);
        let pc = c.register("c/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.send(&pa.id, &room.id, "멀리 지난 글").unwrap();
        eventually("C 가 방을 본다", || c.room_visible(&pc.id, &room.id)).await;
        c.join(&pc.id, &room.id).unwrap();
        eventually("C 가 지난 글을 받는다", || {
            history_texts(&c, &pc.id, &room.id) == ["멀리 지난 글"]
        })
        .await;
    });
}

#[test]
fn have_needs_member_in_room() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        a.send(&pa.id, &room, "비밀").unwrap();
        let mut f = new_fake_peer(&a);
        f.state(vec![], vec![], Some(&[a.fp()])).await;
        eventually("가짜 노드가 보인다", || a.node_online(&f.fp())).await;
        let have = |rid: &str, f: &FakePeer| {
            sign_frame(
                &f.id,
                FRAME_LOG_HAVE,
                &LogHave {
                    rid: rid.into(),
                    room: room.clone(),
                    req: f.fp(),
                    node: a.fp(),
                    heights: BTreeMap::new(),
                },
            )
            .unwrap()
        };
        let fr = have("r1", &f);
        f.write(&fr).await;
        eventually("거절한다", || {
            frames_of::<LogNone>(&f, FRAME_LOG_NONE)
                .iter()
                .any(|n| n.rid == "r1")
        })
        .await;
        assert!(frames_of::<LogOps>(&f, FRAME_LOG_OPS).is_empty());
        let from = f.pid("fp1");
        let rec = a.record_of(&room);
        f.state(
            vec![part(from, "f/x", std::slice::from_ref(&room))],
            vec![rec],
            Some(&[a.fp()]),
        )
        .await;
        eventually("참가자를 본다", || a.first_room_members(&pa.id) == 2).await;
        let fr = have("r2", &f);
        f.write(&fr).await;
        eventually("글을 준다", || {
            frames_of::<LogOps>(&f, FRAME_LOG_OPS)
                .iter()
                .any(|o| o.rid == "r2" && o.ops.len() == 1 && !o.more)
        })
        .await;
    });
}
