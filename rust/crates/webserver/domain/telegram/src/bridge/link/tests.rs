use std::collections::VecDeque;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::{Duration, Instant};

use time::OffsetDateTime;
use tokio::task::JoinHandle;

use super::*;
use crate::bridge::{CancellationToken, Host, Location};
use crate::client::ApiError;
use crate::config::Store;
use crate::testsrv::{self, Server};

const WAIT: Duration = Duration::from_secs(5);
const EMPTY: &str = r#"{"ok":true,"result":[]}"#;

#[derive(Default)]
struct LinkHost {
    changes: AtomicUsize,
}

impl Host for LinkHost {
    fn last_browser_input(&self, _: &str) -> Option<OffsetDateTime> {
        None
    }
    fn location(&self, _: &str) -> Location {
        Location::default()
    }
    fn attend(&self, _: &str, _: bool) {}
    fn link_changed(&self) {
        self.changes.fetch_add(1, Ordering::SeqCst);
    }
}

#[derive(Default)]
struct Script {
    answers: VecDeque<(u16, &'static str)>,
    asks: Vec<(i64, i64)>,
}

struct Rig {
    b: Arc<Bridge>,
    st: Arc<Store>,
    host: Arc<LinkHost>,
    script: Arc<StdMutex<Script>>,
    cancel: CancellationToken,
    run: JoinHandle<()>,
    _dir: tempfile::TempDir,
    _srv: Server,
}

async fn rig(answers: &[(u16, &'static str)]) -> Rig {
    let script = Arc::new(StdMutex::new(Script {
        answers: answers.iter().copied().collect(),
        asks: Vec::new(),
    }));
    let s = Arc::clone(&script);
    let srv = testsrv::serve(Arc::new(move |_, raw| {
        let s = Arc::clone(&s);
        Box::pin(async move {
            let v: serde_json::Value = serde_json::from_slice(&raw).unwrap();
            let next = {
                let mut g = s.lock().unwrap();
                g.asks.push((
                    v["offset"].as_i64().unwrap(),
                    v["timeout"].as_i64().unwrap(),
                ));
                g.answers.pop_front()
            };
            if let Some((code, body)) = next {
                return (code, body.to_owned());
            }
            if v["timeout"] != 0 {
                tokio::time::sleep(WAIT * 2).await;
            }
            (200, EMPTY.to_owned())
        })
    }))
    .await;
    let dir = tempfile::tempdir().unwrap();
    let st = Arc::new(Store::open(dir.path().join("telegram.json")));
    st.set_token("1:one", "one_bot").unwrap();
    st.set_enabled(true).unwrap();
    let host = Arc::new(LinkHost::default());
    let b = Bridge::new(
        Arc::clone(&st),
        host.clone(),
        &srv.url,
        Arc::new(|| OffsetDateTime::UNIX_EPOCH),
    );
    let cancel = CancellationToken::new();
    let run = tokio::spawn(Arc::clone(&b).run(cancel.clone()));
    Rig {
        b,
        st,
        host,
        script,
        cancel,
        run,
        _dir: dir,
        _srv: srv,
    }
}

impl Rig {
    async fn until(&self, what: &str, ok: impl Fn(&Rig) -> bool) {
        let deadline = Instant::now() + WAIT;
        while !ok(self) {
            assert!(Instant::now() < deadline, "{what}: {:?}", self.b.link());
            tokio::time::sleep(Duration::from_millis(5)).await;
        }
    }
    fn changes(&self) -> usize {
        self.host.changes.load(Ordering::SeqCst)
    }
    fn asks(&self) -> Vec<(i64, i64)> {
        self.script.lock().unwrap().asks.clone()
    }
    async fn stop(self) {
        self.cancel.cancel();
        self.run.await.unwrap();
    }
}

#[test]
fn errors_map_to_reasons() {
    let api = |code: i64| {
        Error::Api(ApiError {
            code,
            description: String::new(),
            retry_after: 0,
        })
    };
    for (e, want) in [
        (api(401), Some(Link::TokenRejected)),
        (api(404), Some(Link::TokenRejected)),
        (api(409), Some(Link::Conflict)),
        (api(429), None),
        (api(500), Some(Link::Unreachable)),
        (Error::Other("dns".into()), Some(Link::Unreachable)),
    ] {
        assert_eq!(Link::of(&e), want, "{e}");
    }
}

#[tokio::test]
async fn first_poll_answers_at_once_then_waits_long() {
    let r = rig(&[]).await;
    r.until("연결", |r| r.b.link() == Some(Link::Connected))
        .await;
    r.until("긴 기다림", |r| r.asks().len() == 2).await;
    assert_eq!(r.asks(), [(0, 0), (0, 50)]);
    assert_eq!(r.changes(), 1);
    r.stop().await;
}

#[tokio::test]
async fn repeated_reason_is_pushed_once() {
    const GONE: &str = r#"{"ok":false,"error_code":401,"description":"Unauthorized"}"#;
    let r = rig(&[(401, GONE), (401, GONE)]).await;
    r.until("거절", |r| r.b.link() == Some(Link::TokenRejected))
        .await;
    r.until("되풀이", |r| r.asks().len() >= 2).await;
    assert_eq!(r.changes(), 1);
    r.until("회복", |r| r.b.link() == Some(Link::Connected))
        .await;
    assert_eq!(r.changes(), 2);
    r.stop().await;
}

#[tokio::test]
async fn conflict_clears_only_after_a_full_wait() {
    const BUSY: &str = r#"{"ok":false,"error_code":409,"description":"Conflict"}"#;
    let r = rig(&[(200, EMPTY), (409, BUSY)]).await;
    r.until("충돌", |r| r.b.link() == Some(Link::Conflict))
        .await;
    r.until("다시 받기", |r| r.asks().len() >= 3).await;
    assert_eq!(r.asks()[2].1, 50);
    assert_eq!(r.b.link(), Some(Link::Conflict));
    r.stop().await;
}

#[tokio::test]
async fn new_token_restarts_poll_from_zero() {
    const ONE: &str = r#"{"ok":true,"result":[{"update_id":900}]}"#;
    let r = rig(&[(200, ONE)]).await;
    r.until("긴 기다림", |r| r.asks().last() == Some(&(901, 50)))
        .await;
    r.st.set_token("2:two", "two_bot").unwrap();
    assert_eq!(r.b.link(), None, "앞 봇의 상태를 보였다");
    r.b.config_changed();
    r.until("새 봇", |r| r.b.link() == Some(Link::Connected))
        .await;
    assert_eq!(r.asks()[2], (0, 0));
    r.stop().await;
}

#[tokio::test]
async fn off_has_no_link_and_stops_asking() {
    let r = rig(&[]).await;
    r.until("긴 기다림", |r| r.asks().len() == 2).await;
    r.st.set_enabled(false).unwrap();
    r.b.config_changed();
    assert_eq!(r.b.link(), None);
    tokio::time::sleep(Duration::from_millis(100)).await;
    assert_eq!(r.asks().len(), 2, "꺼졌는데 물었다");
    r.st.set_enabled(true).unwrap();
    r.b.config_changed();
    r.until("다시 켬", |r| r.asks().len() >= 3).await;
    r.stop().await;
}
