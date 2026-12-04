use crate::tests::{eventually, link, must_code, new_test_node, rt};
use crate::*;

fn texts(v: &[Message]) -> Vec<String> {
    v.iter().map(|m| m.text.clone()).collect()
}

#[test]
fn history_reads_replica_for_every_kind() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pu = a.register("a/User", KIND_USER);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.join(&pu.id, &room.id).unwrap();
        a.send(&pa.id, &room.id, "from-agent").unwrap();
        a.send(&pu.id, &room.id, "from-user").unwrap();
        let h = a.history(&pu.id, &room.id).unwrap();
        assert_eq!(texts(&h), vec!["from-agent", "from-user"]);
        assert!(h.iter().all(|m| m.id.len() == 64));
        assert_eq!(h[1].from, pu.id);
        assert_eq!(h[1].from_kind, KIND_USER);
        assert_eq!(texts(&a.history(&pa.id, &room.id).unwrap()), texts(&h));
    });
}

#[test]
fn history_needs_membership() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pu = a.register("a/User", KIND_USER);
        let room = a.create(&pa.id, "r", "").unwrap();
        must_code(a.history(&pu.id, &room.id), CODE_NOT_IN_ROOM);
    });
}

#[test]
fn replica_dropped_when_last_local_part_leaves() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pb = a.register("a/y", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.join(&pb.id, &room.id).unwrap();
        a.send(&pa.id, &room.id, "x").unwrap();
        a.leave(&pa.id, &room.id).unwrap();
        assert_eq!(texts(&a.history(&pb.id, &room.id).unwrap()), vec!["x"]);
        a.leave(&pb.id, &room.id).unwrap();
        assert!(a.lock().replicas.is_empty());
    });
}

#[test]
fn history_holds_remote_messages() {
    rt().block_on(async {
        let (a, b) = (new_test_node("a"), new_test_node("b"));
        let _k = link(&a, &b);
        let pa = a.register("a/x", KIND_AGENT);
        let pb = b.register("b/User", KIND_USER);
        let room = a.create(&pa.id, "r", "").unwrap();
        eventually("B 가 방을 본다", || b.room_visible(&pb.id, &room.id)).await;
        b.join(&pb.id, &room.id).unwrap();
        eventually("A 가 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        a.send(&pa.id, &room.id, "원격").unwrap();
        eventually("B 가 받는다", || b.deliveries(&pb.id).len() == 1).await;
        let h = b.history(&pb.id, &room.id).unwrap();
        assert_eq!(texts(&h), vec!["원격"]);
        assert_eq!(h[0].id, b.deliveries(&pb.id)[0].id);
        assert_eq!(h[0].from_label, "a/x");
    });
}
