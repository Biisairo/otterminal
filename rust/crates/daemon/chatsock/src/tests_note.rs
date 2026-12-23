use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatwire as chatwire;

use crate::tests::*;
use crate::*;

fn raw(v: &str) -> RawMessage {
    RawMessage(v.as_bytes().to_vec())
}

#[test]
fn note_is_a_reply_from_the_agent_that_calls_only_the_user() {
    let got: Arc<Mutex<Vec<chatwire::Message>>> = Arc::default();
    let g = got.clone();
    let h = new_harness(|o| o.on_user = Some(Arc::new(move |m| g.lock().unwrap().push(m))));
    h.srv.start_user();
    let made = h
        .srv
        .user_call(chatwire::OP_CREATE, &raw(r#"{"name":"ops","purpose":""}"#))
        .unwrap();
    let room = json::unmarshal::<chatwire::RoomResult>(&made.0)
        .unwrap()
        .room
        .id;
    let (mut a, hello) = h.agent("sa", "ta", "a");
    must_room(&a.call(
        chatwire::OP_JOIN,
        &chatwire::RoomArgs { room: room.clone() },
    ));
    let sent = h
        .srv
        .user_call(
            chatwire::OP_SEND,
            &raw(&format!(r#"{{"room":"{room}","text":"확인"}}"#)),
        )
        .unwrap();
    let id = json::unmarshal::<chatwire::SendResult>(&sent.0)
        .unwrap()
        .msg
        .id;
    let note = |tool: &str| {
        h.srv.user_call(
            "note",
            &raw(&format!(
                r#"{{"tool":"{tool}","room":"{room}","reply":"{id}","text":"미뤄졌다"}}"#
            )),
        )
    };
    note("ta").unwrap();
    eventually("사람이 알림을 받는다", || {
        got.lock().unwrap().len() == 1
    });
    let m = got.lock().unwrap()[0].clone();
    assert_eq!((&m.from, &m.reply, &*m.text), (&hello.id, &id, "미뤄졌다"));
    assert!(m.called, "{m:?}");
    assert!(note("없는 도구").is_err());
}
