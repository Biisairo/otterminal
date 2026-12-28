//! CHAT_TELEGRAM_UX_SRS 묶음 T — 일반 대화의 메뉴 키보드, 방 만들기, 접속자와 개인채팅.

use super::*;
use crate::bridge::chatrig::*;
use crate::client::{CallbackQuery, Chat, Message, Update, User};
use crate::texts::{KO, Lang};
use serde_json::Value;
use time::Duration as TimeDuration;

const AGENT: &str = "fpA-a7";
const REMOTE: &str = "fpB-u2";

async fn ready(topics: bool) -> Rig {
    let r = rig_with(topics).await;
    r.set_rooms(Some(Vec::new()));
    r.reset();
    r
}

fn msg(text: &str) -> Message {
    Message {
        message_id: 900,
        from: Some(User {
            id: ME,
            ..User::default()
        }),
        chat: Chat {
            id: ME,
            kind: "private".into(),
        },
        text: text.into(),
        ..Message::default()
    }
}

impl Rig {
    pub(in crate::bridge) async fn say(&self, text: &str) {
        self.b
            .handle_update(Update {
                message: Some(msg(text)),
                ..Update::default()
            })
            .await;
    }
    pub(in crate::bridge) async fn press(&self, data: &str) {
        self.b
            .handle_update(Update {
                callback_query: Some(CallbackQuery {
                    id: "cb".into(),
                    from: User {
                        id: ME,
                        ..User::default()
                    },
                    data: data.into(),
                    message: Some(Message {
                        message_id: 3,
                        chat: Chat {
                            id: ME,
                            kind: "private".into(),
                        },
                        ..Message::default()
                    }),
                }),
                ..Update::default()
            })
            .await;
    }
    pub(in crate::bridge) fn last_send(&self) -> Value {
        self.calls()
            .into_iter()
            .rev()
            .find(|c| c.method == "sendMessage")
            .expect("보낸 글이 없다")
            .body
    }
    pub(in crate::bridge) fn last_answer(&self) -> String {
        let c = self.calls();
        let a = c
            .iter()
            .rev()
            .find(|c| c.method == "answerCallbackQuery")
            .expect("버튼에 답하지 않았다");
        a.body["text"].as_str().unwrap().to_owned()
    }
    fn set_online(&self, list: Vec<ChatOnline>) {
        *self.host.online.lock().unwrap() = Some(list);
    }
}

fn online(id: &str, name: &str, node: &str, human: bool) -> ChatOnline {
    ChatOnline {
        id: id.into(),
        name: name.into(),
        node: node.into(),
        human,
        ..ChatOnline::default()
    }
}

fn keyboard_texts(v: &Value) -> Vec<String> {
    v["reply_markup"]["inline_keyboard"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|row| row.as_array().cloned().unwrap_or_default())
        .map(|b| b["text"].as_str().unwrap_or_default().to_owned())
        .collect()
}

fn inline_data(v: &Value) -> Vec<String> {
    v["reply_markup"]["inline_keyboard"]
        .as_array()
        .into_iter()
        .flatten()
        .flat_map(|row| row.as_array().cloned().unwrap_or_default())
        .map(|b| b["callback_data"].as_str().unwrap_or_default().to_owned())
        .collect()
}

/// V-CTU-20: 토픽이 꺼져 있으면 알림 종류 단추만 단다.
#[tokio::test]
async fn topics_off_keeps_alarm_only_reply() {
    let r = ready(false).await;
    r.say("안녕").await;
    let s = r.last_send();
    assert_eq!(s["text"], "이 봇은 알림만 보냅니다.");
    assert_eq!(keyboard_texts(&s), vec![KO.menu_kinds]);
}

/// V-CTU-21: 토픽이 켜져 있으면 일반 글에 답하는 글에 단추를 붙인다.
#[tokio::test]
async fn general_message_gets_menu_keyboard() {
    let r = ready(true).await;
    r.say("안녕").await;
    let s = r.last_send();
    assert_eq!(s["text"], KO.menu_text);
    assert_eq!(
        keyboard_texts(&s),
        vec![KO.menu_create, KO.menu_who, KO.menu_kinds]
    );
    assert!(s["reply_markup"].get("keyboard").is_none(), "{s}");
}

