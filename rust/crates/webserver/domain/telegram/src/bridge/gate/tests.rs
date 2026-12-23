use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::Duration;

use otter_shared_fanout::CancellationToken;
use serde_json::Value;
use tokio::sync::Semaphore;

use crate::bridge::chatrig::*;
use crate::bridge::{ChatPost, QUEUE_SIZE};

const TOO_MANY: &str = r#"{"ok":false,"error_code":429,"description":"Too Many Requests","parameters":{"retry_after":5}}"#;
const BROKEN: &str = r#"{"ok":false,"error_code":500,"description":"Internal Server Error"}"#;
const WAIT_MAX: Duration = Duration::from_secs(5);
const STEP: Duration = Duration::from_millis(5);
const QUIET: Duration = Duration::from_millis(150);

struct Held {
    sleeping: Arc<AtomicUsize>,
    release: Arc<Semaphore>,
}

fn hold_sleep(r: &Rig) -> Held {
    let sleeping = Arc::new(AtomicUsize::new(0));
    let release = Arc::new(Semaphore::new(0));
    let (n, s) = (Arc::clone(&sleeping), Arc::clone(&release));
    *r.b.sleep.lock().unwrap() = Arc::new(move |_| {
        let s = Arc::clone(&s);
        n.fetch_add(1, Ordering::SeqCst);
        Box::pin(async move {
            s.acquire().await.unwrap().forget();
        })
    });
    Held { sleeping, release }
}

async fn until(what: &str, ok: impl Fn() -> bool) {
    let end = std::time::Instant::now() + WAIT_MAX;
    while !ok() {
        assert!(std::time::Instant::now() < end, "{what}");
        tokio::time::sleep(STEP).await;
    }
}

fn sends(r: &Rig) -> Vec<Value> {
    r.calls()
        .into_iter()
        .filter(|c| c.method == "sendMessage")
        .map(|c| c.body)
        .collect()
}

fn is_alarm(b: &Value) -> bool {
    b.get("message_thread_id").is_none()
}

fn post(text: &str) -> ChatPost {
    ChatPost {
        room: "r1".into(),
        from: "fpA-a7".into(),
        from_label: "mac/빌드".into(),
        text: text.into(),
        ..ChatPost::default()
    }
}

async fn ready() -> Rig {
    let r = rig().await;
    r.set_rooms(Some(vec![room("r1", "설계", true)]));
    r.sync().await;
    r.reset();
    r
}

