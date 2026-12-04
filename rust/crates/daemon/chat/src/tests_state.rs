use otter_shared_edgemesh::{self as edgemesh, FRAME_NET, Frame, sign_frame};
use serde::Serialize;

use crate::frame::{FRAME_STATE, StateBody, StatePart};
use crate::service::{CHAT_VERSION, MAX_CARD};
use crate::tests::*;
use crate::*;

#[derive(Serialize)]
struct Net<'a> {
    node: &'a str,
    key: String,
    name: &'a str,
    epoch: i64,
    seq: u64,
    links: &'a [String],
}

async fn send_state(
    f: &mut FakePeer,
    seq: u64,
    chat: u32,
    parts: Vec<StatePart>,
    links: &[String],
) {
    let nf = sign_frame(
        &f.id,
        FRAME_NET,
        &Net {
            node: &f.id.fingerprint,
            key: edgemesh::public_key(&f.id),
            name: "fake",
            epoch: 1,
            seq,
            links,
        },
    )
    .unwrap();
    f.write(&nf).await;
    let st = StateBody {
        node: f.fp(),
        key: edgemesh::public_key(&f.id),
        epoch: 1,
        seq,
        chat,
        parts: (!parts.is_empty()).then_some(parts),
        ..StateBody::default()
    };
    let fr = sign_frame(&f.id, FRAME_STATE, &st).unwrap();
    f.write(&fr).await;
}

fn last_state(f: &FakePeer) -> Option<StateBody> {
    let got = f.got.lock().unwrap();
    got.iter()
        .rev()
        .filter(|fr: &&Frame| fr.t == FRAME_STATE)
        .find_map(|fr| otter_gocompat::json::unmarshal::<StateBody>(&fr.b.0).ok())
}

fn writer_key(n: &TestNode, pid: &str) -> String {
    n.lock().parts[pid]
        .writer
        .as_ref()
        .map(|w| w.public().to_hex())
        .unwrap_or_default()
}

fn agent(id: String, key: &str, card: &str) -> StatePart {
    StatePart {
        id,
        label: "f/x".into(),
        kind: KIND_AGENT.into(),
        key: key.into(),
        card: card.into(),
        ..StatePart::default()
    }
}

fn sees(n: &TestNode, pid: &str) -> bool {
    n.online().participants.iter().any(|m| m.id == pid)
}

#[test]
fn own_state_carries_chat_and_author_keys() {
    rt().block_on(async {
        let a = new_test_node("a");
        let f = new_fake_peer(&a);
        let p1 = a.register("a/x", KIND_AGENT);
        let p2 = a.register("a/y", KIND_AGENT);
        eventually("상태가 두 참가자를 싣는다", || {
            last_state(&f).is_some_and(|s| s.parts().len() == 2)
        })
        .await;
        let s = last_state(&f).unwrap();
        assert_eq!(s.chat, CHAT_VERSION);
        let k1 = writer_key(&a, &p1.id);
        let k2 = writer_key(&a, &p2.id);
        assert_eq!(k1.len(), 64);
        assert_ne!(k1, k2);
        let key_of = |pid: &str| s.parts().iter().find(|p| p.id == pid).unwrap().key.clone();
        assert_eq!(key_of(&p1.id), k1);
        assert_eq!(key_of(&p2.id), k2);
        assert!(s.parts().iter().all(|p| p.card.is_empty()));
    });
}

#[test]
fn own_state_carries_card() {
    rt().block_on(async {
        let a = new_test_node("a");
        let f = new_fake_peer(&a);
        let p = a.register("a/x", KIND_AGENT);
        a.lock().parts.get_mut(&p.id).unwrap().card = "리뷰 담당".into();
        a.register("a/marker", KIND_AGENT);
        eventually("상태가 카드를 싣는다", || {
            last_state(&f).is_some_and(|s| {
                s.parts()
                    .iter()
                    .any(|x| x.id == p.id && x.card == "리뷰 담당")
            })
        })
        .await;
    });
}

