use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use otter_shared_updatecheck::Snapshot;

use super::fakes::FakeUpdates;
use super::support::*;
use crate::{Deps, Server, ServerOps};

const WAIT: Duration = Duration::from_secs(3);

#[derive(Default)]
struct FakeOps {
    install_refusal: Option<&'static str>,
    install_error: Option<String>,
    held: Mutex<bool>,
    free: Condvar,
    installs: AtomicUsize,
    restart_refusal: Option<&'static str>,
    ready_error: Option<String>,
    restart_error: Option<String>,
    restarts: AtomicUsize,
}

impl FakeOps {
    fn hold(self) -> FakeOps {
        *self.held.lock().unwrap() = true;
        self
    }

    fn release(&self) {
        *self.held.lock().unwrap() = false;
        self.free.notify_all();
    }
}

impl ServerOps for FakeOps {
    fn install_refusal(&self) -> Option<&'static str> {
        self.install_refusal
    }

    fn install(&self) -> Result<String, String> {
        self.installs.fetch_add(1, Ordering::SeqCst);
        let mut held = self.held.lock().unwrap();
        while *held {
            held = self.free.wait(held).unwrap();
        }
        match &self.install_error {
            Some(e) => Err(e.clone()),
            None => Ok("v1.2.0".to_owned()),
        }
    }

    fn restart_refusal(&self) -> Option<&'static str> {
        self.restart_refusal
    }

    fn restart_log(&self) -> String {
        "/h/restart.log".to_owned()
    }

    fn restart_ready(&self) -> Result<(), String> {
        self.ready_error.clone().map_or(Ok(()), Err)
    }

    fn restart(&self) -> Result<(), String> {
        self.restarts.fetch_add(1, Ordering::SeqCst);
        self.restart_error.clone().map_or(Ok(()), Err)
    }
}

struct Env {
    srv: Arc<Server>,
    ops: Arc<FakeOps>,
    updates: Arc<FakeUpdates>,
    _d: tempfile::TempDir,
}

fn env(ops: FakeOps) -> Env {
    let d = tempfile::tempdir().unwrap();
    let ops = Arc::new(ops);
    let updates = Arc::new(FakeUpdates {
        snap: Mutex::new(Snapshot {
            current: "v1.0.0".to_owned(),
            ..Snapshot::default()
        }),
        ..FakeUpdates::default()
    });
    let srv = server(
        d.path(),
        Deps {
            updates: Some(updates.clone()),
            ops: Some(ops.clone()),
            ..Deps::default()
        },
    );
    Env {
        srv,
        ops,
        updates,
        _d: d,
    }
}

impl Env {
    async fn view(&self) -> serde_json::Value {
        get(&self.srv, "/api/update").await.json()
    }

