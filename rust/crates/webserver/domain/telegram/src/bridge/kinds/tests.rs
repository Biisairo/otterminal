use super::*;
use crate::bridge::chatrig::*;
use crate::texts::{KO, Lang};

const NAMES: [&str; 6] = [
    "에이전트 알림",
    "완료",
    "오류",
    "질문",
    "권한 요청",
    "입력 대기",
];

fn rows(v: &Value) -> Vec<(String, String)> {
    v["reply_markup"]["inline_keyboard"]
        .as_array()
        .expect("단추가 없다")
        .iter()
        .map(|row| {
            let row = row.as_array().unwrap();
            assert_eq!(row.len(), 1, "한 줄에 하나가 아니다");
            (
                row[0]["text"].as_str().unwrap().to_owned(),
                row[0]["callback_data"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

fn labels(v: &Value) -> Vec<String> {
    rows(v).into_iter().map(|(text, _)| text).collect()
}

fn want(off: &[&str]) -> Vec<String> {
    NAMES
        .iter()
        .map(|n| format!("{n}: {}", if off.contains(n) { "끔" } else { "켬" }))
        .collect()
}

fn edited(r: &Rig) -> Option<Value> {
    r.calls()
        .into_iter()
        .rev()
        .find(|c| c.method == "editMessageText")
        .map(|c| c.body)
}

fn data_for(v: &Value, name: &str) -> String {
    rows(v)
        .into_iter()
        .find(|(text, _)| text.starts_with(&format!("{name}:")))
        .expect("그 줄이 없다")
        .1
}

#[tokio::test]
async fn opens_with_and_without_topics() {
    for topics in [true, false] {
        let r = rig_with(topics).await;
        r.say("안녕").await;
        r.press(KINDS_DATA).await;
        assert_eq!(r.last_answer(), KO.menu_kinds);
        let s = r.last_send();
        assert_eq!(s["chat_id"], ME);
        assert_eq!(s["text"], KO.kinds_text, "topics={topics}");
        assert_eq!(labels(&s), want(&[]), "topics={topics}");
        r.reset();
        r.say(KO.menu_kinds).await;
        assert_eq!(labels(&r.last_send()), want(&[]), "topics={topics}");
        *r.host.lang.lock().unwrap() = Lang::En;
        r.say(KO.menu_kinds).await;
        assert_eq!(labels(&r.last_send())[0], "Agent notifications: On");
    }
}

#[tokio::test]
async fn pairing_reply_carries_the_button() {
    for topics in [true, false] {
        let r = rig_with(topics).await;
        let (code, _) = r.b.pairing().issue();
        r.say(&format!("/pair {code}")).await;
        let s = r.last_send();
        assert_eq!(s["text"], KO.paired);
        let all = s["reply_markup"]["inline_keyboard"].to_string();
        assert!(all.contains(KINDS_DATA), "{all}");
        assert_eq!(all.contains(KO.menu_who), topics, "{all}");
    }
}

#[tokio::test]
async fn press_sets_one_kind_and_redraws() {
    let r = rig_with(false).await;
    r.st.set_alarm_kinds_off(&["error".into()]).unwrap();
    r.say(KO.menu_kinds).await;
    let first = r.last_send();
    assert_eq!(labels(&first), want(&["오류"]));
    let done = data_for(&first, "완료");
    r.press(&done).await;
    assert_eq!(r.st.config().alarm_kinds_off, ["done", "error"]);
    assert_eq!(r.last_answer(), "완료: 끔");
    let e = edited(&r).expect("글을 다시 그리지 않았다");
    assert_eq!((&e["chat_id"], &e["message_id"]), (&json!(ME), &json!(3)));
    assert_eq!(labels(&e), want(&["완료", "오류"]));
    assert_eq!(*r.host.alarm_changes.lock().unwrap(), 1);
    r.press(&done).await;
    assert_eq!(
        r.st.config().alarm_kinds_off,
        ["done", "error"],
        "오래된 단추가 값을 뒤집었다"
    );
    r.press(&data_for(&e, "완료")).await;
    assert_eq!(r.st.config().alarm_kinds_off, ["error"]);
    assert_eq!(r.last_answer(), "완료: 켬");
}

#[tokio::test]
async fn old_message_redraws_every_row() {
    let r = rig_with(true).await;
    r.say(KO.menu_kinds).await;
    let old = r.last_send();
    r.st.set_alarm_kinds_off(&["waiting".into()]).unwrap();
    r.press(&data_for(&old, "질문")).await;
    assert_eq!(
        labels(&edited(&r).unwrap()),
        want(&["질문", "입력 대기"]),
        "PC 가 바꾼 값이 보이지 않는다"
    );
}

#[tokio::test]
async fn all_off_is_told_and_kinds_still_change() {
    let r = rig_with(false).await;
    r.say(KO.menu_kinds).await;
    let first = r.last_send();
    assert!(!first["text"].as_str().unwrap().contains(KO.kinds_all_off));
    r.press(&data_for(&first, "에이전트 알림")).await;
    assert!(r.st.config().alarms_off);
    assert_eq!(r.last_answer(), "에이전트 알림: 끔");
    let e = edited(&r).unwrap();
    assert_eq!(
        KO.kinds_all_off,
        "에이전트 알림이 꺼져 있어 아래 종류도 오지 않습니다."
    );
    assert!(e["text"].as_str().unwrap().contains(KO.kinds_all_off));
    assert_eq!(labels(&e), want(&["에이전트 알림"]));
    r.press(&data_for(&e, "권한 요청")).await;
    assert_eq!(r.st.config().alarm_kinds_off, ["permission"]);
    r.press(&data_for(&e, "에이전트 알림")).await;
    assert!(!r.st.config().alarms_off);
    let e = edited(&r).unwrap();
    assert!(!e["text"].as_str().unwrap().contains(KO.kinds_all_off));
    assert_eq!(labels(&e), want(&["권한 요청"]));
}

#[tokio::test]
async fn save_failure_is_told_and_changes_nothing() {
    let r = rig_with(false).await;
    r.say(KO.menu_kinds).await;
    let first = r.last_send();
    let blocker = r.dir.path().join("file");
    std::fs::write(&blocker, b"").unwrap();
    r.st.set_path(blocker.join("telegram.json"));
    for name in ["에이전트 알림", "오류"] {
        r.press(&data_for(&first, name)).await;
        assert_eq!(r.last_answer(), KO.kinds_failed, "{name}");
    }
    let c = r.st.config();
    assert!(!c.alarms_off && c.alarm_kinds_off.is_empty());
    assert_eq!(edited(&r), None);
    assert_eq!(*r.host.alarm_changes.lock().unwrap(), 0);
}

#[tokio::test]
async fn unknown_data_is_not_ours() {
    let r = rig_with(true).await;
    for data in ["ak:other:off", "ak:done:maybe", "ak:done", "ak:"] {
        r.press(data).await;
        assert_eq!(r.last_answer(), KO.unsupported_button, "{data}");
    }
    assert!(r.st.config().alarm_kinds_off.is_empty());
}

#[tokio::test]
async fn name_ends_a_pending_input() {
    let r = rig_with(true).await;
    r.say(KO.menu_create).await;
    r.say(KO.menu_kinds).await;
    r.say("배포").await;
    assert_eq!(r.last_send()["text"], KO.menu_text);
    assert!(r.host.creates.lock().unwrap().is_empty());
}
