use crate::service::MAX_CARD;
use crate::tests::*;
use crate::*;

async fn pair() -> (TestNode, TestNode, Participant, Participant, String) {
    let (a, b) = (new_test_node("a"), new_test_node("b"));
    let pa = a.register("a/x", KIND_AGENT);
    let pb = b.register("b/x", KIND_AGENT);
    let room = a.create(&pa.id, "r", "").unwrap().id;
    (a, b, pa, pb, room)
}

#[test]
fn reply_calls_original_author() {
    rt().block_on(async {
        let (a, b, pa, pb, room) = pair().await;
        let _k = link(&a, &b);
        eventually("B 가 방을 본다", || b.room_visible(&pb.id, &room)).await;
        b.join(&pb.id, &room).unwrap();
        eventually("A 가 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        a.send(&pa.id, &room, "질문").unwrap();
        eventually("B 가 받는다", || b.deliveries(&pb.id).len() == 1).await;
        let q = b.deliveries(&pb.id)[0].id.clone();
        b.send_full(&pb.id, &room, "답", &[], &[], Some(&q))
            .unwrap();
        eventually("A 가 답을 받는다", || a.deliveries(&pa.id).len() == 1).await;
        let m = &a.deliveries(&pa.id)[0];
        assert_eq!(m.reply.as_deref(), Some(q.as_str()));
        assert_eq!(m.call, vec![pa.id.clone()]);
        assert!(m.called);
    });
}

#[test]
fn reply_needs_known_message() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        must_code(
            a.send_full(&pa.id, &room, "답", &[], &[], Some(&"ab".repeat(32))),
            CODE_BAD_REQUEST,
        );
    });
}

#[test]
fn reply_to_own_message_does_not_call_self() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        a.send(&pa.id, &room, "q").unwrap();
        let q = a.history(&pa.id, &room).unwrap()[0].id.clone();
        a.send_full(&pa.id, &room, "a", &[], &[], Some(&q)).unwrap();
        let h = a.history(&pa.id, &room).unwrap();
        assert!(h[1].call.is_empty());
        assert_eq!(h[1].reply.as_deref(), Some(q.as_str()));
    });
}

#[test]
fn history_query_pages_filters_and_reports_gone() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let pb = a.register("a/y", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap().id;
        a.join(&pb.id, &room).unwrap();
        for i in 0..6 {
            let who = if i % 2 == 0 { &pa.id } else { &pb.id };
            a.send(who, &room, &i.to_string()).unwrap();
        }
        let all = a.history(&pa.id, &room).unwrap();
        let texts = |v: &[Message]| v.iter().map(|m| m.text.clone()).collect::<Vec<_>>();
        let q = |before: Option<&str>, from: &[String], ids: &[String], limit: usize| {
            a.history_query(&pa.id, &room, before, from, ids, limit)
                .unwrap()
        };
        assert_eq!(texts(&q(None, &[], &[], 2).0), ["4", "5"]);
        assert_eq!(texts(&q(Some(&all[4].id), &[], &[], 2).0), ["2", "3"]);
        assert_eq!(
            texts(&q(None, std::slice::from_ref(&pb.id), &[], 10).0),
            ["1", "3", "5"]
        );
        let gone = "cd".repeat(32);
        let (got, missing) = q(None, &[], &[all[1].id.clone(), gone.clone()], 10);
        assert_eq!(texts(&got), ["1"]);
        assert_eq!(missing, [gone]);
        assert_eq!(q(None, &[], &[], 0).0.len(), 6);
        must_code(
            a.history_query(&pa.id, "nope", None, &[], &[], 1),
            CODE_NOT_IN_ROOM,
        );
    });
}

#[test]
fn card_is_checked_announced_and_rate_limited() {
    rt().block_on(async {
        let (a, b, pa, pb, _room) = pair().await;
        let _k = link(&a, &b);
        until_online_part(&b, &pa.id).await;
        must_code(
            a.set_card(&pa.id, &"x".repeat(MAX_CARD + 1)),
            CODE_TOO_LARGE,
        );
        must_code(a.set_card(&pa.id, "a\u{7}b"), CODE_BAD_REQUEST);
        a.set_card(&pa.id, "리뷰 담당\n테스트").unwrap();
        eventually("B 가 카드를 본다", || {
            b.online()
                .participants
                .iter()
                .any(|m| m.id == pa.id && m.card == "리뷰 담당\n테스트")
        })
        .await;
        assert!(
            a.online()
                .participants
                .iter()
                .any(|m| m.id == pa.id && m.card == "리뷰 담당\n테스트")
        );
        for i in 0..4 {
            a.set_card(&pa.id, &i.to_string()).unwrap();
        }
        a.set_card(&pa.id, "").unwrap();
        must_code(a.set_card(&pa.id, "일곱째"), CODE_RATE_LIMITED);
        assert!(
            a.online()
                .participants
                .iter()
                .any(|m| m.id == pa.id && m.card.is_empty())
        );
        a.set_card(&pb.id, "남의 노드").unwrap_err();
    });
}

#[test]
fn forked_author_is_flagged_in_room_members() {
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
        let secret = f.writer(&from).export().secret;
        let mut twin = otter_daemon_chatlog::Writer::restore(
            &f.id,
            &from,
            &otter_daemon_chatlog::WriterCarry {
                secret,
                heads: Vec::new(),
            },
        )
        .unwrap();
        let first = f.op(&room, &from, "처음");
        f.write(&first).await;
        let second = op_of(&mut twin, &room, "갈라짐", &[], &[]);
        f.write(&second).await;
        eventually("포크 표시가 보인다", || {
            a.rooms(&pa.id)
                .iter()
                .flat_map(|r| r.members.clone())
                .any(|m| m.id == from && m.forked)
        })
        .await;
    });
}
