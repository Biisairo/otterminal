use std::fs::OpenOptions;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use otter_shared_agentrec::ActivityReport;
use otter_shared_cadence::TURN_CHECK_EVERY;
use serde_json::{Value, json};

use super::attnenv::*;
use crate::attention::{AttentionDaemon, DaemonCallError};

#[derive(Default)]
struct Judge(Mutex<Vec<Value>>);

impl AttentionDaemon for Judge {
    fn judges(&self) -> bool {
        true
    }
    fn report(&self, _: &str, body: &[u8]) -> Result<(), DaemonCallError> {
        self.0
            .lock()
            .unwrap()
            .push(serde_json::from_slice(body).unwrap());
        Ok(())
    }
    fn attend(&self, _: &str, _: bool) -> Result<(), DaemonCallError> {
        Ok(())
    }
    fn attend_all(&self) -> Result<i64, DaemonCallError> {
        Ok(0)
    }
}

struct Tab {
    env: Env,
    dir: tempfile::TempDir,
}

fn tab(env: Env) -> Tab {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("rollout"), "").unwrap();
    Tab { env, dir }
}

impl Tab {
    fn record(&self) -> PathBuf {
        self.dir.path().join("rollout")
    }

    fn report(&self, agent: &str, state: &str, hook: &str, turn: &str) {
        let got = self.env.srv.apply_activity_report(&ActivityReport {
            tool_id: "p1".into(),
            state: state.into(),
            agent: agent.into(),
            session_id: "s1".into(),
            hook: hook.into(),
            prompt_id: turn.into(),
            transcript: self.record().to_string_lossy().into_owned(),
            ..Default::default()
        });
        assert_eq!(got, None);
    }

    fn end_turn(&self, turn: &str, error: Value) {
        let line = json!({"type":"event_msg","payload":{"type":"task_complete","turn_id":turn,"error":error}});
        let mut f = OpenOptions::new().append(true).open(self.record()).unwrap();
        writeln!(f, "{line}").unwrap();
    }

    fn shown(&self) -> (String, String, bool) {
        let a = self.env.srv.attention().activity("p1").unwrap();
        (a.state, a.detail, a.failed)
    }
}

fn working() -> (String, String, bool) {
    ("working".into(), String::new(), false)
}

async fn one_check() {
    tokio::time::sleep(TURN_CHECK_EVERY + Duration::from_millis(500)).await;
}

#[tokio::test]
async fn a_failed_turn_that_sends_no_hook_is_noticed() {
    let t = tab(tracked(&["p1"]));
    t.end_turn("t0", json!({"message":"앞 턴의 오류"}));
    t.report("codex", "working", "UserPromptSubmit", "t1");
    one_check().await;
    assert_eq!(t.shown(), working());
    t.end_turn("t1", json!({"message":"한도를 넘었다"}));
    one_check().await;
    assert_eq!(t.shown(), ("done".into(), "한도를 넘었다".into(), true));
    t.report("codex", "working", "UserPromptSubmit", "t2");
    one_check().await;
    assert_eq!(t.shown(), working());
}

#[tokio::test]
async fn a_turn_stopped_without_a_hook_is_noticed() {
    let t = tab(tracked(&["p1"]));
    t.report("codex", "waiting", "PreToolUse", "t1");
    let line = json!({"type":"event_msg","payload":{"type":"turn_aborted","turn_id":"t1","reason":"interrupted"}});
    std::fs::write(t.record(), format!("{line}\n")).unwrap();
    one_check().await;
    let a = t.env.srv.attention().activity("p1").unwrap();
    assert_eq!((a.state.as_str(), a.failed), ("idle", false));
    assert_eq!(a.interrupt.unwrap().source, "other");
}

#[tokio::test]
async fn only_a_running_turn_of_an_agent_that_needs_it_is_watched() {
    let t = tab(tracked(&["p1"]));
    t.report("codex", "working", "UserPromptSubmit", "t1");
    t.report("codex", "idle", "Interrupt", "t1");
    t.end_turn("t1", json!({"message":"늦은 오류"}));
    one_check().await;
    assert_eq!(t.shown().0, "idle");
    t.report("claude", "working", "UserPromptSubmit", "t1");
    t.report("codex", "working", "PreToolUse", "");
    one_check().await;
    assert_eq!(t.shown(), working());
}

#[tokio::test]
async fn a_judging_daemon_is_told_of_the_failure() {
    let judge = Arc::new(Judge::default());
    let told = Arc::clone(&judge);
    let t = tab(tracked_with(&["p1"], move |deps| {
        deps.attn_daemon = Some(judge)
    }));
    t.report("codex", "working", "UserPromptSubmit", "t1");
    t.end_turn("t1", json!({"message":"거절"}));
    one_check().await;
    let sent = told.0.lock().unwrap().clone();
    assert_eq!(sent.len(), 1, "{sent:?}");
    let body = &sent[0];
    assert_eq!(
        [
            &body["state"],
            &body["hook"],
            &body["detail"],
            &body["agent"]
        ],
        ["done", "StopFailure", "거절", "codex"]
    );
}
