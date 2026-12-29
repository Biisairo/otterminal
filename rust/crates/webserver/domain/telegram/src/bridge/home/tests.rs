use std::time::Duration;

use serde_json::Value;
use time::OffsetDateTime;

use super::{HomeAgent, HomeError};
use crate::bridge::chatrig::*;
use crate::bridge::menu::ChatOnline;
use crate::client::{CallbackQuery, Chat, Message, Update, User};
use crate::texts::KO;

const TOOL: &str = "tool-H";
const PEER: &str = "fpA-h1";
const VIEW_ID: i64 = 77;

fn home(state: &str) -> HomeAgent {
    HomeAgent {
        tool: TOOL.into(),
        agent: "claude".into(),
        name: "holt · claude".into(),
        since: OffsetDateTime::from_unix_timestamp(10_000 - 125).unwrap(),
        state: state.into(),
        failed: false,
        linked: true,
    }
}

fn peer(tool: &str) -> ChatOnline {
    ChatOnline {
        id: PEER.into(),
        name: "holt · claude".into(),
        node: "mac".into(),
        tool: tool.into(),
        ..ChatOnline::default()
    }
}

async fn ready() -> Rig {
    let r = rig().await;
    r.set_rooms(Some(Vec::new()));
    r.st.set_home_agents(true).unwrap();
    *r.host.home_choices.lock().unwrap() = vec!["claude".into(), "codex".into()];
    *r.host.online.lock().unwrap() = Some(Vec::new());
    r
}

fn message(text: &str) -> Message {
    Message {
        message_id: VIEW_ID,
        text: text.into(),
        chat: Chat {
            id: ME,
            kind: "private".into(),
        },
        from: Some(User {
            id: ME,
            ..User::default()
        }),
        ..Message::default()
    }
}

async fn say(r: &Rig, text: &str) {
    r.b.handle_update(Update {
        message: Some(message(text)),
        ..Update::default()
    })
    .await;
}

async fn press_as(r: &Rig, from: i64, data: &str) {
    r.b.handle_update(Update {
        callback_query: Some(CallbackQuery {
            id: "cb".into(),
            from: User {
                id: from,
                ..User::default()
            },
            data: data.into(),
            message: Some(message("")),
        }),
        ..Update::default()
    })
    .await;
}

async fn press(r: &Rig, data: &str) {
    press_as(r, ME, data).await;
}

fn bodies(r: &Rig, method: &str) -> Vec<Value> {
    r.calls()
        .into_iter()
        .filter(|c| c.method == method)
        .map(|c| c.body)
        .collect()
}

fn answer(r: &Rig) -> String {
    let a = bodies(r, "answerCallbackQuery");
    a.last().expect("단추에 답하지 않았다")["text"]
        .as_str()
        .unwrap()
        .to_owned()
}

fn keys(body: &Value) -> Vec<(String, String)> {
    body["reply_markup"]["inline_keyboard"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|row| row.as_array().cloned().unwrap_or_default())
        .map(|b| {
            let s = |k: &str| b[k].as_str().unwrap_or_default().to_owned();
            (s("text"), s("callback_data"))
        })
        .collect()
}

fn pair(a: &str, b: &str) -> (String, String) {
    (a.to_owned(), b.to_owned())
}

