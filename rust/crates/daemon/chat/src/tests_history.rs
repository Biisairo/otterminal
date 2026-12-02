//! UNSLOP2_SRS 묶음 X4 — 사람 참가자 몫의 지난 글 (FR-UN2-X4-1·2, D-UN2-8).

use std::collections::VecDeque;

use crate::tests::{eventually, must_code, new_test_node, rt};
use crate::*;

fn msg(text: &str) -> Message {
    Message {
        id: String::new(),
        room: String::new(),
        room_kind: String::new(),
        room_name: String::new(),
        room_purpose: String::new(),
        from: String::new(),
        from_label: String::new(),
        from_kind: String::new(),
        node: String::new(),
        text: text.into(),
        at: time::OffsetDateTime::UNIX_EPOCH,
        epoch: 0,
        seq: 0,
        call: Vec::new(),
        called: false,
        images: Vec::new(),
    }
}

fn texts(v: &[Message]) -> Vec<String> {
    v.iter().map(|m| m.text.clone()).collect()
}

#[test]
fn user_history_keeps_received_and_own_messages() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pu = a.register("a/User", KIND_USER);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.join(&pu.id, &room.id).unwrap();
        a.send(&pa.id, &room.id, "from-agent").unwrap();
        eventually("사람이 받는다", || a.deliveries(&pu.id).len() == 1).await;
        a.send(&pu.id, &room.id, "from-user").unwrap();
        let h = a.history(&pu.id, &room.id).unwrap();
        assert_eq!(texts(&h), vec!["from-agent", "from-user"]);
        assert!(h.iter().all(|m| !m.id.is_empty()));
        assert_eq!(h[1].from, pu.id);
    });
}

#[test]
fn agent_messages_are_not_kept_for_agents() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pb = a.register("a/y", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        a.join(&pb.id, &room.id).unwrap();
        a.send(&pa.id, &room.id, "hi").unwrap();
        eventually("받는다", || a.deliveries(&pb.id).len() == 1).await;
        assert!(a.history(&pb.id, &room.id).unwrap().is_empty());
    });
}

#[test]
fn history_needs_membership_and_leave_clears_it() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pu = a.register("a/User", KIND_USER);
        let room = a.create(&pa.id, "r", "").unwrap();
        must_code(a.history(&pu.id, &room.id), CODE_NOT_IN_ROOM);
        a.join(&pu.id, &room.id).unwrap();
        a.send(&pu.id, &room.id, "mine").unwrap();
        a.leave(&pu.id, &room.id).unwrap();
        must_code(a.history(&pu.id, &room.id), CODE_NOT_IN_ROOM);
        a.join(&pu.id, &room.id).unwrap();
        assert!(a.history(&pu.id, &room.id).unwrap().is_empty());
    });
}

#[test]
fn history_log_is_capped() {
    let mut q = VecDeque::new();
    for i in 0..(USER_LOG_MAX + 5) {
        push_user_log(&mut q, msg(&i.to_string()));
    }
    assert_eq!(q.len(), USER_LOG_MAX);
    assert_eq!(q.front().map(|m| m.text.clone()), Some("5".to_string()));
}
