use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use serde_json::{Value, json};

use super::fakes::FakeHub;
use super::support::{LOCAL, Resp, call};
use crate::{Config, Deps, Server};

const AGENT: &str = "?agent=codex";

pub(super) struct Desk {
    data: tempfile::TempDir,
    home: tempfile::TempDir,
    hub: Arc<FakeHub>,
    pub(super) srv: Arc<Server>,
}

fn start(data: &Path, home: &Path, hub: &Arc<FakeHub>, api: &str) -> Arc<Server> {
    Server::new(
        Config {
            data_dir: data.to_path_buf(),
            claude_home: home.to_path_buf(),
            agent_api: api.to_owned(),
            ..Config::default()
        },
        Deps {
            tools: Some(hub.clone()),
            ..Deps::default()
        },
    )
}

fn desk() -> Desk {
    desk_at("http://127.0.0.1:0")
}

pub(super) fn desk_at(api: &str) -> Desk {
    let (data, home) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
    fs::create_dir(home.path().join(".codex")).unwrap();
    let hub = Arc::new(FakeHub::default());
    let srv = start(data.path(), home.path(), &hub, api);
    Desk {
        data,
        home,
        hub,
        srv,
    }
}

pub(super) fn login(user: &str) -> String {
    let part = |v: Value| BASE64_URL_SAFE_NO_PAD.encode(v.to_string());
    let claims = part(json!({
        "email": format!("{user}@example.com"),
        "https://api.openai.com/auth": {
            "chatgpt_user_id": user,
            "chatgpt_account_id": "space",
            "chatgpt_plan_type": "plus",
        },
    }));
    json!({
        "auth_mode": "chatgpt",
        "tokens": {
            "id_token": format!("{}.{claims}.sig", part(json!({"alg": "none"}))),
            "access_token": "SECRET-access",
            "refresh_token": "SECRET-refresh",
            "account_id": "space",
        },
    })
    .to_string()
}

impl Desk {
    pub(super) fn dir(&self) -> PathBuf {
        self.data.path().join("agent-accounts").join("codex")
    }

    fn origin(&self) -> PathBuf {
        self.home.path().join(".codex")
    }

    pub(super) fn sign_in(&self, text: &str) {
        fs::write(self.origin().join("auth.json"), text).unwrap();
    }

    fn fresh(&self, name: &str, user: &str) -> Value {
        let dir = self.dir().join(name);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("auth.json"), login(user)).unwrap();
        json!({"login": name})
    }

    async fn ask(&self, method: &str, action: &str, body: &Value) -> Resp {
        let body = if body.is_null() {
            String::new()
        } else {
            body.to_string()
        };
        let path = format!("/api/agent-accounts{action}{AGENT}");
        let head = [("Content-Type", "application/json")];
        let r = call(&self.srv, method, &path, &head, &body, LOCAL).await;
        assert!(!r.body.contains("SECRET"), "{}", r.body);
        r
    }

    pub(super) async fn ok(&self, method: &str, action: &str, body: Value) -> Value {
        let r = self.ask(method, action, &body).await;
        assert_eq!(r.status, 200, "{method} {action}: {}", r.body);
        r.json()
    }

    pub(super) async fn refused(&self, method: &str, action: &str, body: Value) -> (u16, String) {
        let r = self.ask(method, action, &body).await;
        assert!(!r.json()["message"].as_str().unwrap().is_empty());
        (r.status, r.header("X-Error-Code"))
    }

    pub(super) async fn list(&self) -> Value {
        self.ok("GET", "", Value::Null).await
    }

    pub(super) async fn two(&self) -> (String, String) {
        self.sign_in(&login("ann"));
        let a = self.ok("POST", "/add", json!({})).await;
        let b = self.ok("POST", "/add", self.fresh(".login-1", "bob")).await;
        (id_of(&a), id_of(&b))
    }

    async fn pin(&self, tool: &str, id: &str) {
        self.hub.seed(tool, "x");
        self.ok("PUT", "/mappings", json!({"toolId": tool, "accountId": id}))
            .await;
    }

    fn at(&self, tool: &str) -> Value {
        json!({"toolId": tool, "cwd": self.data.path(), "pid": std::process::id()})
    }
}