#[tokio::test]
async fn menu_buttons_act_like_their_names() {
    let r = ready(true).await;
    r.set_online(vec![online(AGENT, "빌드", "mac", false)]);
    r.say("안녕").await;
    let data = inline_data(&r.last_send());
    r.press(&data[0]).await;
    assert_eq!(r.last_send()["text"], KO.ask_name);
    assert_eq!(r.last_answer(), KO.menu_create);
    r.press(&data[1]).await;
    assert_eq!(
        r.last_send()["reply_markup"]["inline_keyboard"][0][0]["text"],
        "빌드"
    );
    assert_eq!(r.last_answer(), KO.menu_who);
    r.say("배포").await;
    assert_eq!(r.last_send()["text"], KO.menu_text);
    assert!(r.host.creates.lock().unwrap().is_empty());
}

#[tokio::test]
async fn menu_buttons_do_nothing_when_topics_are_off() {
    let r = ready(false).await;
    r.press("menu:who").await;
    assert_eq!(r.last_answer(), KO.unsupported_button);
    assert!(r.calls().iter().all(|c| c.method != "sendMessage"));
}

/// V-CTU-22: 이름 → 목적 → 만들기. 답하고 맞추기를 넣는다.
#[tokio::test]
async fn create_room_asks_name_then_purpose() {
    let r = ready(true).await;
    r.say(KO.menu_create).await;
    let s = r.last_send();
    assert_eq!(s["text"], KO.ask_name);
    assert_eq!(s["reply_markup"]["force_reply"], true);
    r.say("배포").await;
    let s = r.last_send();
    assert_eq!(s["text"], KO.ask_purpose);
    assert_eq!(inline_data(&s), vec![SKIP_DATA]);
    let _ = r.queued();
    r.say("배포 점검").await;
    assert_eq!(
        r.host.creates.lock().unwrap().clone(),
        vec![("배포".to_string(), "배포 점검".to_string())]
    );
    assert!(r.last_send()["text"].as_str().unwrap().contains("배포"));
    assert_eq!(r.queued(), 1, "맞추기를 넣지 않았다");
    r.say("다음 글").await;
    assert_eq!(
        r.host.creates.lock().unwrap().len(),
        1,
        "입력이 끝났는데 또 만들었다"
    );
    assert_eq!(r.last_send()["text"], KO.menu_text);
}

#[tokio::test]
async fn bad_name_is_asked_again_at_once() {
    let r = ready(true).await;
    r.say(KO.menu_create).await;
    let long = "가".repeat(86);
    for (name, why) in [
        (
            long.as_str(),
            "너무 깁니다. 한글은 85자, 영문은 256자까지 쓸 수 있습니다.",
        ),
        (
            "배포\n점검",
            "줄바꿈이나 보이지 않는 글자(일부 이모지 포함)는 쓸 수 없습니다.",
        ),
        ("", "이름은 글로 보내세요."),
    ] {
        r.say(name).await;
        let s = r.last_send();
        assert_eq!(s["text"], format!("{why}\n{}", KO.ask_name));
        assert_eq!(s["reply_markup"]["force_reply"], true);
    }
    r.say(&"가".repeat(85)).await;
    assert_eq!(r.last_send()["text"], KO.ask_purpose);
}

#[tokio::test]
async fn bad_purpose_is_asked_again() {
    let r = ready(true).await;
    r.say(KO.menu_create).await;
    r.say("배포").await;
    r.say("첫 줄\n둘째 줄").await;
    let s = r.last_send();
    assert!(s["text"].as_str().unwrap().ends_with(KO.ask_purpose), "{s}");
    assert_eq!(inline_data(&s), vec![SKIP_DATA]);
    assert!(r.host.creates.lock().unwrap().is_empty());
    r.say("배포 점검").await;
    assert_eq!(
        r.host.creates.lock().unwrap().clone(),
        vec![("배포".to_string(), "배포 점검".to_string())]
    );
}

/// V-CTU-23: `[건너뛰기]` 는 목적을 비운다.
#[tokio::test]
async fn skip_purpose_creates_with_empty_purpose() {
    let r = ready(true).await;
    r.say(KO.menu_create).await;
    r.say("배포").await;
    r.press(SKIP_DATA).await;
    assert_eq!(
        r.host.creates.lock().unwrap().clone(),
        vec![("배포".to_string(), String::new())]
    );
}

/// V-CTU-23: 진행 중인 목적 물음이 없으면 `[건너뛰기]` 는 아무것도 만들지 않는다.
#[tokio::test]
async fn skip_without_pending_does_nothing() {
    let r = ready(true).await;
    r.press(SKIP_DATA).await;
    assert!(r.host.creates.lock().unwrap().is_empty());
    assert_eq!(r.last_answer(), KO.menu_expired);
}

