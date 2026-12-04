use std::collections::{BTreeMap, HashMap};

use otter_shared_edge::{Identity, load_or_create_identity};
use tempfile::TempDir;

use crate::*;

fn node() -> (Identity, TempDir) {
    let dir = TempDir::new().unwrap();
    let id = load_or_create_identity(dir.path()).unwrap();
    (id, dir)
}

fn pid(id: &Identity, n: u8) -> String {
    format!("{}-{:032x}", id.fingerprint, n)
}

struct W {
    w: Writer,
    pid: String,
}

fn writer(id: &Identity, n: u8) -> W {
    let pid = pid(id, n);
    W {
        w: Writer::generate(id, &pid).unwrap(),
        pid,
    }
}

impl W {
    fn say(&mut self, room: &str, text: &str) -> Raw {
        self.w.write(room, text, &[], None, &[], 0).unwrap()
    }
}

#[test]
fn tc_ccb_1_open_and_insert_three_authors() {
    let (id, _d) = node();
    let mut ws: Vec<W> = (0..3).map(|n| writer(&id, n)).collect();
    let mut r = Replica::new("room");
    let mut first = None;
    for i in 0..4 {
        for w in ws.iter_mut() {
            let raw = w.say("room", &format!("m{i}"));
            let e = open(&raw).unwrap();
            assert_eq!(e.ext.from, w.pid);
            assert_eq!(e.text, format!("m{i}"));
            first.get_or_insert(raw.clone());
            assert_eq!(r.insert(e).unwrap(), Ingest::Added);
        }
    }
    assert_eq!(r.len(), 12);
    assert_eq!(
        r.insert(open(&first.unwrap()).unwrap()).unwrap(),
        Ingest::Duplicate
    );
    assert!(r.missing().is_empty());
}

#[test]
fn tc_ccb_1_tampered_body_rejected() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut raw = w.say("room", "hello");
    raw.p = Some(b"hellp".to_vec());
    assert!(matches!(open(&raw), Err(Reject::Invalid)));
}

#[test]
fn tc_ccb_1_tampered_header_rejected() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut raw = w.say("room", "hello");
    let last = raw.h.len() - 1;
    raw.h[last] ^= 1;
    assert!(open(&raw).is_err());
}

#[test]
fn tc_ccb_1_cert_from_other_node_rejected() {
    let (a, _da) = node();
    let (b, _db) = node();
    let p = pid(&a, 1);
    let mut w = Writer::generate(&b, &p).unwrap();
    let raw = w.write("room", "x", &[], None, &[], 0).unwrap();
    assert!(matches!(open(&raw), Err(Reject::BadCert)));
}

#[test]
fn tc_ccb_1_cert_for_other_participant_rejected() {
    let (id, _d) = node();
    let c = Cert::issue(
        &id,
        &pid(&id, 1),
        &Writer::generate(&id, &pid(&id, 2)).unwrap().public(),
    )
    .unwrap();
    assert!(!c.check(
        &pid(&id, 1),
        &Writer::generate(&id, &pid(&id, 1)).unwrap().public()
    ));
    assert!(!c.check(
        &pid(&id, 3),
        &Writer::generate(&id, &pid(&id, 2)).unwrap().public()
    ));
}

#[test]
fn tc_ccb_1_wrong_room_rejected() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let raw = w.say("other", "x");
    let mut r = Replica::new("room");
    assert!(matches!(
        r.insert(open(&raw).unwrap()),
        Err(Reject::WrongRoom)
    ));
}