async fn eventually(what: &str, ok: impl Fn() -> bool) {
    for _ in 0..200 {
        if ok() {
            return;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    panic!("{what}");
}

fn sent(r: &Rig, text: &str) -> bool {
    bodies(r, "sendMessage").iter().any(|b| b["text"] == text)
}

#[tokio::test]
async fn the_menu_has_the_button_only_when_the_switch_is_on() {
    let r = ready().await;
    say(&r, "안녕").await;
    let k = keys(&bodies(&r, "sendMessage").pop().unwrap());
    assert!(k.contains(&pair("에이전트", "hm:menu")), "{k:?}");
    r.st.set_home_agents(false).unwrap();
    say(&r, "안녕").await;
    let k = keys(&bodies(&r, "sendMessage").pop().unwrap());
    assert!(k.iter().all(|(t, _)| t != "에이전트"), "{k:?}");
    say(&r, "에이전트").await;
    let last = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(last["text"], KO.menu_text);
}

#[tokio::test]
async fn old_buttons_do_nothing_while_stopped() {
    let mut kept = Vec::new();
    for topics in [true, false] {
        let r = ready().await;
        *r.host.homes.lock().unwrap() = vec![home("idle")];
        if topics {
            r.st.set_home_agents(false).unwrap();
        } else {
            r.st.set_chat_topics(false).unwrap();
            assert!(r.st.config().home_agents, "값을 지웠다");
        }
        for data in [
            "hm:menu",
            "hm:o:claude",
            "hm:t:tool-H",
            "hm:c:tool-H",
            "hm:f:tool-H",
        ] {
            press(&r, data).await;
            assert_eq!(answer(&r), KO.home_off, "{data}");
        }
        assert!(r.host.home_opened.lock().unwrap().is_empty());
        assert!(r.host.home_closed.lock().unwrap().is_empty());
        assert!(bodies(&r, "sendMessage").is_empty());
        kept.push(r);
    }
}

#[tokio::test]
async fn a_stranger_cannot_press() {
    let r = ready().await;
    press_as(&r, ME + 1, "hm:o:claude").await;
    assert!(r.host.home_opened.lock().unwrap().is_empty());
    assert!(r.calls().is_empty());
}

#[tokio::test]
async fn without_an_agent_the_view_lists_what_is_installed() {
    let r = ready().await;
    press(&r, "hm:menu").await;
    let b = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(b["text"], KO.home_pick);
    assert_eq!(
        keys(&b),
        [pair("claude", "hm:o:claude"), pair("codex", "hm:o:codex")]
    );
    r.host.home_choices.lock().unwrap().clear();
    say(&r, "에이전트").await;
    let b = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(b["text"], KO.home_none);
    assert!(keys(&b).is_empty());
}

#[tokio::test]
async fn an_open_agent_replaces_the_open_buttons() {
    let r = ready().await;
    *r.host.homes.lock().unwrap() = vec![home("working")];
    press(&r, "hm:menu").await;
    let b = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(b["text"], "holt · claude · 작업 중 · 연 지 2분 5초");
    assert_eq!(
        keys(&b),
        [
            pair("대화 열기", "hm:t:tool-H"),
            pair("닫기", "hm:c:tool-H")
        ]
    );
    let mut two = vec![home("idle"), home("idle")];
    two[0].linked = false;
    two[1].tool = "tool-J".into();
    two[1].agent = "codex".into();
    two[1].name = "holt · codex".into();
    *r.host.homes.lock().unwrap() = two;
    press(&r, "hm:menu").await;
    let b = bodies(&r, "sendMessage").pop().unwrap();
    assert_eq!(
        b["text"],
        "holt · claude · 연결되지 않음 · 연 지 2분 5초\nholt · codex · 멈춤 · 연 지 2분 5초"
    );
    assert_eq!(keys(&b)[3], pair("닫기 (codex)", "hm:c:tool-J"));
}

#[tokio::test]
async fn open_answers_first_and_then_opens_the_topic_with_sound() {
    let r = ready().await;
    press(&r, "hm:o:claude").await;
    assert_eq!(answer(&r), "claude 를 여는 중입니다");
    assert_eq!(*r.host.home_opened.lock().unwrap(), ["claude"]);
    assert!(r.host.directs.lock().unwrap().is_empty(), "접속하기 전이다");
    *r.host.homes.lock().unwrap() = vec![home("")];
    *r.host.online.lock().unwrap() = Some(vec![peer("other"), peer(TOOL)]);
    eventually("개인채팅을 열지 않았다", || {
        !r.host.directs.lock().unwrap().is_empty()
    })
    .await;
    assert_eq!(*r.host.directs.lock().unwrap(), [PEER]);
    let greetings = r.b.lock().greetings.clone();
    assert_eq!(
        greetings.values().next().map(String::as_str),
        Some("여기에 쓰면 「holt · claude」 의 에이전트가 읽습니다.")
    );
    tokio::time::sleep(super::LINK_WAIT * 2).await;
    assert!(!sent(&r, &(KO.home_late)("claude")));
}

#[tokio::test]
async fn an_agent_that_does_not_connect_is_told_and_kept() {
    let r = ready().await;
    press(&r, "hm:o:claude").await;
    *r.host.homes.lock().unwrap() = vec![home("")];
    eventually("늦는다고 알리지 않았다", || {
        sent(&r, &(KO.home_late)("claude"))
    })
    .await;
    assert!(r.host.home_closed.lock().unwrap().is_empty());
    *r.host.online.lock().unwrap() = Some(vec![peer(TOOL)]);
    press(&r, "hm:t:tool-H").await;
    assert_eq!(answer(&r), KO.direct_opened);
    assert_eq!(*r.host.directs.lock().unwrap(), [PEER]);
}

#[tokio::test]
async fn closing_while_waiting_stops_the_wait_quietly() {
    let r = ready().await;
    press(&r, "hm:o:claude").await;
    tokio::time::sleep(super::LINK_WAIT * 2).await;
    assert!(!sent(&r, &(KO.home_late)("claude")));
}

#[tokio::test]
async fn a_second_open_is_refused() {
    let r = ready().await;
    *r.host.homes.lock().unwrap() = vec![home("idle")];
    press(&r, "hm:o:codex").await;
    assert_eq!(answer(&r), KO.home_taken);
    assert!(r.host.home_opened.lock().unwrap().is_empty());
}

#[tokio::test]
async fn every_open_failure_has_its_own_words() {
    let mut kept = Vec::new();
    for (e, want) in [
        (HomeError::Taken, KO.home_taken),
        (HomeError::Folder, KO.home_folder),
        (HomeError::NotReady, KO.home_not_ready),
        (HomeError::Full, KO.home_full),
        (HomeError::Failed, KO.home_failed),
    ] {
        let r = ready().await;
        *r.host.home_error.lock().unwrap() = Some(e);
        press(&r, "hm:o:claude").await;
        assert!(sent(&r, want), "{e:?}");
        tokio::time::sleep(super::LINK_WAIT * 2).await;
        assert!(!sent(&r, &(KO.home_late)("claude")), "{e:?}");
        kept.push(r);
    }
}

#[tokio::test]
async fn talk_says_why_it_cannot() {
    let r = ready().await;
    press(&r, "hm:t:tool-H").await;
    assert_eq!(answer(&r), KO.home_gone);
    *r.host.homes.lock().unwrap() = vec![home("idle")];
    press(&r, "hm:t:tool-H").await;
    assert_eq!(answer(&r), KO.home_unlinked);
    *r.host.online.lock().unwrap() = Some(vec![peer(TOOL)]);
    *r.host.direct_error.lock().unwrap() = Some("bad_request".into());
    press(&r, "hm:t:tool-H").await;
    assert_eq!(answer(&r), KO.direct_failed);
}

#[tokio::test]
async fn a_quiet_agent_closes_at_once() {
    let mut kept = Vec::new();
    for state in ["idle", "done"] {
        let r = ready().await;
        *r.host.homes.lock().unwrap() = vec![home(state)];
        press(&r, "hm:c:tool-H").await;
        assert_eq!(answer(&r), KO.home_closed, "{state}");
        assert_eq!(*r.host.home_closed.lock().unwrap(), [TOOL]);
        let e = bodies(&r, "editMessageText").pop().unwrap();
        assert_eq!(e["text"], "holt · claude · 닫았습니다");
        assert_eq!(e["message_id"], VIEW_ID);
        assert!(keys(&e).is_empty());
        kept.push(r);
    }
}

#[tokio::test]
async fn a_busy_or_unknown_agent_is_asked_about_first() {
    let mut kept = Vec::new();
    for state in ["working", "waiting", ""] {
        let r = ready().await;
        *r.host.homes.lock().unwrap() = vec![home(state)];
        press(&r, "hm:c:tool-H").await;
        assert!(r.host.home_closed.lock().unwrap().is_empty(), "{state}");
        let e = bodies(&r, "editMessageText").pop().unwrap();
        assert_eq!(e["text"], KO.home_confirm);
        assert_eq!(
            keys(&e),
            [pair("그래도 닫기", "hm:f:tool-H"), pair("취소", "hm:x")]
        );
        press(&r, "hm:x").await;
        assert!(r.host.home_closed.lock().unwrap().is_empty(), "{state}");
        let e = bodies(&r, "editMessageText").pop().unwrap();
        assert_eq!(keys(&e)[1], pair("닫기", "hm:c:tool-H"));
        press(&r, "hm:f:tool-H").await;
        assert_eq!(*r.host.home_closed.lock().unwrap(), [TOOL], "{state}");
        kept.push(r);
    }
}

#[tokio::test]
async fn closing_what_is_gone_or_stuck_is_told() {
    let r = ready().await;
    press(&r, "hm:c:tool-H").await;
    assert_eq!(answer(&r), KO.home_gone);
    *r.host.homes.lock().unwrap() = vec![home("idle")];
    *r.host.home_error.lock().unwrap() = Some(HomeError::Gone);
    press(&r, "hm:c:tool-H").await;
    assert_eq!(answer(&r), KO.home_gone);
    *r.host.home_error.lock().unwrap() = Some(HomeError::Failed);
    press(&r, "hm:c:tool-H").await;
    assert_eq!(answer(&r), KO.home_close_failed);
    assert_eq!(r.host.homes.lock().unwrap().len(), 1);
}