/// V-CTU-24: 만들기 실패를 답한다.
#[tokio::test]
async fn create_failure_is_reported() {
    let r = ready(true).await;
    for (code, why) in [
        (
            "bad_request",
            "방이 너무 많습니다. 쓰지 않는 방에서 나간 뒤 다시 만드세요.",
        ),
        (
            "daemon_unavailable",
            "채팅이 아직 준비되지 않았습니다. 잠시 뒤 다시 만드세요.",
        ),
        ("whatever", "잠시 뒤 다시 만드세요."),
    ] {
        *r.host.create_error.lock().unwrap() = Some(code.into());
        r.say(KO.menu_create).await;
        r.say("배포").await;
        r.press(SKIP_DATA).await;
        assert_eq!(
            r.last_send()["text"],
            format!("방을 만들지 못했습니다. {why}")
        );
    }
}

/// V-CTU-25: 10분 지난 입력은 버린다.
#[tokio::test]
async fn pending_expires() {
    let r = ready(true).await;
    r.say(KO.menu_create).await;
    r.b.lock()
        .menu
        .age_pending(MENU_PENDING_TTL + TimeDuration::seconds(1));
    r.say("배포").await;
    assert_eq!(r.last_send()["text"], KO.menu_text);
    assert!(r.host.creates.lock().unwrap().is_empty());
}

/// V-CTU-25: 메뉴 단추는 진행 중인 입력을 버리고 그 단추를 처리한다.
#[tokio::test]
async fn menu_button_cancels_pending() {
    let r = ready(true).await;
    r.set_online(Vec::new());
    r.say(KO.menu_create).await;
    r.say(KO.menu_who).await;
    assert_eq!(r.last_send()["text"], KO.who_empty);
    r.say("배포").await;
    assert_eq!(r.last_send()["text"], KO.menu_text);
    assert!(r.host.creates.lock().unwrap().is_empty());
}

/// V-CTU-26: 접속자 — 나 제외, 노드별(내 노드 먼저), 참가자마다 단추.
#[tokio::test]
async fn who_lists_online_by_node() {
    let r = ready(true).await;
    r.set_online(vec![
        online(ME_ID, ME_NAME, "mac", true),
        online(REMOTE, "linux › User", "linux", true),
        online(AGENT, "빌드", "mac", false),
    ]);
    r.say(KO.menu_who).await;
    let s = r.last_send();
    let text = s["text"].as_str().unwrap();
    assert!(!text.contains(ME_NAME), "{text}");
    let mac = text.find("<b>mac</b>").expect(text);
    let linux = text.find("<b>linux</b>").expect(text);
    assert!(mac < linux, "내 노드가 먼저가 아니다: {text}");
    assert!(text.contains("빌드 · 에이전트"), "{text}");
    assert!(text.contains("linux › User · 사람"), "{text}");
    assert_eq!(inline_data(&s).len(), 2);
}

#[tokio::test]
async fn who_buttons_carry_names_only() {
    let r = ready(true).await;
    r.set_online(vec![online(AGENT, "빌드", "mac", false)]);
    r.say(KO.menu_who).await;
    let s = r.last_send();
    let text = s["text"].as_str().unwrap();
    assert!(
        text.starts_with("<b>접속자</b>\n누르면 개인채팅을 엽니다\n"),
        "{text}"
    );
    assert_eq!(s["reply_markup"]["inline_keyboard"][0][0]["text"], "빌드");
}

#[tokio::test]
async fn menu_follows_english_and_takes_both_keyboards() {
    let r = ready(true).await;
    *r.host.lang.lock().unwrap() = Lang::En;
    r.set_online(Vec::new());
    r.say("hello").await;
    assert_eq!(
        keyboard_texts(&r.last_send()),
        vec!["New room", "Online", "Notification types"]
    );
    for create in ["New room", "방 만들기"] {
        r.say(create).await;
        assert_eq!(r.last_send()["text"], "Send a name for the new room.");
    }
    for who in ["접속자", "Online"] {
        r.say(who).await;
        assert_eq!(r.last_send()["text"], "No one is online.");
    }
}

