use otter_daemon_chatlog::{Writer, WriterCarry};

use crate::frame::{FRAME_OP, StatePart};
use crate::tests::*;
use crate::*;

fn replica_len(n: &TestNode, room: &str) -> Option<usize> {
    n.lock().replicas.get(room).map(|r| r.len())
}

fn forked(n: &TestNode, room: &str, pid: &str) -> bool {
    n.lock()
        .replicas
        .get(room)
        .is_some_and(|r| r.forked().contains(pid))
}

struct Fixture {
    a: TestNode,
    f: FakePeer,
    pa: Participant,
    room: String,
    from: String,
}

async fn fixture(f_part: impl FnOnce(&mut FakePeer, String, &str) -> StatePart) -> Fixture {
    let a = new_test_node("a");
    let pa = a.register("a/x", KIND_AGENT);
    let room = a.create(&pa.id, "r", "").unwrap().id;
    let mut f = new_fake_peer(&a);
    let from = f.pid("fp1");
    let p = f_part(&mut f, from.clone(), &room);
    let rec = a.record_of(&room);
    f.state(vec![p], vec![rec], Some(&[a.fp()])).await;
    Fixture {
        a,
        f,
        pa,
        room,
        from,
    }
}

fn member(id: String, room: &str) -> StatePart {
    part(id, "f/x", &[room.to_string()])
}

async fn joined(x: &Fixture) {
    eventually("A 가 가짜 참가자를 본다", || {
        x.a.first_room_members(&x.pa.id) == 2
    })
    .await;
}

#[test]
fn send_writes_signed_op_to_links_and_replica() {
    rt().block_on(async {
        let mut x = fixture(|_, id, room| member(id, room)).await;
        joined(&x).await;
        let before = now_ms();
        x.a.send(&x.pa.id, &x.room, "안녕").unwrap();
        assert_eq!(replica_len(&x.a, &x.room), Some(1));
        eventually("가짜 노드가 op 를 받는다", || {
            x.f.got.lock().unwrap().iter().any(|fr| fr.t == FRAME_OP)
        })
        .await;
        let h = x.a.history(&x.pa.id, &x.room).unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(h[0].id.len(), 64);
        assert!(h[0].reply.is_none());
        let at = i64::try_from(h[0].at.unix_timestamp_nanos() / 1_000_000).unwrap();
        assert!(at >= before && at <= now_ms());
        let fr = x.f.op(&x.room, &x.from, "답");
        x.f.write(&fr).await;
        eventually("A 가 받는다", || x.a.deliveries(&x.pa.id).len() == 1).await;
        let m = &x.a.deliveries(&x.pa.id)[0];
        assert_eq!((m.text.as_str(), m.from.as_str()), ("답", x.from.as_str()));
        assert_eq!(m.node, x.f.fp());
        assert_eq!(replica_len(&x.a, &x.room), Some(2));
    });
}

/// CHAT_COLLAB_SRS FR-CCB-54 (TC-CCB-13): send 는 사본에 들어간 그 글을 돌려준다.
#[test]
fn send_returns_stored_message() {
    rt().block_on(async {
        let x = fixture(|_, id, room| member(id, room)).await;
        joined(&x).await;
        let m =
            x.a.send_full(&x.pa.id, &x.room, "안녕", &[], &[], None)
                .unwrap();
        let h = x.a.history(&x.pa.id, &x.room).unwrap();
        assert_eq!(h.len(), 1);
        assert_eq!(m.id, h[0].id);
        assert_eq!(
            (m.text.as_str(), m.from.as_str(), m.room.as_str()),
            ("안녕", x.pa.id.as_str(), x.room.as_str())
        );
    });
}

#[test]
fn op_with_mismatched_key_dropped() {
    rt().block_on(async {
        let mut x = fixture(|_, id, room| StatePart {
            key: "ab".repeat(32),
            ..member(id, room)
        })
        .await;
        joined(&x).await;
        let fr = x.f.op(&x.room, &x.from, "키 다름");
        x.f.write(&fr).await;
        never("키가 다른 글이 온다", || {
            !x.a.deliveries(&x.pa.id).is_empty()
        })
        .await;
    });
}