#[tokio::test]
async fn alarm_goes_first_when_limit_lifts() {
    let r = ready().await;
    let held = hold_sleep(&r);
    r.fail("sendMessage", 429, TOO_MANY);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    for t in ["글1", "글2", "글3"] {
        r.b.on_chat_post(post(t));
    }
    until("429 를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    r.b.on_attention("tool-A", "done");
    r.b.on_notice("알림글");
    tokio::time::sleep(QUIET).await;
    assert_eq!(sends(&r).len(), 1, "한도를 지키지 않았다");
    held.release.add_permits(1);
    until("다 보내지 않았다", || sends(&r).len() == 6).await;
    let got = sends(&r);
    assert!(is_alarm(&got[1]) && is_alarm(&got[2]), "{got:?}");
    for (b, want) in got[3..].iter().zip(["글1", "글2", "글3"]) {
        assert!(!is_alarm(b));
        assert!(b["text"].as_str().unwrap().contains(want), "{got:?}");
    }
    cancel.cancel();
    run.await.unwrap();
}

#[tokio::test]
async fn alarm_limit_holds_chat_too() {
    let r = ready().await;
    let held = hold_sleep(&r);
    r.fail("sendMessage", 429, TOO_MANY);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    r.b.on_attention("tool-A", "done");
    until("429 를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    r.b.on_chat_post(post("글1"));
    tokio::time::sleep(QUIET).await;
    assert_eq!(sends(&r).len(), 1, "한도를 지키지 않았다");
    held.release.add_permits(1);
    until("다 보내지 않았다", || sends(&r).len() == 3).await;
    let got = sends(&r);
    assert!(is_alarm(&got[1]) && !is_alarm(&got[2]), "{got:?}");
    cancel.cancel();
    run.await.unwrap();
}

#[tokio::test]
async fn alarm_does_not_wait_for_chat_retry() {
    let r = ready().await;
    let held = hold_sleep(&r);
    r.fail("sendMessage", 500, BROKEN);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    r.b.on_chat_post(post("글1"));
    until("다시 보내기를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    r.b.on_attention("tool-A", "done");
    until("알림이 채팅의 재시도를 기다린다", || {
        sends(&r).len() == 2
    })
    .await;
    assert!(is_alarm(&sends(&r)[1]));
    held.release.add_permits(1);
    until("채팅을 다시 보내지 않았다", || {
        sends(&r).len() == 3
    })
    .await;
    cancel.cancel();
    run.await.unwrap();
}

#[tokio::test]
async fn full_chat_queue_keeps_alarm() {
    let r = ready().await;
    for i in 0..QUEUE_SIZE + 10 {
        r.b.on_chat_post(post(&format!("글{i}")));
    }
    r.b.on_attention("tool-A", "done");
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    until("보내지 않았다", || !sends(&r).is_empty()).await;
    assert!(is_alarm(&sends(&r)[0]), "밀린 채팅보다 늦었다");
    cancel.cancel();
    run.await.unwrap();
}

#[tokio::test]
async fn run_ends_with_alarms_left() {
    let r = ready().await;
    let held = hold_sleep(&r);
    r.fail("sendMessage", 429, TOO_MANY);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    r.b.on_chat_post(post("글1"));
    until("429 를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    for _ in 0..20 {
        r.b.on_attention("tool-A", "done");
    }
    cancel.cancel();
    held.release.add_permits(1);
    tokio::time::timeout(WAIT_MAX, run)
        .await
        .expect("끝나지 않는다")
        .unwrap();
}

#[tokio::test]
async fn turned_off_while_waiting_sends_nothing() {
    let r = ready().await;
    let held = hold_sleep(&r);
    r.fail("sendMessage", 429, TOO_MANY);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    r.b.on_chat_post(post("글1"));
    until("429 를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    r.b.on_attention("tool-A", "done");
    r.b.on_attention_clear("tool-A");
    r.st.set_enabled(false).unwrap();
    held.release.add_permits(1);
    tokio::time::sleep(QUIET).await;
    assert_eq!(sends(&r).len(), 1, "꺼진 뒤에 보냈다");
    cancel.cancel();
    run.await.unwrap();
}

fn lost_notes(r: &Rig) -> Vec<(i64, String)> {
    sends(r)
        .iter()
        .filter(|b| b["text"].as_str().unwrap().contains("올리지 못했습니다"))
        .map(|b| {
            (
                b["message_thread_id"].as_i64().unwrap(),
                b["text"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

#[tokio::test]
async fn dropped_posts_are_told_once_per_room() {
    let r = rig().await;
    r.set_rooms(Some(vec![
        room("r1", "설계", true),
        room("r2", "검토", true),
    ]));
    r.sync().await;
    r.reset();
    for i in 0..QUEUE_SIZE {
        r.b.on_chat_post(post(&format!("글{i}")));
    }
    for _ in 0..3 {
        r.b.on_chat_post(post("버림"));
    }
    r.b.on_chat_post(ChatPost {
        room: "r2".into(),
        ..post("버림")
    });
    r.fail("sendMessage", 429, TOO_MANY);
    let held = hold_sleep(&r);
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&r.b).run(cancel.clone()));
    until("429 를 기다리지 않는다", || {
        held.sleeping.load(Ordering::SeqCst) == 1
    })
    .await;
    assert!(lost_notes(&r).is_empty());
    held.release.add_permits(1);
    until("버린 수를 알리지 않았다", || {
        lost_notes(&r).len() == 2
    })
    .await;
    let mut got = lost_notes(&r);
    got.sort();
    assert_eq!(
        got,
        [
            (
                THREAD_BASE + 1,
                "글 3건을 올리지 못했습니다. PC 에서 확인하세요".to_owned()
            ),
            (
                THREAD_BASE + 2,
                "글 1건을 올리지 못했습니다. PC 에서 확인하세요".to_owned()
            ),
        ]
    );
    assert_eq!(sends(&r).len(), QUEUE_SIZE + 3);
    r.b.on_chat_post(post("다음"));
    until("다음 글을 보내지 않았다", || {
        sends(&r).len() == QUEUE_SIZE + 4
    })
    .await;
    tokio::time::sleep(QUIET).await;
    assert_eq!(lost_notes(&r).len(), 2, "되풀이해 알렸다");
    cancel.cancel();
    run.await.unwrap();
}

#[tokio::test]
async fn failed_lost_note_is_told_later() {
    let r = ready().await;
    r.b.lock().lost.insert("r1".into(), 2);
    r.b.lock().lost.insert("r9".into(), 1);
    hold_sleep(&r).release.add_permits(10);
    r.fail("sendMessage", 500, BROKEN);
    r.fail("sendMessage", 500, BROKEN);
    let c = r.st.config();
    r.b.tell_lost(&c).await;
    assert_eq!(r.b.lock().lost.get("r1"), Some(&2));
    assert!(
        !r.b.lock().lost.contains_key("r9"),
        "토픽이 없는 방을 남겼다"
    );
    r.reset();
    r.b.tell_lost(&c).await;
    assert_eq!(lost_notes(&r).len(), 1);
    assert!(r.b.lock().lost.is_empty());
}
