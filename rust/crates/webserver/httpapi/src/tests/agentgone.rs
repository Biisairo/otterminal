use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use otter_shared_cadence::AGENT_CHECK_MIN;
use otter_shared_toolhub::ShellState;
use otter_webserver_hub::CommandBroker;
use serde_json::{Value, json};

use super::attnenv::*;
use super::state_topics::{drain, sub};
use super::support::*;
use crate::Server;
use crate::agent_gone::Presence;
use crate::inbox::Linked;
use crate::todos_api::EXIT_CHECK_EVERY;

const S1: &str = "11111111-1111-4111-8111-111111111111";

type Shells = Arc<Mutex<HashMap<String, ShellState>>>;

struct Tabs {
    env: Env,
    shells: Shells,
}

fn tabs_with(dirs: Vec<std::path::PathBuf>, after_reports: bool) -> Tabs {
    let shells = Shells::default();
    let seen = Arc::clone(&shells);
    let env = tracked_tweaked(
        &["p1", "p2"],
        |_| {},
        |srv| {
            srv.recover.probe = Some(Box::new(move |id, pids| {
                let got = seen.lock().unwrap().get(id).copied();
                match got.unwrap_or(ShellState::Unknown) {
                    ShellState::Elsewhere if pids.is_none() => ShellState::Idle,
                    s => s,
                }
            }));
            srv.agent_watch.after_reports = after_reports;
            srv.recover.dirs = Some(Box::new(move || dirs.clone()));
        },
    );
    Tabs { env, shells }
}

fn tabs() -> Tabs {
    tabs_in(Vec::new())
}

fn tabs_in(dirs: Vec<std::path::PathBuf>) -> Tabs {
    tabs_with(dirs, false)
}

impl Tabs {
    fn shell(&self, id: &str, s: ShellState) {
        self.shells.lock().unwrap().insert(id.to_owned(), s);
    }