pub(super) fn id_of(added: &Value) -> String {
    added["account"]["id"].as_str().unwrap().to_owned()
}

pub(super) fn conflict(code: &str) -> (u16, String) {
    (409, code.to_owned())
}

#[tokio::test]
async fn the_current_login_is_added_and_active() {
    let d = desk();
    d.sign_in(&login("ann"));
    let v = d.ok("POST", "/add", json!({})).await;
    assert_eq!(v["created"], true);
    assert_eq!(v["account"]["email"], "ann@example.com");
    let id = id_of(&v);
    let list = d.list().await;
    assert_eq!(list["activeId"], json!(id));
    let row = &list["accounts"][0];
    assert_eq!((&row["id"], &row["active"]), (&json!(id), &json!(true)));
    assert!(row["usage"].get("status").is_none());
    let again = d.ok("POST", "/add", json!({})).await;
    assert_eq!((&again["created"], id_of(&again)), (&json!(false), id));
}

#[tokio::test]
async fn a_login_made_elsewhere_is_added_without_changing_the_active_one() {
    let d = desk();
    let (a, b) = d.two().await;
    let list = d.list().await;
    assert_eq!(list["activeId"], json!(a));
    assert_eq!(list["accounts"].as_array().unwrap().len(), 2);
    assert!(!d.dir().join(".login-1").exists());
    assert!(d.dir().join(&b).join("auth.json").is_file());
}

#[tokio::test]
async fn launch_gives_the_active_or_the_pinned_account_and_remembers_the_process() {
    let d = desk();
    let (a, b) = d.two().await;
    let v = d.ok("POST", "/launch", d.at("t1")).await;
    assert_eq!(
        (&v["accountId"], &v["source"]),
        (&json!(a), &json!("active"))
    );
    assert_eq!(v["loginFile"], json!(d.dir().join(&a).join("auth.json")));
    d.pin("t1", &b).await;
    let v = d.ok("POST", "/launch", d.at("t1")).await;
    assert_eq!((&v["accountId"], &v["source"]), (&json!(b), &json!("tab")));
    let running: Value =
        serde_json::from_slice(&fs::read(d.dir().join("running.json")).unwrap()).unwrap();
    assert_eq!(running[std::process::id().to_string()], json!(b));
}