#[test]
fn op_with_foreign_cert_dropped() {
    rt().block_on(async {
        let (other, _d) = new_identity();
        let mut w = None;
        let mut x = fixture(|_, id, room| {
            let ww = Writer::generate(&other, &id).unwrap();
            let key = ww.public().to_hex();
            w = Some(ww);
            StatePart {
                key,
                ..member(id, room)
            }
        })
        .await;
        joined(&x).await;
        let fr = op_of(w.as_mut().unwrap(), &x.room, "남의 보증서", &[], &[]);
        x.f.write(&fr).await;
        never("보증서가 틀린 글이 온다", || {
            !x.a.deliveries(&x.pa.id).is_empty()
        })
        .await;
    });
}

#[test]
fn op_from_part_outside_room_dropped() {
    rt().block_on(async {
        let mut x = fixture(|_, id, _| part(id, "f/x", &[])).await;
        eventually("가짜 참가자가 보인다", || {
            x.a.online().participants.len() == 2
        })
        .await;
        let fr = x.f.op(&x.room, &x.from, "방 밖");
        x.f.write(&fr).await;
        never("방 밖 참가자의 글이 온다", || {
            !x.a.deliveries(&x.pa.id).is_empty()
        })
        .await;
    });
}

#[test]
fn op_from_other_chat_version_dropped() {
    rt().block_on(async {
        let mut x = fixture(|f, id, room| {
            f.chat = 0;
            member(id, room)
        })
        .await;
        joined(&x).await;
        let fr = x.f.op(&x.room, &x.from, "옛 판");
        x.f.write(&fr).await;
        never("판이 다른 노드의 글이 온다", || {
            !x.a.deliveries(&x.pa.id).is_empty()
        })
        .await;
    });
}

#[test]
fn fork_rejected_and_marked() {
    rt().block_on(async {
        let mut x = fixture(|_, id, room| member(id, room)).await;
        joined(&x).await;
        let secret = x.f.writer(&x.from).export().secret;
        let mut twin = Writer::restore(
            &x.f.id,
            &x.from,
            &WriterCarry {
                secret,
                heads: Vec::new(),
            },
        )
        .unwrap();
        let first = x.f.op(&x.room, &x.from, "처음");
        x.f.write(&first).await;
        eventually("처음 글이 온다", || {
            x.a.deliveries(&x.pa.id).len() == 1
        })
        .await;
        let second = op_of(&mut twin, &x.room, "갈라진 글", &[], &[]);
        x.f.write(&second).await;
        let (room, from) = (x.room.clone(), x.from.clone());
        eventually("포크를 기록한다", || forked(&x.a, &room, &from)).await;
        never("갈라진 글이 온다", || {
            x.a.deliveries(&x.pa.id).len() > 1
        })
        .await;
    });
}

#[test]
fn op_relayed_over_two_hops() {
    rt().block_on(async {
        let (a, b, c) = (new_test_node("a"), new_test_node("b"), new_test_node("c"));
        let _k = [link(&a, &b), link(&b, &c)];
        let pa = a.register("a/x", KIND_AGENT);
        let pc = c.register("c/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        eventually("C 가 방을 본다", || c.room_visible(&pc.id, &room.id)).await;
        c.join(&pc.id, &room.id).unwrap();
        eventually("A 가 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        a.send(&pa.id, &room.id, "멀리").unwrap();
        eventually("C 가 받는다", || c.deliveries(&pc.id).len() == 1).await;
        assert_eq!(replica_len(&c, &room.id), Some(1));
        assert_eq!(replica_len(&b, &room.id), None);
        never("되돌아온 글을 다시 넘긴다", || {
            c.deliveries(&pc.id).len() > 1
        })
        .await;
    });
}

#[test]
fn replica_follows_room_records() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        assert_eq!(replica_len(&a, &room.id), Some(0));
        a.unregister(&pa.id);
        assert_eq!(replica_len(&a, &room.id), None);
    });
}

#[test]
fn send_without_room_member_rejected_before_writing() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        must_code(a.send(&pa.id, &room.id, ""), CODE_BAD_REQUEST);
        assert_eq!(replica_len(&a, &room.id), Some(0));
        a.send(&pa.id, &room.id, "ok").unwrap();
        let st = a.lock();
        assert!(st.replicas[&room.id].missing().is_empty());
    });
}