    async fn off<T: Send + 'static>(&self, f: impl FnOnce(&Server) -> T + Send + 'static) -> T {
        let srv = Arc::clone(&self.env.srv);
        tokio::task::spawn_blocking(move || f(&srv)).await.unwrap()
    }

    async fn settle(&self, id: &'static str) -> bool {
        self.off(move |s| s.settle_agent(id)).await
    }

    async fn presence(&self) -> Presence {
        self.off(|s| s.agent_presence("p1")).await
    }

    async fn post(&self, target: &str, body: Value) -> Value {
        let r = post(&self.env.srv, target, &body.to_string()).await;
        assert_eq!(r.status, 200, "{}", r.body);
        r.json()
    }

    async fn began(&self, id: &str) {
        let body = json!({"toolId": id, "sessionId": S1, "agent": "claude"});
        self.post("/api/tools/session", body).await;
    }

    async fn add(&self, id: &str) -> Value {
        let body = json!({"id": id, "from": id, "op": "add", "title": "일"});
        self.post("/api/todos/change", body).await["items"][0].clone()
    }

    async fn report(&self, state: &str) {
        let body = json!({"toolId": "p1", "state": state, "agent": "claude"});
        self.post("/api/tools/activity/set", body).await;
    }

    async fn busy_with_work(&self) {
        self.began("p1").await;
        self.report("working").await;
        self.add("p1").await;
        self.env.srv.inbox.enqueue("p1", "글");
    }

    fn left(&self) -> (bool, usize) {
        let srv = &self.env.srv;
        (srv.todos.get("p1").is_some(), srv.inbox.link_state("p1").1)
    }

    fn card(&self, id: &str) -> Option<String> {
        self.env.tr.activity(id).map(|a| a.state)
    }

    fn ended_told(&self) -> usize {
        let told = self.env.published("tool_activity");
        told.iter()
            .filter(|v| v["args"]["state"] == "ended")
            .count()
    }

    fn foreground(&self, id: &str, name: &str) {
        let told = json!({"action": "tool_foreground", "args": {"name": name, "toolId": id}});
        self.env.cmds.broadcast(told.to_string().as_bytes());
    }

    async fn card_gone_in_time(&self) -> bool {
        for _ in 0..80 {
            if self.card("p1").is_none() {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        false
    }

    async fn cleared_in_time(&self) -> bool {
        for _ in 0..80 {
            if self.left() == (false, 0) {
                return true;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        false
    }
}

#[tokio::test]
async fn presence_is_read_from_the_shells_processes() {
    let t = tabs();
    t.began("p1").await;
    for (shell, shown, want) in [
        (ShellState::Here, "zsh", Presence::Here),
        (ShellState::Busy, "claude", Presence::Here),
        (ShellState::Busy, "vim", Presence::Unknown),
        (ShellState::Busy, "zsh", Presence::Unknown),
        (ShellState::Idle, "zsh", Presence::Gone),
        (ShellState::Idle, "claude", Presence::Gone),
        (ShellState::Elsewhere, "zsh", Presence::Gone),
        (ShellState::Unknown, "zsh", Presence::Unknown),
        (ShellState::Unknown, "claude", Presence::Unknown),
    ] {
        t.shell("p1", shell);
        t.env.io.set_foreground("p1", shown);
        assert_eq!(t.presence().await, want, "{shell:?} {shown}");
    }
}

#[tokio::test]
async fn an_open_link_means_the_agent_is_here() {
    let t = tabs();
    t.shell("p1", ShellState::Idle);
    let Linked::Wait(n, rx) = t.env.srv.inbox.attach_link("p1", "a") else {
        panic!("연결을 닫았다");
    };
    assert_eq!(t.presence().await, Presence::Here);
    t.env.srv.inbox.detach_link("p1", n);
    drop(rx);
    assert_eq!(t.presence().await, Presence::Gone);
}

#[tokio::test]
async fn an_unreadable_registry_tells_nothing() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("sessions"), "x").unwrap();
    let t = tabs_in(vec![dir.path().to_owned()]);
    t.began("p1").await;
    t.shell("p1", ShellState::Idle);
    assert_eq!(t.presence().await, Presence::Unknown);
}

#[tokio::test]
async fn only_a_confirmed_absence_clears_the_tab() {
    let t = tabs();
    t.busy_with_work().await;
    t.env.io.set_foreground("p1", "zsh");
    assert!(!t.settle("p1").await, "모르는 것을 확정했다");
    assert_eq!(t.left(), (true, 1));
    t.shell("p1", ShellState::Here);
    assert!(t.settle("p1").await);
    assert_eq!(t.left(), (true, 1));
    t.shell("p1", ShellState::Idle);
    assert!(t.settle("p1").await);
    assert_eq!(t.left(), (false, 0));
    assert!(t.env.srv.sessions.get("p1").is_some(), "세션 기록을 지웠다");
}

#[tokio::test]
async fn a_confirmed_absence_ends_the_card() {
    for state in ["waiting", "done"] {
        let t = tabs();
        t.began("p1").await;
        t.report(state).await;
        assert!(!t.settle("p1").await, "모르는 것을 확정했다");
        assert_eq!(t.card("p1").as_deref(), Some(state));
        t.shell("p1", ShellState::Here);
        assert!(t.settle("p1").await);
        assert_eq!(t.card("p1").as_deref(), Some(state));
        t.shell("p1", ShellState::Idle);
        assert!(t.settle("p1").await);
        assert_eq!(t.card("p1"), None, "{state} 카드가 남았다");
        assert_eq!(t.ended_told(), 1);
        assert!(t.settle("p1").await);
        assert_eq!(t.ended_told(), 1, "끝난 것을 되풀이해 알렸다");
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_foreground_without_an_agent_checks_only_tabs_that_had_one() {
    let t = tabs();
    t.began("p1").await;
    t.report("waiting").await;
    t.env.tr.set_activity("p2", "waiting", "", "");
    t.shell("p1", ShellState::Idle);
    t.shell("p2", ShellState::Idle);
    t.foreground("p1", "claude");
    tokio::time::sleep(AGENT_CHECK_MIN + Duration::from_millis(500)).await;
    assert_eq!(t.card("p1").as_deref(), Some("waiting"));
    t.foreground("p1", "~");
    t.foreground("p2", "~");
    assert!(t.card_gone_in_time().await, "없어진 카드가 남았다");
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert_eq!(t.card("p2").as_deref(), Some("waiting"));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_report_is_enough_to_watch_where_no_foreground_is_told() {
    for (watched, had_session) in [(true, true), (false, true), (true, false)] {
        let t = tabs_with(Vec::new(), watched);
        t.shell("p1", ShellState::Busy);
        if had_session {
            t.began("p1").await;
        }
        t.report("waiting").await;
        tokio::time::sleep(AGENT_CHECK_MIN + Duration::from_millis(500)).await;
        assert_eq!(
            t.card("p1").as_deref(),
            Some("waiting"),
            "도는 카드를 끝냈다"
        );
        t.shell("p1", ShellState::Idle);
        assert_eq!(t.card_gone_in_time().await, watched && had_session);
    }
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_restart_ends_the_card_of_an_agent_that_died_meanwhile() {
    let t = tabs();
    t.began("p1").await;
    t.env.tr.set_activity("p1", "waiting", "", "");
    t.shell("p1", ShellState::Idle);
    t.off(|s| s.watch_known_agents()).await;
    assert!(t.card_gone_in_time().await, "없어진 카드가 남았다");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_killed_agent_leaves_its_session_to_be_resumed() {
    let t = tabs();
    t.env.io.set_shell("p1", 7);
    t.env.io.set_foreground("p1", "zsh");
    t.began("p1").await;
    t.report("done").await;
    t.shell("p1", ShellState::Idle);
    assert!(t.settle("p1").await);
    assert_eq!(t.card("p1"), None);
    tokio::time::sleep(EXIT_CHECK_EVERY + Duration::from_millis(500)).await;
    assert!(!t.env.srv.sessions.get("p1").unwrap().closed);
}

#[tokio::test]
async fn a_cleared_session_keeps_its_queue() {
    let t = tabs();
    t.busy_with_work().await;
    t.report("ended").await;
    assert_eq!(t.left(), (true, 1));
    t.shell("p1", ShellState::Here);
    assert!(!t.settle("p1").await, "끝나는 중인지 모르는데 마쳤다");
    t.report("idle").await;
    assert!(t.settle("p1").await);
    let Linked::Wait(_, mut rx) = t.env.srv.inbox.attach_link("p1", "a") else {
        panic!("연결을 닫았다");
    };
    assert_eq!(rx.try_recv().unwrap().unwrap().text, "글");
}

#[tokio::test]
async fn the_delegator_hears_before_the_worker_is_cleared() {
    let t = tabs();
    let item = t.add("p1").await;
    let body =
        json!({"id": "p1", "from": "p1", "item": item["id"], "rev": item["rev"], "to": "p2"});
    t.post("/api/todos/delegate", body).await;
    let mine = || async { get(&t.env.srv, "/api/todos?id=p1").await.json()["items"][0].clone() };
    t.settle("p2").await;
    assert_eq!(mine().await["state"], "doing");
    t.shell("p2", ShellState::Idle);
    assert!(t.settle("p2").await);
    assert!(t.env.srv.todos.get("p2").is_none());
    let mine = mine().await;
    assert_eq!(mine["state"], "blocked");
    assert_ne!(mine["reason"], "");
}

#[tokio::test]
async fn the_screen_keeps_what_was_cleared_until_a_new_item() {
    let t = tabs();
    let srv = &t.env.srv;
    t.busy_with_work().await;
    let out = sub(srv, "todo:p1").await;
    let shown = || async {
        tokio::time::sleep(Duration::from_millis(400)).await;
        let frames = drain(srv, &out);
        let last = frames.iter().rev().find(|f| f["t"] == "full");
        last.expect("화면에 오지 않았다")["data"].clone()
    };
    assert!(shown().await.get("left").is_none());
    t.shell("p1", ShellState::Idle);
    assert!(t.settle("p1").await);
    let v = shown().await;
    assert_eq!(v["items"], json!([]));
    assert_eq!(v["left"][0]["title"], "일");
    let read = get(srv, "/api/todos?id=p1").await.json();
    assert!(read.get("left").is_none(), "에이전트에게도 보였다");
    let item = t.add("p1").await;
    assert!(shown().await.get("left").is_none());
    let body =
        json!({"id": "p1", "from": "p1", "op": "remove", "item": item["id"], "rev": item["rev"]});
    t.post("/api/todos/change", body).await;
    let v = shown().await;
    assert_eq!(v["items"], json!([]));
    assert!(v.get("left").is_none(), "옛 목록이 되살아났다");
}

#[tokio::test]
async fn an_empty_list_leaves_nothing_to_show() {
    let t = tabs();
    t.began("p1").await;
    t.shell("p1", ShellState::Idle);
    let out = sub(&t.env.srv, "todo:p1").await;
    assert!(t.settle("p1").await);
    tokio::time::sleep(Duration::from_millis(400)).await;
    for f in drain(&t.env.srv, &out) {
        assert!(f["data"].get("left").is_none(), "{f}");
    }
}

#[tokio::test]
async fn a_disk_that_refuses_keeps_the_list_for_another_try() {
    let t = tabs();
    t.busy_with_work().await;
    t.shell("p1", ShellState::Idle);
    let saved = find(t.env._dir.path(), "todos.json").expect("todos.json 이 없다");
    std::fs::remove_file(&saved).unwrap();
    std::fs::create_dir_all(saved.join("x")).unwrap();
    assert!(!t.settle("p1").await);
    assert_eq!(t.left(), (true, 1));
    std::fs::remove_dir_all(&saved).unwrap();
    assert!(t.settle("p1").await);
    assert_eq!(t.left(), (false, 0));
}

fn find(dir: &std::path::Path, name: &str) -> Option<std::path::PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().find_map(|e| {
        let p = e.path();
        if p.is_dir() {
            find(&p, name)
        } else {
            p.ends_with(name).then_some(p)
        }
    })
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_end_report_starts_the_check_and_unknown_is_asked_again() {
    let t = tabs();
    t.busy_with_work().await;
    t.report("ended").await;
    tokio::time::sleep(Duration::from_millis(2500)).await;
    assert_eq!(t.left(), (true, 1));
    t.shell("p1", ShellState::Idle);
    assert!(t.cleared_in_time().await, "다시 확인하지 않았다");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_killed_claude_is_noticed_by_its_lost_link() {
    let t = tabs();
    t.busy_with_work().await;
    let srv = Arc::clone(&t.env.srv);
    let link = tokio::spawn(async move {
        loop {
            get(&srv, "/api/tools/prompt/wait?id=p1&link=a").await;
        }
    });
    tokio::time::sleep(Duration::from_millis(60)).await;
    t.shell("p1", ShellState::Idle);
    link.abort();
    assert!(t.cleared_in_time().await, "죽은 것을 알아채지 못했다");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_restart_checks_only_tabs_that_had_an_agent() {
    let t = tabs();
    t.busy_with_work().await;
    t.add("p2").await;
    t.shell("p1", ShellState::Idle);
    t.shell("p2", ShellState::Idle);
    t.off(|s| s.watch_known_agents()).await;
    assert!(t.cleared_in_time().await, "없어진 것을 지우지 않았다");
    tokio::time::sleep(Duration::from_millis(500)).await;
    assert!(
        t.env.srv.todos.get("p2").is_some(),
        "아직 뜨지 않은 탭의 것을 지웠다"
    );
}