#[tokio::test]
async fn logins_that_cannot_be_added_are_told_apart() {
    let d = desk();
    let add = |body: Value| d.refused("POST", "/add", body);
    assert_eq!(add(json!({})).await, conflict("agent_not_logged_in"));
    d.sign_in(r#"{"auth_mode":"apikey","OPENAI_API_KEY":"SECRET"}"#);
    assert_eq!(add(json!({})).await, conflict("agent_login_unsupported"));
    d.sign_in(&login("ann"));
    let config = d.origin().join("config.toml");
    fs::write(&config, "cli_auth_credentials_store = \"keyring\"").unwrap();
    assert_eq!(add(json!({})).await, conflict("agent_login_unsupported"));
    fs::remove_file(config).unwrap();
    for body in [
        json!({"login": "../x"}),
        json!({"login": "a1"}),
        json!({"id": "a1"}),
    ] {
        assert_eq!(add(body).await, (400, "agent_account_invalid".to_owned()));
    }
    assert_eq!(
        add(json!({"login": ".login-none"})).await,
        conflict("agent_not_logged_in")
    );
    assert_eq!(d.list().await["accounts"], json!([]));
}

#[tokio::test]
async fn a_lost_login_is_shown_and_comes_back_only_to_its_owner() {
    let d = desk();
    let (_, b) = d.two().await;
    d.pin("t1", &b).await;
    fs::remove_file(d.dir().join(&b).join("auth.json")).unwrap();
    assert_eq!(
        d.list().await["accounts"][1]["usage"]["status"],
        "relogin_required"
    );
    assert_eq!(
        d.refused("POST", "/launch", d.at("t1")).await,
        conflict("agent_relogin_required")
    );
    let mut wrong = d.fresh(".login-2", "carol");
    wrong["id"] = json!(b);
    assert_eq!(
        d.refused("POST", "/add", wrong).await,
        conflict("agent_account_mismatch")
    );
    let mut right = d.fresh(".login-3", "bob");
    right["id"] = json!(b);
    let v = d.ok("POST", "/add", right).await;
    assert_eq!((&v["created"], id_of(&v)), (&json!(false), b.clone()));
    let v = d.ok("POST", "/launch", d.at("t1")).await;
    assert_eq!(v["accountId"], json!(b));
    assert_eq!(d.list().await["accounts"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn leftover_login_folders_go_away_when_the_server_starts() {
    let d = desk();
    d.fresh(".login-old", "ann");
    let (_, b) = d.two().await;
    d.fresh(".login-old", "ann");
    let _again = start(d.data.path(), d.home.path(), &d.hub, "http://127.0.0.1:0");
    assert!(!d.dir().join(".login-old").exists());
    assert!(d.dir().join(b).join("auth.json").is_file());
}

#[tokio::test]
async fn switching_changes_the_active_account() {
    let d = desk();
    let (a, b) = d.two().await;
    let v = d.ok("POST", "/switch", json!({"id": b})).await;
    assert_eq!((&v["from"], &v["to"]), (&json!(a), &json!(b)));
    assert!(v.get("noop").is_none());
    assert_eq!(d.list().await["activeId"], json!(b));
    let v = d.ok("POST", "/launch", d.at("t1")).await;
    assert_eq!(v["accountId"], json!(b));
    let v = d.ok("POST", "/switch", json!({"id": b})).await;
    assert_eq!(v["noop"], true);
}

#[tokio::test]
async fn a_switch_that_cannot_be_done_is_told_apart() {
    let d = desk();
    let (_, b) = d.two().await;
    let switch = |id: &str| d.refused("POST", "/switch", json!({"id": id}));
    assert_eq!(
        switch("nope").await,
        (404, "agent_account_not_found".to_owned())
    );
    d.sign_in(r#"{"OPENAI_API_KEY":"SECRET"}"#);
    assert_eq!(switch(&b).await, conflict("agent_login_unsupported"));
    d.sign_in(&login("ann"));
    fs::write(d.dir().join(&b).join("auth.json"), login("carol")).unwrap();
    assert_eq!(switch(&b).await, conflict("agent_relogin_required"));
    let r = call(
        &d.srv,
        "POST",
        "/api/agent-accounts/switch?agent=pi",
        &[("Content-Type", "application/json")],
        r#"{"id":"x"}"#,
        LOCAL,
    )
    .await;
    assert_eq!(
        (r.status, r.header("X-Error-Code")),
        (400, "agent_account_invalid".to_owned())
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn a_login_being_written_is_told_as_busy() {
    let d = desk();
    let (_, b) = d.two().await;
    let lock = fs::File::create(d.origin().join("auth.json.lock")).unwrap();
    lock.lock().unwrap();
    assert_eq!(
        d.refused("POST", "/switch", json!({"id": b})).await,
        conflict("agent_login_busy")
    );
}

#[cfg(unix)]
#[tokio::test]
async fn the_installed_agents_are_told_without_their_accounts() {
    use std::os::unix::fs::PermissionsExt;
    let d = desk();
    let bin = tempfile::tempdir().unwrap();
    let cmd = bin.path().join("codex");
    fs::write(&cmd, "#!/bin/sh\n").unwrap();
    fs::set_permissions(&cmd, fs::Permissions::from_mode(0o755)).unwrap();
    d.srv
        .home
        .path
        .set(bin.path().to_str().unwrap().to_owned())
        .unwrap();
    let path = "/api/agent-accounts/installed";
    let r = call(&d.srv, "GET", path, &[], "", LOCAL).await;
    assert_eq!(
        (r.status, r.json()),
        (200, json!({"codex": true, "pi": false}))
    );
    fs::remove_file(&cmd).unwrap();
    let r = call(&d.srv, "GET", path, &[], "", LOCAL).await;
    assert_eq!(r.json()["codex"], false);
    let bare = Server::new(Config::default(), Deps::default());
    let r = call(&bare, "GET", path, &[], "", LOCAL).await;
    assert_eq!(r.header("X-Error-Code"), "agent_accounts_unavailable");
}
