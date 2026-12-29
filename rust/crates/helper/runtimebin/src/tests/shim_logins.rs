#![cfg(unix)]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use otter_shared_otterenv as otterenv;
use serde_json::{Value, json};
use tempfile::TempDir;

use super::shim_agents::exe;
use super::{TestServer, env_at, run_with};
use crate::ctx::Env;
use crate::helper;

const DIR_ENV: &str = "CODEX_HOME";

struct Desk {
    root: TempDir,
    srv: TestServer,
    env: Env,
    ran: Arc<Mutex<Option<Vec<String>>>>,
}

fn desk(status: u16, source: &str, body: Option<&str>) -> Desk {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("otter");
    let shims = otterenv::agent_shims_dir_in(&home.join("bin"));
    let real = root.path().join("real");
    let user = root.path().join("user");
    let logins = home.join("agent-accounts/codex/a1");
    for d in [&shims, &real, &user.join(".codex"), &logins] {
        fs::create_dir_all(d).unwrap();
    }
    fs::write(logins.join("auth.json"), "{}").unwrap();
    fs::write(
        home.join("agent-accounts/codex/accounts.json"),
        r#"{"accounts":[{"id":"a1"}]}"#,
    )
    .unwrap();
    exe(&real.join("codex"), "echo codex-cli 0.180.0");
    let answer = body.map_or_else(
        || {
            json!({
                "accountId": "a1",
                "source": source,
                "path": "/x",
                "loginFile": logins.join("auth.json"),
            })
            .to_string()
        },
        str::to_owned,
    );
    let srv = TestServer::fixed(status, &answer);
    let mut env = env_at(&home, srv.port);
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
    Desk {
        root,
        srv,
        env,
        ran,
    }
}

impl Desk {
    fn run(&self, args: &[&str]) -> (i32, String) {
        let (code, _, err) = run_with(&self.env, helper("codex").unwrap(), args, b"");
        (code, err)
    }

    fn dir(&self) -> PathBuf {
        let ran = self.ran.lock().unwrap().take().unwrap();
        let head = format!("{DIR_ENV}=");
        ran.iter()
            .rev()
            .find_map(|kv| kv.strip_prefix(&head))
            .map(PathBuf::from)
            .unwrap_or_default()
    }

    fn keychain(&self) {
        let text = "cli_auth_credentials_store = \"keyring\"";
        fs::write(self.root.path().join("user/.codex/config.toml"), text).unwrap();
    }

    fn refused(&self, args: &[&str], why: &str) {
        let (code, err) = self.run(args);
        assert_eq!(code, 1);
        assert_eq!(
            err,
            format!("otterminal: codex 계정 지정을 적용하지 못했습니다 ({why})\n")
        );
        assert!(self.ran.lock().unwrap().is_none());
    }
}

#[test]
fn every_run_but_login_uses_the_account_and_tells_its_process() {
    let d = desk(200, "active", None);
    for args in [&[][..], &["exec", "hi"]] {
        assert_eq!(d.run(args), (7, String::new()));
        assert_eq!(
            fs::read_link(d.dir().join("auth.json")).unwrap(),
            d.root
                .path()
                .join("otter/agent-accounts/codex/a1/auth.json")
        );
    }
    let asked = d.srv.requests();
    assert_eq!(asked.len(), 2);
    assert_eq!(asked[0].target, "/api/agent-accounts/launch?agent=codex");
    assert_eq!(asked[0].json()["pid"], json!(std::process::id()));
    assert_eq!(d.run(&["login"]), (7, String::new()));
    assert_eq!(d.dir(), Path::new(""));
    assert_eq!(d.srv.requests().len(), 2);
}

#[test]
fn the_reason_of_the_server_is_shown() {
    let told = r#"{"code":"agent_relogin_required","message":"다시 로그인해야 합니다"}"#;
    desk(409, "", Some(told)).refused(&[], "다시 로그인해야 합니다");
    let broken = r#"{"code":"internal_error","message":"operation failed"}"#;
    desk(500, "", Some(broken)).refused(&[], "HTTP 500 internal_error");
}

#[test]
fn a_keychain_login_stops_a_pinned_account_only() {
    for source in ["tab", "folder"] {
        let d = desk(200, source, None);
        d.keychain();
        d.refused(
            &[],
            "로그인을 키체인에 두는 설정이라 지정한 계정을 쓸 수 없음",
        );
    }
    let d = desk(200, "active", None);
    d.keychain();
    assert_eq!(d.run(&[]), (7, String::new()));
    assert_eq!(d.dir(), Path::new(""));
}

#[test]
fn the_request_holds_nothing_else() {
    let d = desk(200, "tab", None);
    d.run(&[]);
    let body = d.srv.requests()[0].json();
    let Value::Object(body) = body else {
        panic!("{body}")
    };
    let keys: Vec<_> = body.keys().map(String::as_str).collect();
    assert_eq!(keys, ["cwd", "pid", "toolId"]);
}
