//! 데몬 교체의 채팅 인계 (PERF FR-CKP-1·2, D-72). 내보낸 값으로 다시 세운 채팅은 방·참가자·알림
//! 단계·순번을 잇는다.

use otter_gocompat::json;

use crate::tests::new_identity;
use crate::*;

fn round_trip(c: &Carry) -> Carry {
    json::unmarshal(&json::marshal(c).unwrap()).unwrap()
}

#[test]
fn carry_keeps_rooms_parts_notify_and_order() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    let u = s1.register("n/User", KIND_USER);
    let room = s1.create(&a.id, "tree", "purpose").unwrap();
    s1.join(&u.id, &room.id).unwrap();
    s1.set_notify(&a.id, &room.id, NOTIFY_ALL).unwrap();
    s1.send(&a.id, &room.id, "before").unwrap();
    let carry = round_trip(&s1.export());
    s1.close();

    let mut o = Options::new(id);
    o.carry = Some(carry.clone());
    let s2 = Service::new(o);
    let r = s2.rooms(&a.id);
    assert_eq!(r.len(), 1, "{r:?}");
    assert_eq!(
        (r[0].id.as_str(), r[0].joined, r[0].notify.as_str()),
        (room.id.as_str(), true, NOTIFY_ALL)
    );
    assert_eq!(r[0].members.len(), 2, "{r:?}");
    assert!(s2.rooms(&u.id).iter().any(|x| x.id == room.id && x.joined));
    let after = s2.export();
    assert_eq!(after.epoch, carry.epoch, "epoch 를 새로 만들었다");
    assert!(after.seq > carry.seq, "상태 순번이 뒤로 갔다");
    s2.send(&a.id, &room.id, "after").unwrap();
}

#[test]
fn carry_skips_tampered_room_record() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    s1.create(&a.id, "tree", "purpose").unwrap();
    let mut carry = round_trip(&s1.export());
    for r in &mut carry.rooms {
        r.s = "00".repeat(32);
    }
    let mut o = Options::new(id);
    o.carry = Some(carry);
    let s2 = Service::new(o);
    assert!(
        s2.rooms(&a.id).iter().all(|r| !r.joined),
        "서명이 깨진 방을 되살렸다"
    );
    assert!(s2.export().rooms.is_empty());
}

#[test]
fn carried_room_goes_when_last_carried_part_leaves() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    s1.create(&a.id, "tree", "purpose").unwrap();
    let mut o = Options::new(id);
    o.carry = Some(round_trip(&s1.export()));
    let s2 = Service::new(o);
    assert_eq!(s2.export().rooms.len(), 1);
    s2.unregister(&a.id);
    assert!(s2.export().rooms.is_empty(), "아무도 없는 방이 남았다");
}

#[test]
fn carry_keeps_author_key_and_replica() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    let room = s1.create(&a.id, "tree", "").unwrap();
    s1.send(&a.id, &room.id, "before").unwrap();
    let key = s1.lock().parts[&a.id]
        .writer
        .as_ref()
        .unwrap()
        .public()
        .to_hex();
    let carry = round_trip(&s1.export());
    s1.close();

    let mut o = Options::new(id);
    o.carry = Some(carry);
    let s2 = Service::new(o);
    assert_eq!(
        s2.lock().parts[&a.id]
            .writer
            .as_ref()
            .unwrap()
            .public()
            .to_hex(),
        key
    );
    s2.send(&a.id, &room.id, "after").unwrap();
    let h = s2.history(&a.id, &room.id).unwrap();
    let texts: Vec<&str> = h.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(texts, ["before", "after"]);
    let st = s2.lock();
    let rep = &st.replicas[&room.id];
    assert!(rep.forked().is_empty());
    assert!(rep.missing().is_empty());
}

#[test]
fn carry_drops_tampered_ops() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    let room = s1.create(&a.id, "tree", "").unwrap();
    s1.send(&a.id, &room.id, "before").unwrap();
    let mut carry = round_trip(&s1.export());
    for r in &mut carry.replicas {
        for op in &mut r.ops {
            op.p = "dGFtcGVyZWQ=".into();
        }
    }
    let mut o = Options::new(id);
    o.carry = Some(carry);
    let s2 = Service::new(o);
    assert!(s2.history(&a.id, &room.id).unwrap().is_empty());
}

#[test]
fn carry_keeps_names_of_gone_authors() {
    let (id, _dir) = new_identity();
    let s1 = Service::new(Options::new(id.clone()));
    let a = s1.register("n/a", KIND_AGENT);
    let u = s1.register("n/User", KIND_USER);
    let room = s1.create(&a.id, "tree", "").unwrap();
    s1.join(&u.id, &room.id).unwrap();
    s1.send(&a.id, &room.id, "before").unwrap();
    s1.unregister(&a.id);
    let carry = round_trip(&s1.export());
    s1.close();

    let mut o = Options::new(id);
    o.carry = Some(carry);
    let s2 = Service::new(o);
    let h = s2.history(&u.id, &room.id).unwrap();
    assert_eq!(h[0].from_label, "n/a");
    assert_eq!(h[0].from_kind, KIND_AGENT);
}

#[test]
fn carry_without_names_still_opens() {
    let old: Carry =
        json::unmarshal(br#"{"epoch":1,"seq":2,"parts":[],"rooms":[],"replicas":[]}"#).unwrap();
    assert_eq!((old.epoch, old.seq), (1, 2));
    assert!(old.names.is_empty());
}