#[test]
fn author_key_kept_while_registered() {
    rt().block_on(async {
        let a = new_test_node("a");
        let p = a.register("a/x", KIND_AGENT);
        let before = writer_key(&a, &p.id);
        a.register("a/y", KIND_AGENT);
        assert_eq!(writer_key(&a, &p.id), before);
    });
}

#[test]
fn state_with_valid_key_and_card_accepted() {
    rt().block_on(async {
        let a = new_test_node("a");
        let mut f = new_fake_peer(&a);
        let pid = f.pid("p");
        let card = "가".repeat(MAX_CARD / 3) + "\n\t끝";
        let card: String = card
            .chars()
            .take_while({
                let mut n = 0;
                move |c| {
                    n += c.len_utf8();
                    n <= MAX_CARD
                }
            })
            .collect();
        send_state(
            &mut f,
            1,
            CHAT_VERSION,
            vec![agent(pid.clone(), &"ab".repeat(32), &card)],
            &[a.fp()],
        )
        .await;
        eventually("참가자가 보인다", || sees(&a, &pid)).await;
    });
}

#[test]
fn state_with_long_card_dropped() {
    rt().block_on(async {
        let a = new_test_node("a");
        let mut f = new_fake_peer(&a);
        let pid = f.pid("p");
        send_state(
            &mut f,
            1,
            CHAT_VERSION,
            vec![agent(pid.clone(), "", &"x".repeat(MAX_CARD + 1))],
            &[a.fp()],
        )
        .await;
        never("긴 카드의 참가자가 보인다", || sees(&a, &pid)).await;
    });
}

#[test]
fn state_with_control_char_card_dropped() {
    rt().block_on(async {
        let a = new_test_node("a");
        let mut f = new_fake_peer(&a);
        let pid = f.pid("p");
        send_state(
            &mut f,
            1,
            CHAT_VERSION,
            vec![agent(pid.clone(), "", "a\u{7}b")],
            &[a.fp()],
        )
        .await;
        never("제어 문자 카드의 참가자가 보인다", || {
            sees(&a, &pid)
        })
        .await;
    });
}

#[test]
fn state_with_bad_key_dropped() {
    for key in ["ab", &"zz".repeat(32), &"AB".repeat(32), &"ab".repeat(33)] {
        rt().block_on(async {
            let a = new_test_node("a");
            let mut f = new_fake_peer(&a);
            let pid = f.pid("p");
            send_state(
                &mut f,
                1,
                CHAT_VERSION,
                vec![agent(pid.clone(), key, "")],
                &[a.fp()],
            )
            .await;
            never("틀린 키의 참가자가 보인다", || sees(&a, &pid)).await;
        });
    }
}

#[test]
fn old_chat_node_marked_low() {
    rt().block_on(async {
        let a = new_test_node("a");
        let mut f = new_fake_peer(&a);
        let pid = f.pid("p");
        send_state(&mut f, 1, 0, vec![agent(pid.clone(), "", "")], &[a.fp()]).await;
        eventually("옛 노드의 참가자가 보인다", || sees(&a, &pid)).await;
        let fp = f.fp();
        eventually("옛 노드가 판 낮음이다", || {
            a.online().nodes.iter().any(|n| n.fp == fp && n.chat_low)
        })
        .await;
    });
}

#[test]
fn same_chat_nodes_not_low() {
    rt().block_on(async {
        let (a, b) = (new_test_node("a"), new_test_node("b"));
        let _k = link(&a, &b);
        let pb = b.register("b/x", KIND_AGENT);
        until_online_part(&a, &pb.id).await;
        let v = a.online();
        assert!(v.nodes.iter().any(|n| n.fp == b.fp()));
        assert!(v.nodes.iter().all(|n| !n.chat_low));
    });
}
