#![cfg(unix)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use otter_shared_otterenv as otterenv;
use serde_json::json;
use tempfile::TempDir;

use super::shim_agents::exe;
use super::{TestServer, closed_port, ctl, env_at};
use crate::ctx::Env;

const LIST: &str =
    r#"{"activeId":"a1","accounts":[{"id":"a1","email":"ann@x.com","alias":"work"}]}"#;
const ADDED: &str = r#"{"created":true,"account":{"id":"b1","email":"bob@x.com"}}"#;
const AGAIN: &str = r#"{"created":false,"account":{"id":"a1","email":"ann@x.com","alias":"work"}}"#;

type Ran = (Vec<String>, PathBuf);

struct Desk {
    root: TempDir,
    env: Env,
    ran: Arc<Mutex<Vec<Ran>>>,
}

fn desk(port: u16, code: i32) -> Desk {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("otter");
    let real = root.path().join("real");
    for d in [&home, &real] {
        fs::create_dir_all(d).unwrap();
    }
    exe(
        &real.join("codex"),
        "[ \"$1\" = login ] && echo fresh > \"$CODEX_HOME/auth.json\"",
    );
    let mut env = env_at(&home, port);
    env.set(otterenv::ENV_HOME, home.to_str().unwrap());
    env.set("PATH", real.to_str().unwrap());
    env.set("CODEX_HOME", "/elsewhere");
    let ran = Arc::new(Mutex::new(Vec::new()));
    let seen = ran.clone();
    env.shim_exec = Some(Arc::new(move |_, argv, environ| {
        let dir = environ
            .iter()
            .rev()
            .find_map(|kv| kv.strip_prefix("CODEX_HOME="))
            .map(PathBuf::from)
            .unwrap();
        assert_eq!(
            fs::metadata(&dir).unwrap().permissions().mode() & 0o777,
            0o700
        );
        assert_eq!(
            fs::read_to_string(dir.join("config.toml")).unwrap(),
            "cli_auth_credentials_store = \"file\"\n"
        );
        fs::write(dir.join("auth.json"), "fresh\n").unwrap();
        seen.lock().unwrap().push((argv.to_vec(), dir));
        code
    }));
    Desk { root, env, ran }
}

impl Desk {
    fn login(&self, args: &[&str]) -> (i32, String, String) {
        let mut full = vec!["account", "login"];
        full.extend_from_slice(args);
        ctl(&self.env, &full)
    }

    fn logins(&self) -> PathBuf {
        self.root.path().join("otter/agent-accounts/codex")
    }

    fn left(&self) -> usize {
        fs::read_dir(self.logins()).map_or(0, Iterator::count)
    }
}

type Seen = Arc<Mutex<Option<String>>>;

fn server(status: u16, reply: &'static str) -> (TestServer, Seen, Arc<Mutex<PathBuf>>) {
    let seen = Seen::default();
    let dir = Arc::new(Mutex::new(PathBuf::new()));
    let (told, at) = (seen.clone(), dir.clone());
    let srv = TestServer::new(move |r| match (r.method.as_str(), r.target.as_str()) {
        ("GET", "/api/agent-accounts?agent=codex") => (200, LIST.as_bytes().to_vec()),
        ("POST", "/api/agent-accounts/add?agent=codex") => {
            let body = r.json();
            let name = body["login"].as_str().unwrap();
            let file = at.lock().unwrap().join(name).join("auth.json");
            *told.lock().unwrap() = fs::read_to_string(file).ok();
            (status, reply.as_bytes().to_vec())
        }
        _ => (404, Vec::new()),
    });
    (srv, seen, dir)
}