#[test]
fn tc_ccb_1_fork_detected_with_evidence() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let r0 = w.say("room", "zero");
    let saved = w.w.export();
    let r1 = w.say("room", "to alice");
    let mut twin = Writer::restore(&id, &w.pid, &saved).unwrap();
    let r1b = twin.write("room", "to bob", &[], None, &[], 0).unwrap();
    let mut r = Replica::new("room");
    r.insert(open(&r0).unwrap()).unwrap();
    r.insert(open(&r1).unwrap()).unwrap();
    match r.insert(open(&r1b).unwrap()) {
        Err(Reject::Fork(f)) => {
            assert_eq!(f.seq, 1);
            assert_eq!(f.from, w.pid);
            assert_eq!(f.first, open(&r1).unwrap().id);
            assert_eq!(f.second, open(&r1b).unwrap().id);
        }
        other => panic!("{other:?}"),
    }
    let r2b = twin.write("room", "after bob", &[], None, &[], 0).unwrap();
    assert!(matches!(
        r.insert(open(&r2b).unwrap()),
        Err(Reject::Fork(_))
    ));
    assert!(r.forked().contains(&w.pid));
    assert_eq!(r.len(), 2);
}

#[test]
fn tc_ccb_2_gap_found_and_filled() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let raws: Vec<Raw> = (0..4).map(|i| w.say("room", &i.to_string())).collect();
    let mut r = Replica::new("room");
    for i in [0, 1, 3] {
        r.insert(open(&raws[i]).unwrap()).unwrap();
    }
    let author = open(&raws[0]).unwrap().author;
    assert_eq!(r.missing(), vec![(author, 2, 2)]);
    r.insert(open(&raws[2]).unwrap()).unwrap();
    assert!(r.missing().is_empty());
}

#[test]
fn tc_ccb_2_trim_by_count_keeps_recent() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let raws: Vec<Raw> = (0..8).map(|i| w.say("room", &i.to_string())).collect();
    let mut r = Replica::new("room");
    for raw in &raws {
        r.insert(open(raw).unwrap()).unwrap();
    }
    assert_eq!(r.trim(5, usize::MAX), 3);
    assert_eq!(r.len(), 5);
    assert!(r.missing().is_empty());
    assert!(matches!(
        r.insert(open(&raws[0]).unwrap()),
        Err(Reject::BelowFloor)
    ));
    let texts: Vec<String> = r.recent(10).iter().map(|e| e.text.clone()).collect();
    assert_eq!(texts, vec!["3", "4", "5", "6", "7"]);
}

#[test]
fn tc_ccb_2_trim_by_bytes() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut r = Replica::new("room");
    for i in 0..10 {
        r.insert(open(&w.say("room", &"x".repeat(1000 + i))).unwrap())
            .unwrap();
    }
    let before = r.bytes();
    r.trim(usize::MAX, before / 2);
    assert!(r.bytes() <= before / 2);
    assert!(r.len() < 10);
}

#[test]
fn tc_ccb_2_node_cap_trims_largest_room() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut reps: HashMap<String, Replica> = HashMap::new();
    for (room, n) in [("big", 20), ("small", 2)] {
        let mut r = Replica::new(room);
        for i in 0..n {
            r.insert(open(&w.say(room, &format!("{i:0>500}"))).unwrap())
                .unwrap();
        }
        reps.insert(room.into(), r);
    }
    let small = reps["small"].bytes();
    let total: usize = reps.values().map(Replica::bytes).sum();
    trim_node(&mut reps, total - 1000);
    assert!(reps.values().map(Replica::bytes).sum::<usize>() <= total - 1000);
    assert_eq!(reps["small"].bytes(), small);
}

#[test]
fn tc_ccb_3_needs_gives_what_remote_lacks() {
    let (id, _d) = node();
    let (mut a, mut b) = (writer(&id, 1), writer(&id, 2));
    let mut full = Replica::new("room");
    let mut part = Replica::new("room");
    for i in 0..5 {
        let ra = a.say("room", &format!("a{i}"));
        let rb = b.say("room", &format!("b{i}"));
        full.insert(open(&ra).unwrap()).unwrap();
        full.insert(open(&rb).unwrap()).unwrap();
        if i < 2 {
            part.insert(open(&ra).unwrap()).unwrap();
        }
    }
    let need = full.needs(&part.heights());
    assert_eq!(need.len(), 8);
    for raw in need {
        part.insert(open(&raw).unwrap()).unwrap();
    }
    assert_eq!(part.heights(), full.heights());
    assert!(full.needs(&part.heights()).is_empty());
    assert!(part.needs(&BTreeMap::new()).len() == 10);
}