#[tokio::test]
async fn who_puts_my_agents_first_with_state() {
    let r = ready(true).await;
    let mine = |id: &str, name: &str, state: &str, window: &str| ChatOnline {
        state: state.into(),
        window: window.into(),
        ..online(id, name, "mac", false)
    };
    r.set_online(vec![
        online(ME_ID, ME_NAME, "mac", true),
        online("fpA-u3", "가람", "mac", true),
        online("fpB-a1", "linux › 가", "linux", false),
        online(REMOTE, "linux › User", "linux", true),
        mine("fpA-a1", "빌드", "working", "앱"),
        mine("fpA-a2", "빌드", "waiting", "서버"),
        mine("fpA-a3", "검토", "done", "앱"),
        mine("fpA-a4", "문서", "idle", "앱"),
        mine("fpA-a5", "새 탭", "", "앱"),
        ChatOnline {
            failed: true,
            ..mine("fpA-a6", "배포", "done", "앱")
        },
    ]);
    r.say(KO.menu_who).await;
    let s = r.last_send();
    assert_eq!(
        keyboard_texts(&s),
        [
            "검토 · 완료",
            "문서 · 멈춤",
            "배포 · 오류로 멈춤",
            "새 탭",
            "서버 › 빌드 · 기다림",
            "앱 › 빌드 · 작업 중",
            "가람",
            "linux › User",
            "linux › 가",
        ]
    );
    let text = s["text"].as_str().unwrap();
    assert!(text.contains("• 검토 · 에이전트 · 완료\n"), "{text}");
    assert!(text.contains("• 새 탭 · 에이전트\n"), "{text}");
    assert!(
        text.contains("• 서버 › 빌드 · 에이전트 · 기다림\n"),
        "{text}"
    );
}

#[tokio::test]
async fn direct_button_greets_in_the_topic() {
    let r = ready(true).await;
    r.set_online(vec![
        online(ME_ID, ME_NAME, "mac", true),
        ChatOnline {
            tool: "tool-A".into(),
            ..online(AGENT, "빌드", "mac", false)
        },
        online("fpB-a7", "linux › 검토", "linux", false),
    ]);
    r.say(KO.menu_who).await;
    let data = inline_data(&r.last_send());
    for (i, id, want) in [
        (0, AGENT, "여기에 쓰면 「빌드」 의 에이전트가 읽습니다."),
        (1, "fpB-a7", "여기에 쓰면 「linux › 검토」 에게 갑니다."),
    ] {
        r.press(&data[i]).await;
        r.set_rooms(Some(vec![room(&format!("d-{id}"), "방", true)]));
        r.sync().await;
        assert_eq!(r.last_send()["text"], want);
    }
}

/// V-CTU-26: 아무도 없으면 그렇게 답한다.
#[tokio::test]
async fn who_empty() {
    let r = ready(true).await;
    r.set_online(vec![online(ME_ID, ME_NAME, "mac", true)]);
    r.say(KO.menu_who).await;
    assert_eq!(r.last_send()["text"], KO.who_empty);
}

/// V-CTU-26: 단추는 상한까지만이다.
#[tokio::test]
async fn who_caps_buttons() {
    let r = ready(true).await;
    let many = (0..MENU_WHO_MAX + 5)
        .map(|i| online(&format!("fpA-a{i}"), &format!("a{i}"), "mac", false))
        .collect();
    r.set_online(many);
    r.say(KO.menu_who).await;
    assert_eq!(inline_data(&r.last_send()).len(), MENU_WHO_MAX);
}

/// V-CTU-27: 개인채팅 단추는 그 참가자와의 direct 다. 낡은 목록의 단추는 거절한다.
#[tokio::test]
async fn direct_button_opens_direct() {
    let r = ready(true).await;
    r.set_online(vec![online(AGENT, "빌드", "mac", false)]);
    r.say(KO.menu_who).await;
    let first = inline_data(&r.last_send())[0].clone();
    let _ = r.queued();
    r.press(&first).await;
    assert_eq!(
        r.host.directs.lock().unwrap().clone(),
        vec![AGENT.to_string()]
    );
    assert_eq!(r.last_answer(), KO.direct_opened);
    assert_eq!(r.queued(), 1, "맞추기를 넣지 않았다");
    r.say(KO.menu_who).await;
    r.press(&first).await;
    assert_eq!(
        r.host.directs.lock().unwrap().len(),
        1,
        "낡은 단추로 열었다"
    );
    assert_eq!(r.last_answer(), KO.who_stale);
}

/// FR-CTU-27: 허용 계정이 아니면 답하지 않는다.
#[tokio::test]
async fn stranger_is_ignored() {
    let r = ready(true).await;
    let mut m = msg(KO.menu_create);
    m.from = Some(User {
        id: 77,
        ..User::default()
    });
    r.b.handle_update(Update {
        message: Some(m),
        ..Update::default()
    })
    .await;
    assert!(r.calls().is_empty());
}
