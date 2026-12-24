//! 데몬 교체의 채팅 인계 (PERF FR-CKP-3·5·6, D-73·D-74): 같은 세션 키로 다시 붙은 MCP 는 예전 참가자다.
//! 사람 참가자도 잇는다. 유예 안에 돌아오지 않은 참가자는 지운다.

use std::time::Duration;

use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatwire as chatwire;
use serde::Serialize;

use crate::Handover;
use crate::tests::*;

#[derive(Serialize)]
struct Empty {}

fn room_of_people(h: &Harness, room: &str) -> Option<Vec<String>> {
    let r = h
        .srv
        .user_call(chatwire::OP_STATE, &RawMessage::default())
        .unwrap();
    let st: chatwire::State = json::unmarshal(&r.0).unwrap();
    st.rooms
        .unwrap_or_default()
        .into_iter()
        .find(|x| x.id == room && x.joined)
        .map(|x| {
            x.people
                .unwrap_or_default()
                .into_iter()
                .map(|p| p.id)
                .collect()
        })
}

fn create(cl: &mut Client, name: &str) -> String {
    must_room(&cl.call(
        chatwire::OP_CREATE,
        &chatwire::CreateArgs {
            name: name.into(),
            purpose: "p".into(),
        },
    ))
    .id
}

/// 교체 전 노드: 사람과 에이전트 a(도구 t-a)가 a 의 방에 있다. 인계 값을 돌려준다.
fn before() -> (Handover, Harness, String, String, String) {
    let h = new_harness(|_| {});
    let me = h.srv.start_user();
    let (mut a, ha) = h.agent("s-a", "t-a", "a");
    let room = create(&mut a, "room");
    h.srv
        .user_call(
            chatwire::OP_JOIN,
            &RawMessage(format!(r#"{{"room":"{room}"}}"#).into_bytes()),
        )
        .unwrap();
    let ho: Handover = json::unmarshal(&json::marshal(&h.srv.handover()).unwrap()).unwrap();
    (ho, h, me.id, ha.id, room)
}

fn after(old: &Harness, ho: Handover, grace: Duration) -> Harness {
    new_harness_as(Some(old.id.clone()), Some(ho.chat), |o| {
        o.carry = Some(ho.sock);
        o.handover_grace = grace;
    })
}

#[test]
fn handover_keeps_user_agent_ids_and_rooms() {
    let (ho, h1, me, a, room) = before();
    let h2 = after(&h1, ho, Duration::from_secs(60));
    assert_eq!(h2.srv.start_user().id, me, "사람 참가자 id 가 바뀌었다");
    let people = room_of_people(&h2, &room).expect("사람이 방에 없다");
    assert!(
        people.contains(&a),
        "다시 붙기 전에도 a 는 방 명단에 있다: {people:?}"
    );

    let (mut a2, ha2) = h2.agent("s-a", "t-a", "a");
    assert_eq!(ha2.id, a, "같은 세션 키인데 새 참가자다");
    let rooms: chatwire::Rooms =
        json::unmarshal(&a2.call(chatwire::OP_ROOMS, &Empty {}).result.0).unwrap();
    assert!(
        rooms
            .rooms
            .unwrap_or_default()
            .iter()
            .any(|r| r.id == room && r.joined),
        "a 가 방을 잃었다"
    );
}

#[test]
fn other_session_does_not_take_handed_participant() {
    let (ho, h1, _me, a, _room) = before();
    let h2 = after(&h1, ho, Duration::from_secs(60));
    let (_b, hb) = h2.agent("s-other", "t-a", "a");
    assert_ne!(hb.id, a);
}

#[test]
fn handover_from_a_build_with_tree_rules_is_read() {
    let (ho, _h1, me, _a, room) = before();
    let now = String::from_utf8(json::marshal(&ho.sock).unwrap()).unwrap();
    assert!(!now.contains("trees"), "트리 규칙을 아직 넘긴다: {now}");
    let past = now.replacen('{', &format!(r#"{{"trees":{{"{room}":["t-a","t-m"]}},"#), 1);
    let old: crate::SockCarry = json::unmarshal(past.as_bytes()).unwrap();
    assert_eq!(old, ho.sock);
    assert_eq!(old.user, me);
}

#[test]
fn unclaimed_participant_goes_after_grace() {
    let (ho, h1, _me, a, room) = before();
    let h2 = after(&h1, ho, Duration::from_millis(200));
    eventually(
        "유예 뒤 돌아오지 않은 참가자를 지운다",
        || !h2.svc.online().participants.iter().any(|p| p.id == a),
    );
    assert!(
        room_of_people(&h2, &room).is_some_and(|p| !p.contains(&a)),
        "방 명단에 남았다"
    );
}