#[test]
fn tc_ccb_3_range_for_gap_request() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut r = Replica::new("room");
    let raws: Vec<Raw> = (0..5).map(|i| w.say("room", &i.to_string())).collect();
    for raw in &raws {
        r.insert(open(raw).unwrap()).unwrap();
    }
    let author = open(&raws[0]).unwrap().author;
    let got = r.range(&author, 1, 3);
    assert_eq!(got, raws[1..=3].to_vec());
    assert!(r.range(&author, 3, 1).is_empty());
    assert!(r.range("nobody", 3, 1).is_empty());
}

#[test]
fn tc_ccb_5_reply_call_images_are_signed() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let r0 = w.say("room", "q");
    let q = open(&r0).unwrap();
    let raw =
        w.w.write("room", "a", &["user".into()], Some(&q.id), &[], 1_234)
            .unwrap();
    let e = open(&raw).unwrap();
    assert_eq!(e.ext.reply.as_deref(), Some(q.id.as_str()));
    assert_eq!(e.ext.call, vec!["user".to_string()]);
    assert_eq!(e.ext.at, 1_234);
}

#[test]
fn tc_ccb_5_page_and_get() {
    let (id, _d) = node();
    let (mut a, mut b) = (writer(&id, 1), writer(&id, 2));
    let mut r = Replica::new("room");
    let mut ids = vec![];
    for i in 0..6 {
        let w = if i % 2 == 0 { &mut a } else { &mut b };
        let e = open(&w.say("room", &i.to_string())).unwrap();
        ids.push(e.id.clone());
        r.insert(e).unwrap();
    }
    let t = |v: Vec<&Entry>| v.iter().map(|e| e.text.clone()).collect::<Vec<_>>();
    assert_eq!(t(r.page(None, &[], 2)), vec!["4", "5"]);
    assert_eq!(t(r.page(Some(&ids[4]), &[], 2)), vec!["2", "3"]);
    assert_eq!(t(r.page(None, &[b.pid.clone()], 10)), vec!["1", "3", "5"]);
    assert_eq!(r.get(&ids[3]).map(|e| e.text.clone()), Some("3".into()));
    assert!(r.get("nope").is_none());
}

#[test]
fn tc_ccb_2_writer_carry_restores_chain() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut r = Replica::new("room");
    r.insert(open(&w.say("room", "0")).unwrap()).unwrap();
    let saved = w.w.export();
    let mut back = Writer::restore(&id, &w.pid, &saved).unwrap();
    assert_eq!(back.public(), w.w.public());
    let raw = back.write("room", "1", &[], None, &[], 0).unwrap();
    assert_eq!(r.insert(open(&raw).unwrap()).unwrap(), Ingest::Added);
    assert!(r.missing().is_empty());
}

#[test]
fn tc_ccb_2_raws_roundtrip_for_carry() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let mut r = Replica::new("room");
    for i in 0..3 {
        r.insert(open(&w.say("room", &i.to_string())).unwrap())
            .unwrap();
    }
    let mut back = Replica::new("room");
    for raw in r.raws() {
        back.insert(open(&raw).unwrap()).unwrap();
    }
    assert_eq!(back.heights(), r.heights());
    assert_eq!(back.bytes(), r.bytes());
}

#[test]
fn holes_skip_before_first_entry() {
    let (id, _d) = node();
    let mut w = writer(&id, 1);
    let raws: Vec<Raw> = (0..5).map(|i| w.say("room", &i.to_string())).collect();
    let mut r = Replica::new("room");
    for i in [2usize, 4] {
        r.insert(open(&raws[i]).unwrap()).unwrap();
    }
    let author = open(&raws[0]).unwrap().author;
    assert_eq!(r.holes(), vec![(author.clone(), 3, 3)]);
    assert_eq!(r.missing().len(), 2);
    r.insert(open(&raws[3]).unwrap()).unwrap();
    assert!(r.holes().is_empty());
}
