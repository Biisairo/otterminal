#![cfg(unix)]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use otter_shared_otterenv as otterenv;
use serde_json::json;
use tempfile::TempDir;

use super::shim_agents::exe;
use super::{TestServer, closed_port, env_at, run_with};
use crate::ctx::Env;
use crate::helper;

const DIR_ENV: &str = "PI_CODING_AGENT_DIR";
const ONE: &str = r#"{"accounts":[{"id":"a1"}]}"#;
const NONE: &str = r#"{"source":"none","path":"/x"}"#;

struct Desk {
    root: TempDir,
    env: Env,
    ran: Arc<Mutex<Option<Vec<String>>>>,
}

fn desk(port: u16, accounts: Option<&str>) -> Desk {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("otter");
    let shims = otterenv::agent_shims_dir_in(&home.join("bin"));
    let real = root.path().join("real");
    let user = root.path().join("user");
    let logins = home.join("agent-accounts/pi/a1");
    for d in [&shims, &real, &user, &logins] {
        fs::create_dir_all(d).unwrap();
    }
    fs::write(logins.join("auth.json"), "{}").unwrap();
    if let Some(text) = accounts {
        fs::write(home.join("agent-accounts/pi/accounts.json"), text).unwrap();
    }
    for cmd in ["pi", "omp"] {
        exe(&real.join(cmd), "");
    }
    let mut env = env_at(&home, port);
    env.set(otterenv::ENV_HOME, home.to_str().unwrap());
    env.set(otterenv::ENV_TOOL_ID, "tool-1");
    env.set("HOME", user.to_str().unwrap());
    env.set("PATH", &format!("{}:{}", shims.display(), real.display()));
    env.set(DIR_ENV, "");
    let ran = Arc::new(Mutex::new(None));
    let seen = ran.clone();
    env.shim_exec = Some(Arc::new(move |_, _, environ| {
        *seen.lock().unwrap() = Some(environ.to_vec());
        7
    }));
    Desk { root, env, ran }
}

impl Desk {
    fn run(&self, cmd: &str, args: &[&str]) -> (i32, String) {
        let (code, _, err) = run_with(&self.env, helper(cmd).unwrap(), args, b"");
        (code, err)
    }

    fn dir(&self) -> String {
        let ran = self.ran.lock().unwrap().take().unwrap();
        let head = format!("{DIR_ENV}=");
        ran.iter()
            .rev()
            .find_map(|kv| kv.strip_prefix(&head))
            .unwrap_or_default()
            .to_owned()
    }

    fn login(&self) -> PathBuf {
        self.root
            .path()
            .join("otter/agent-accounts/pi/a1/auth.json")
    }
}

fn reply(login: &Path) -> String {
    json!({"accountId": "a1", "source": "tab", "path": "/x", "loginFile": login}).to_string()
}

fn refused(code: i32, err: &str, why: &str) {
    assert_eq!(code, 1);
    assert_eq!(
        err,
        format!("otterminal: pi 계정 지정을 적용하지 못했습니다 ({why})\n")
    );
}

#[test]
fn the_account_of_the_tab_is_asked_and_used() {
    let answer = Arc::new(Mutex::new(String::new()));
    let said = answer.clone();
    let srv = TestServer::new(move |r| {
        if r.method != "POST" || r.target != "/api/agent-accounts/launch?agent=pi" {
            return (404, Vec::new());
        }
        (200, said.lock().unwrap().clone().into_bytes())
    });
    let d = desk(srv.port, Some(ONE));
    *answer.lock().unwrap() = reply(&d.login());
    for args in [&["hi"][..], &["auth", "login"]] {
        assert_eq!(d.run("pi", args), (7, String::new()));
        let dir = d.dir();
        assert_eq!(
            fs::read_link(Path::new(&dir).join("auth.json")).unwrap(),
            d.login()
        );
    }
    let cwd = std::env::current_dir().unwrap();
    assert_eq!(
        srv.requests()[0].json(),
        json!({"cwd": cwd.to_str().unwrap(), "toolId": "tool-1", "pid": std::process::id()})
    );
}

#[test]
fn a_tab_without_an_account_runs_as_before() {
    let srv = TestServer::fixed(200, NONE);
    let d = desk(srv.port, Some(ONE));
    assert_eq!(d.run("pi", &[]).0, 7);
    assert_eq!(d.dir(), "");
    assert_eq!(srv.requests().len(), 1);
}

#[test]
fn nothing_is_asked_when_no_account_exists() {
    let srv = TestServer::fixed(500, "");
    for accounts in [None, Some(r#"{"accounts":[]}"#)] {
        let d = desk(srv.port, accounts);
        assert_eq!(d.run("pi", &[]), (7, String::new()));
        assert_eq!(d.dir(), "");
    }
    let d = desk(srv.port, Some(ONE));
    assert_eq!(d.run("omp", &[]), (7, String::new()));
    assert!(srv.requests().is_empty());
}

#[test]
fn the_users_own_choice_is_not_asked_about() {
    let srv = TestServer::fixed(500, "");
    let mut d = desk(srv.port, Some(ONE));
    assert_eq!(d.run("pi", &["--agent-dir", "/x"]).0, 7);
    d.env.set(DIR_ENV, "/mine");
    assert_eq!(d.run("pi", &[]).0, 7);
    assert_eq!(d.dir(), "/mine");
    assert!(srv.requests().is_empty());
}

#[test]
fn a_server_that_is_off_means_the_default_login() {
    let d = desk(closed_port(), Some(ONE));
    assert_eq!(d.run("pi", &[]), (7, String::new()));
    assert_eq!(d.dir(), "");
}

#[test]
fn an_account_that_cannot_be_applied_stops_the_run() {
    let broken = r#"{"accountId":"a1","source":"tab"}"#;
    for (status, body, why) in [
        (500, r#"{"code":"internal"}"#, "HTTP 500 internal"),
        (404, "", "HTTP 404"),
        (200, "not json", "서버 응답을 읽을 수 없음"),
        (200, broken, "서버 응답을 읽을 수 없음"),
    ] {
        let srv = TestServer::fixed(status, body);
        let d = desk(srv.port, Some(ONE));
        let (code, err) = d.run("pi", &[]);
        refused(code, &err, why);
        assert!(d.ran.lock().unwrap().is_none());
    }
}

#[test]
fn an_unreadable_account_list_is_left_to_the_server() {
    let srv = TestServer::fixed(200, NONE);
    let d = desk(srv.port, Some("not json"));
    assert_eq!(d.run("pi", &[]).0, 7);
    assert_eq!(srv.requests().len(), 1);
}

#[test]
fn a_slow_server_stops_the_run() {
    let srv = TestServer::new(|_| {
        thread::sleep(Duration::from_millis(500));
        (200, NONE.as_bytes().to_vec())
    });
    let mut d = desk(srv.port, Some(ONE));
    d.env.shim_budget = Some(Duration::from_millis(50));
    let (code, err) = d.run("pi", &[]);
    refused(code, &err, "서버가 제때 답하지 않음");
}

#[test]
fn a_home_that_cannot_be_made_stops_the_run() {
    let answer = Arc::new(Mutex::new(String::new()));
    let said = answer.clone();
    let srv = TestServer::new(move |_| (200, said.lock().unwrap().clone().into_bytes()));
    let d = desk(srv.port, Some(ONE));
    *answer.lock().unwrap() = reply(&d.login());
    fs::write(d.root.path().join("otter/agent-homes"), "").unwrap();
    let (code, err) = d.run("pi", &[]);
    refused(code, &err, "계정 폴더를 만들지 못함");
    assert!(d.ran.lock().unwrap().is_none());
}
