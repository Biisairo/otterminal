use otter_gocompat::json;
use otter_shared_chatwire::{self as chatwire, Frame};

use crate::tests::{Client, must_room, new_harness};

fn create(cl: &mut Client) -> chatwire::Room {
    must_room(&cl.call(
        chatwire::OP_CREATE,
        &chatwire::CreateArgs {
            name: "r".into(),
            purpose: "목적".into(),
        },
    ))
}

fn say(cl: &mut Client, room: &str, text: &str, reply: &str) -> Frame {
    cl.call(
        chatwire::OP_SEND,
        &chatwire::SendArgs {
            room: room.into(),
            text: text.into(),
            reply: reply.into(),
            ..chatwire::SendArgs::default()
        },
    )
}

fn history(cl: &mut Client, a: &chatwire::HistoryArgs) -> chatwire::History {
    let f = cl.call(chatwire::OP_HISTORY, a);
    assert!(f.error.is_none(), "{:?}", f.error);
    json::unmarshal(&f.result.0).unwrap()
}

fn status(cl: &mut Client, text: &str) -> Frame {
    cl.call(
        chatwire::OP_STATUS,
        &chatwire::StatusArgs { text: text.into() },
    )
}

#[test]
fn agent_reads_history_by_page_and_ids() {
    let h = new_harness(|_| {});
    let (mut a, _) = h.agent("sa", "ta", "a");
    let room = create(&mut a);
    for t in ["0", "1", "2"] {
        assert!(say(&mut a, &room.id, t, "").error.is_none());
    }
    let got = history(
        &mut a,
        &chatwire::HistoryArgs {
            room: room.id.clone(),
            limit: 2,
            ..chatwire::HistoryArgs::default()
        },
    );
    let ms = got.messages.unwrap();
    let texts: Vec<&str> = ms.iter().map(|m| m.text.as_str()).collect();
    assert_eq!(texts, ["1", "2"]);
    assert!(ms.iter().all(|m| m.id.len() == 64));
    let bogus = "ab".repeat(32);
    let got = history(
        &mut a,
        &chatwire::HistoryArgs {
            room: room.id.clone(),
            ids: Some(vec![ms[0].id.clone(), bogus.clone()]),
            ..chatwire::HistoryArgs::default()
        },
    );
    assert_eq!(got.messages.unwrap()[0].text, "1");
    assert_eq!(got.gone, Some(vec![bogus]));
}

#[test]
fn join_returns_cards_count_and_recent() {
    let h = new_harness(|_| {});
    let (mut a, ha) = h.agent("sa", "ta", "a");
    let room = create(&mut a);
    assert!(status(&mut a, "리뷰 담당").error.is_none());
    for i in 0..25 {
        assert!(say(&mut a, &room.id, &i.to_string(), "").error.is_none());
    }
    let (mut b, _) = h.agent("sb", "tb", "b");
    let f = b.call(
        chatwire::OP_JOIN,
        &chatwire::RoomArgs {
            room: room.id.clone(),
        },
    );
    assert!(f.error.is_none(), "{:?}", f.error);
    let r: chatwire::RoomResult = json::unmarshal(&f.result.0).unwrap();
    assert_eq!(r.count, 25);
    let recent = r.recent.unwrap();
    assert_eq!(recent.len(), 20);
    assert_eq!(recent[0].text, "5");
    let people = r.room.people.unwrap();
    assert!(
        people
            .iter()
            .any(|p| p.id == ha.id && p.card == "리뷰 담당")
    );
}

#[test]
fn status_checks_size_and_rate() {
    let h = new_harness(|_| {});
    let (mut a, _) = h.agent("sa", "ta", "a");
    let e = status(&mut a, &"x".repeat(513)).error.unwrap();
    assert_eq!(e.code, otter_daemon_chat::CODE_TOO_LARGE);
    for i in 0..6 {
        assert!(status(&mut a, &i.to_string()).error.is_none());
    }
    let e = status(&mut a, "많다").error.unwrap();
    assert_eq!(e.code, otter_daemon_chat::CODE_RATE_LIMITED);
}

#[test]
fn reply_calls_author_and_carries_reply() {
    let h = new_harness(|_| {});
    let (mut a, ha) = h.agent("sa", "ta", "a");
    let (mut b, _) = h.agent("sb", "tb", "b");
    let room = create(&mut a);
    crate::tests::join_room(&mut b, &room.id);
    assert!(say(&mut a, &room.id, "질문", "").error.is_none());
    let q = b.next(chatwire::TYPE_MSG).msg.unwrap();
    assert!(say(&mut b, &room.id, "답", &q.id).error.is_none());
    let m = a.next(chatwire::TYPE_MSG).msg.unwrap();
    assert_eq!(m.reply, q.id);
    assert!(m.called);
    assert_eq!(m.call, vec![ha.id.clone()]);
    let e = say(&mut b, &room.id, "없는 원글", &"cd".repeat(32))
        .error
        .unwrap();
    assert_eq!(e.code, chatwire::CODE_BAD_REQUEST);
}