#[test]
fn a_new_login_is_made_in_an_empty_folder_and_handed_over() {
    let (srv, seen, at) = server(200, ADDED);
    let d = desk(srv.port, 0);
    *at.lock().unwrap() = d.logins();
    let (code, out, err) = d.login(&["--agent", "codex"]);
    assert_eq!((code, err.as_str()), (0, ""), "{out}");
    assert_eq!(out, "등록: bob@x.com  id=b1\n");
    assert_eq!(seen.lock().unwrap().as_deref(), Some("fresh\n"));
    let (argv, dir) = d.ran.lock().unwrap().remove(0);
    assert_eq!(argv[1..], ["login"]);
    assert_eq!(dir.parent().unwrap(), d.logins());
    let name = dir.file_name().unwrap().to_str().unwrap().to_owned();
    assert!(name.starts_with(".login-"));
    let add = srv.requests().pop().unwrap();
    assert_eq!(add.json(), json!({"login": name}));
    assert_eq!(d.left(), 0);
    let mode = fs::metadata(d.logins()).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o700);
}

#[test]
fn an_account_can_be_signed_in_again() {
    let (srv, _, at) = server(200, AGAIN);
    let d = desk(srv.port, 0);
    *at.lock().unwrap() = d.logins();
    for name in ["work", "a1", "ANN@x.com"] {
        let (code, out, _) = d.login(&["--agent", "codex", name]);
        assert_eq!(
            (code, out.as_str()),
            (0, "다시 로그인: work <ann@x.com>  id=a1\n")
        );
        assert_eq!(srv.requests().pop().unwrap().json()["id"], "a1");
    }
}

#[test]
fn the_real_command_runs_as_a_child() {
    let (srv, seen, at) = server(200, ADDED);
    let mut d = desk(srv.port, 0);
    *at.lock().unwrap() = d.logins();
    d.env.shim_exec = None;
    assert_eq!(d.login(&["--agent", "codex"]).0, 0);
    assert_eq!(seen.lock().unwrap().as_deref(), Some("fresh\n"));
    assert_eq!(d.left(), 0);
}

#[test]
fn a_login_that_did_not_finish_leaves_nothing() {
    let (srv, _, _) = server(200, ADDED);
    let d = desk(srv.port, 1);
    let (code, out, err) = d.login(&["--agent", "codex"]);
    assert_eq!((code, out.as_str()), (1, ""));
    assert!(err.contains("로그인을 마치지 못했습니다"), "{err}");
    assert!(srv.requests().iter().all(|r| r.method == "GET"));
    assert_eq!(d.left(), 0);
}

#[test]
fn a_login_the_server_refuses_leaves_nothing() {
    let (srv, _, at) = server(
        409,
        r#"{"code":"agent_account_mismatch","message":"다른 계정"}"#,
    );
    let d = desk(srv.port, 0);
    *at.lock().unwrap() = d.logins();
    let (code, _, err) = d.login(&["--agent", "codex", "work"]);
    assert_eq!(code, 1);
    assert!(err.contains("다른 계정"), "{err}");
    assert_eq!(d.left(), 0);
}

#[test]
fn nothing_starts_when_it_cannot_finish() {
    let (srv, _, _) = server(200, ADDED);
    let mut d = desk(srv.port, 0);
    let (code, _, err) = d.login(&["--agent", "codex", "nobody"]);
    assert_eq!(code, 1);
    assert!(err.contains("그런 계정이 없습니다: nobody"), "{err}");
    for args in [
        &[][..],
        &["--agent", "pi"],
        &["--agent", "claude"],
        &["--agent", "nope"],
        &["--agent", "codex", "a", "b"],
    ] {
        let (code, _, err) = d.login(args);
        assert_eq!(code, 2, "{args:?}");
        assert!(!err.is_empty());
    }
    d.env.set("PATH", "/nowhere");
    let (code, _, err) = d.login(&["--agent", "codex"]);
    assert_eq!(code, 1);
    assert!(err.contains("codex 를 찾을 수 없습니다"), "{err}");
    assert_eq!(desk(closed_port(), 0).login(&["--agent", "codex"]).0, 1);
    assert!(d.ran.lock().unwrap().is_empty());
    assert!(!Path::new(&d.logins()).exists());
}