    async fn until(&self, what: &str, f: impl Fn(&serde_json::Value) -> bool) -> serde_json::Value {
        let start = std::time::Instant::now();
        loop {
            let v = self.view().await;
            if f(&v) {
                return v;
            }
            assert!(start.elapsed() < WAIT, "{what}: {v}");
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    }
}

#[tokio::test]
async fn view_says_what_can_be_done() {
    let e = env(FakeOps::default());
    let v = e.view().await;
    assert_eq!(v["current"], "v1.0.0");
    assert_eq!(v["install"], serde_json::json!({"ok": true}));
    assert_eq!(
        v["restart"],
        serde_json::json!({"ok": true, "log": "/h/restart.log"})
    );
    let e = env(FakeOps {
        install_refusal: Some("not_writable"),
        restart_refusal: Some("kills_daemon"),
        ..FakeOps::default()
    });
    let v = e.view().await;
    assert_eq!(
        v["install"],
        serde_json::json!({"ok": false, "reason": "not_writable"})
    );
    assert_eq!(v["restart"]["ok"], false);
    assert_eq!(v["restart"]["reason"], "kills_daemon");
}

#[tokio::test]
async fn check_goes_out_only_when_asked() {
    let e = env(FakeOps::default());
    e.view().await;
    assert_eq!(e.updates.checks.load(Ordering::SeqCst), 0);
    let r = post_json(&e.srv, "/api/update/check", "{}").await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(r.json()["current"], "v1.0.0");
    assert_eq!(e.updates.checks.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn install_runs_once_and_does_not_restart() {
    let e = env(FakeOps::default().hold());
    let r = post_json(
        &e.srv,
        "/api/update/install",
        r#"{"version":"v0.0.1","url":"https://evil.example/x","path":"/etc/passwd"}"#,
    )
    .await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert_eq!(r.json()["install"]["busy"], true);
    let again = post_json(&e.srv, "/api/update/install", "{}").await;
    assert_eq!(again.status, 409);
    assert_eq!(again.header("X-Error-Code"), "update_busy");
    let restart = post_json(&e.srv, "/api/server/restart", "{}").await;
    assert_eq!(restart.status, 409);
    assert_eq!(restart.header("X-Error-Code"), "update_busy");
    assert_eq!(get(&e.srv, "/api/ping").await.status, 200);
    e.ops.release();
    let v = e
        .until("설치가 끝나지 않았다", |v| {
            v["install"]["installed"] == "v1.2.0"
        })
        .await;
    assert!(v["install"].get("busy").is_none(), "{v}");
    assert_eq!(e.ops.installs.load(Ordering::SeqCst), 1);
    assert_eq!(e.ops.restarts.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn install_failure_is_shown_and_can_be_retried() {
    let e = env(FakeOps {
        install_error: Some("해시가 다릅니다".to_owned()),
        ..FakeOps::default()
    });
    assert_eq!(
        post_json(&e.srv, "/api/update/install", "{}").await.status,
        202
    );
    let v = e
        .until("실패가 보이지 않는다", |v| {
            v["install"]["error"] == "해시가 다릅니다"
        })
        .await;
    assert!(v["install"].get("installed").is_none(), "{v}");
    assert_eq!(
        post_json(&e.srv, "/api/update/install", "{}").await.status,
        202
    );
}

#[tokio::test]
async fn refused_install_never_starts() {
    let e = env(FakeOps {
        install_refusal: Some("build_dir"),
        ..FakeOps::default()
    });
    let r = post_json(&e.srv, "/api/update/install", "{}").await;
    assert_eq!(r.status, 409);
    assert_eq!(r.header("X-Error-Code"), "update_refused");
    assert_eq!(e.ops.installs.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn restart_happens_after_the_answer() {
    let e = env(FakeOps::default());
    let r = post_json(&e.srv, "/api/server/restart", "{}").await;
    assert_eq!(r.status, 202, "{}", r.body);
    assert_eq!(r.json()["restart"]["busy"], true);
    assert_eq!(e.ops.restarts.load(Ordering::SeqCst), 0);
    let again = post_json(&e.srv, "/api/server/restart", "{}").await;
    assert_eq!(again.status, 409);
    assert_eq!(again.header("X-Error-Code"), "restart_busy");
    let install = post_json(&e.srv, "/api/update/install", "{}").await;
    assert_eq!(install.status, 409);
    assert_eq!(install.header("X-Error-Code"), "restart_busy");
    let start = std::time::Instant::now();
    while e.ops.restarts.load(Ordering::SeqCst) == 0 {
        assert!(start.elapsed() < WAIT, "다시 시작하지 않았다");
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    assert_eq!(e.ops.restarts.load(Ordering::SeqCst), 1);
}

#[tokio::test]
async fn refused_restart_never_runs() {
    let e = env(FakeOps {
        restart_refusal: Some("kills_daemon"),
        ..FakeOps::default()
    });
    let r = post_json(&e.srv, "/api/server/restart", "{}").await;
    assert_eq!(r.status, 409);
    assert_eq!(r.header("X-Error-Code"), "restart_refused");
    tokio::time::sleep(crate::server_ops::RESTART_AFTER * 2).await;
    assert_eq!(e.ops.restarts.load(Ordering::SeqCst), 0);
}

#[tokio::test]
async fn restart_that_cannot_start_keeps_the_server() {
    let e = env(FakeOps {
        ready_error: Some("실행 파일이 없습니다".to_owned()),
        ..FakeOps::default()
    });
    let r = post_json(&e.srv, "/api/server/restart", "{}").await;
    assert_eq!(r.status, 500);
    assert_eq!(r.header("X-Error-Code"), "restart_failed");
    assert!(r.body.contains("실행 파일이 없습니다"), "{}", r.body);
    assert_eq!(e.ops.restarts.load(Ordering::SeqCst), 0);
    let e = env(FakeOps {
        restart_error: Some("fork 실패".to_owned()),
        ..FakeOps::default()
    });
    assert_eq!(
        post_json(&e.srv, "/api/server/restart", "{}").await.status,
        202
    );
    let v = e
        .until("오류가 보이지 않는다", |v| {
            v["restart"]["error"] == "fork 실패"
        })
        .await;
    assert!(v["restart"].get("busy").is_none(), "{v}");
}

#[tokio::test(start_paused = true)]
async fn restart_that_never_takes_over_is_reported() {
    let e = env(FakeOps::default());
    post_json(&e.srv, "/api/server/restart", "{}").await;
    tokio::time::sleep(crate::server_ops::RESTART_LIMIT + Duration::from_secs(1)).await;
    let v = e.view().await;
    assert!(v["restart"].get("busy").is_none(), "{v}");
    assert!(
        v["restart"]["error"]
            .as_str()
            .is_some_and(|s| !s.is_empty()),
        "{v}"
    );
}

#[tokio::test]
async fn routes_need_ops() {
    let d = tempfile::tempdir().unwrap();
    let s = server(d.path(), Deps::default());
    for p in [
        "/api/update/check",
        "/api/update/install",
        "/api/server/restart",
    ] {
        assert_eq!(post_json(&s, p, "{}").await.status, 503, "{p}");
    }
}

#[tokio::test]
async fn gate_decides_who_not_loopback() {
    for p in [
        "/api/update/check",
        "/api/update/install",
        "/api/server/restart",
    ] {
        let e = env(FakeOps::default());
        let json = ("Content-Type", "application/json");
        let access = e.srv.access.clone().unwrap();
        quiet(&access);
        let allow = |ip: &str| {
            access
                .set_config(cfg(true, vec![entry(ip)], Vec::new()))
                .unwrap()
        };
        allow("10.9.9.9");
        let far = call(&e.srv, "POST", p, &[json], "{}", "10.1.2.3:5000").await;
        assert_eq!(far.status, 403, "{p} {}", far.body);
        allow("10.1.2.3");
        let far = call(&e.srv, "POST", p, &[json], "{}", "10.1.2.3:5000").await;
        assert!(far.status < 300, "{p} {} {}", far.status, far.body);
        let evil = call(
            &e.srv,
            "POST",
            p,
            &[json, ("Origin", "https://evil.example")],
            "{}",
            LOCAL,
        )
        .await;
        assert_eq!(evil.status, 403, "{p}");
    }
}
