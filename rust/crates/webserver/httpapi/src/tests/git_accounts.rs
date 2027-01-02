use std::sync::Arc;

use otter_shared_platform::{FOLD_FOLDER_CASE, normalize_folder};
use serde_json::{Value, json};

use super::claude_accounts::NoSecrets;
use super::fakes::FakeHub;
use super::fsenv::qe;
use super::support::{LOCAL, Resp, call, server};
use crate::{ClaudeHooks, Config, Deps, Server};

struct Desk {
    data: tempfile::TempDir,
    srv: Arc<Server>,
}

fn desk() -> Desk {
    let data = tempfile::tempdir().unwrap();
    let srv = server(
        data.path(),
        Deps {
            tools: Some(Arc::new(FakeHub::default())),
            claude: ClaudeHooks {
                secrets: Some(Arc::new(NoSecrets)),
                ..ClaudeHooks::default()
            },
            ..Deps::default()
        },
    );
    Desk { data, srv }
}

async fn ask(srv: &Arc<Server>, method: &str, path: &str, body: &Value) -> Resp {
    let body = if body.is_null() {
        String::new()
    } else {
        body.to_string()
    };
    let head = [("Content-Type", "application/json")];
    call(srv, method, path, &head, &body, LOCAL).await
}

impl Desk {
    async fn ok(&self, method: &str, action: &str, body: Value) -> Value {
        let r = ask(
            &self.srv,
            method,
            &format!("/api/git-accounts{action}"),
            &body,
        )
        .await;
        assert_eq!(r.status, 200, "{method} {action}: {}", r.body);
        r.json()
    }

    async fn refused(&self, method: &str, action: &str, body: Value) -> (u16, String) {
        let r = ask(
            &self.srv,
            method,
            &format!("/api/git-accounts{action}"),
            &body,
        )
        .await;
        (r.status, r.header("X-Error-Code"))
    }

    async fn add(&self, name: &str) -> String {
        let body = json!({"label": name, "email": format!("{name}@x"), "username": name});
        let v = self.ok("POST", "/add", body).await;
        v["id"].as_str().unwrap().to_owned()
    }
}

#[tokio::test]
async fn accounts_are_added_changed_and_removed() {
    let d = desk();
    assert_eq!(d.ok("GET", "", Value::Null).await["accounts"], json!([]));
    let (a, b) = (d.add("home").await, d.add("work").await);
    let v = d
        .ok(
            "PUT",
            "/item",
            json!({"id": b, "label": "회사", "hosts": ["Git.Corp"]}),
        )
        .await;
    assert_eq!(
        (&v["label"], &v["hosts"]),
        (&json!("회사"), &json!(["git.corp"]))
    );
    d.ok("POST", "/default", json!({"id": b})).await;
    assert_eq!(d.ok("GET", "", Value::Null).await["defaultId"], json!(b));
    d.ok("POST", "/remove", json!({"id": b})).await;
    let v = d.ok("GET", "", Value::Null).await;
    assert_eq!(v["defaultId"], json!(a));
    assert_eq!(v["accounts"].as_array().unwrap().len(), 1);
}

#[tokio::test]
async fn secrets_and_private_keys_never_come_back() {
    let d = desk();
    let a = d.add("home").await;
    for kind in ["password", "gh"] {
        d.ok(
            "PUT",
            "/secret",
            json!({"id": a, "kind": kind, "value": "s3cret"}),
        )
        .await;
    }
    let made = d
        .ok("POST", "/key", json!({"id": a, "action": "make"}))
        .await;
    assert!(
        made["publicKey"]
            .as_str()
            .unwrap()
            .starts_with("ssh-ed25519 ")
    );
    let all = d.ok("GET", "", Value::Null).await;
    assert_eq!(all["accounts"][0]["hasPassword"], true);
    assert_eq!(all["accounts"][0]["hasGhToken"], true);
    let text = all.to_string() + &made.to_string();
    assert!(
        !text.contains("s3cret") && !text.contains("PRIVATE KEY"),
        "{text}"
    );
    let bad = json!({"id": a, "kind": "password", "value": "s3cret\nx"});
    let r = ask(&d.srv, "PUT", "/api/git-accounts/secret", &bad).await;
    assert_eq!(r.status, 400);
    assert!(!r.body.contains("s3cret"), "{}", r.body);
    d.ok(
        "PUT",
        "/secret",
        json!({"id": a, "kind": "gh", "value": ""}),
    )
    .await;
    let v = d
        .ok("POST", "/key", json!({"id": a, "action": "remove"}))
        .await;
    assert_eq!(
        (&v["publicKey"], &v["hasGhToken"]),
        (&json!(""), &json!(false))
    );
}

#[tokio::test]
async fn the_default_server_is_set_and_checked() {
    let d = desk();
    d.ok("PUT", "/default-host", json!({"host": "git.corp"}))
        .await;
    d.add("work").await;
    let v = d.ok("GET", "", Value::Null).await;
    assert_eq!(v["defaultHost"], "git.corp");
    assert_eq!(v["accounts"][0]["hosts"], json!(["git.corp"]));
    let got = d
        .refused("PUT", "/default-host", json!({"host": "a b"}))
        .await;
    assert_eq!(got, (400, "git_account_invalid".to_owned()));
}

#[tokio::test]
async fn an_account_is_registered_together_with_its_key() {
    let d = desk();
    let a = d.add("home").await;
    d.ok("POST", "/key", json!({"id": a, "action": "make"}))
        .await;
    let key = std::fs::read_to_string(d.data.path().join("git-accounts/keys").join(&a)).unwrap();
    let body = json!({"label": "w", "email": "w@x", "username": "w", "key": key, "password": "s3cret", "ghToken": "s3cret"});
    let made = d.ok("POST", "/add", body).await;
    assert!(
        made["publicKey"]
            .as_str()
            .unwrap()
            .starts_with("ssh-ed25519 ")
    );
    assert!(!made.to_string().contains("PRIVATE KEY") && !made.to_string().contains("s3cret"));
    assert_eq!(
        (&made["hasPassword"], &made["hasGhToken"]),
        (&json!(true), &json!(true))
    );
    let bad = json!({"label": "z", "email": "z@x", "key": "nonsense"});
    let got = d.refused("POST", "/add", bad).await;
    assert_eq!(got, (400, "git_account_invalid".to_owned()));
    let all = d.ok("GET", "", Value::Null).await;
    assert_eq!(all["accounts"].as_array().unwrap().len(), 2);
}

#[tokio::test]
async fn folders_and_tabs_resolve_and_dead_tabs_go() {
    let d = desk();
    let none = d
        .ok(
            "GET",
            &format!("/resolve?cwd={}", qe(&d.data.path().to_string_lossy())),
            Value::Null,
        )
        .await;
    assert_eq!(none["source"], "none");
    let (a, b) = (d.add("home").await, d.add("work").await);
    let dir = d.data.path().join("p");
    std::fs::create_dir_all(dir.join("in")).unwrap();
    let path = dir.to_string_lossy().into_owned();
    let v = d
        .ok("PUT", "/mappings", json!({"folder": path, "accountId": b}))
        .await;
    assert_eq!(v["folders"].as_object().unwrap().len(), 1);
    let at = |p: &std::path::Path, tool: &str| {
        format!("/resolve?toolId={tool}&cwd={}", qe(&p.to_string_lossy()))
    };
    let v = d.ok("GET", &at(&dir.join("in"), ""), Value::Null).await;
    assert_eq!(
        (&v["accountId"], &v["source"]),
        (&json!(b), &json!("folder"))
    );
    let v = d.ok("GET", &at(d.data.path(), ""), Value::Null).await;
    assert_eq!(
        (&v["accountId"], &v["source"]),
        (&json!(a), &json!("default"))
    );
    d.ok(
        "PUT",
        "/mappings",
        json!({"toolId": "dead", "accountId": b}),
    )
    .await;
    assert_eq!(d.ok("GET", "", Value::Null).await["tabs"], json!({}));
    let v = d
        .ok("PUT", "/mappings", json!({"folder": path, "accountId": ""}))
        .await;
    assert_eq!(v["folders"], json!({}));
}

#[tokio::test]
async fn bad_requests_are_told_apart() {
    let d = desk();
    let a = d.add("home").await;
    let invalid = (400, "git_account_invalid".to_owned());
    let missing = (404, "git_account_not_found".to_owned());
    for (method, action, body) in [
        ("POST", "/add", json!({"name": "x", "email": "x@x"})),
        (
            "PUT",
            "/secret",
            json!({"id": a, "kind": "other", "value": "x"}),
        ),
        ("POST", "/key", json!({"id": a, "action": "other"})),
        (
            "POST",
            "/key",
            json!({"id": a, "action": "import", "key": "/etc/hosts"}),
        ),
        ("PUT", "/mappings", json!({"accountId": a})),
        (
            "PUT",
            "/mappings",
            json!({"folder": "/", "toolId": "t", "accountId": a}),
        ),
        ("PUT", "/mappings", json!({"folder": "rel", "accountId": a})),
        ("GET", "/resolve?cwd=rel", Value::Null),
    ] {
        assert_eq!(d.refused(method, action, body).await, invalid, "{action}");
    }
    for (method, action, body) in [
        ("PUT", "/item", json!({"id": "gone", "name": "x"})),
        ("POST", "/remove", json!({"id": "gone"})),
        ("POST", "/default", json!({"id": "gone"})),
        (
            "PUT",
            "/mappings",
            json!({"toolId": "t", "accountId": "gone"}),
        ),
    ] {
        assert_eq!(d.refused(method, action, body).await, missing, "{action}");
    }
    let bare = Server::new(Config::default(), Deps::default());
    let r = ask(&bare, "GET", "/api/git-accounts", &Value::Null).await;
    assert_eq!(
        (r.status, r.header("X-Error-Code")),
        (503, "git_accounts_unavailable".to_owned())
    );
}

#[tokio::test]
async fn a_folder_may_start_at_home() {
    let d = desk();
    let id = d.add("home").await;
    let home = d.srv.entries.home().unwrap();
    let want = |rest: &str| normalize_folder(&format!("{home}{rest}"), FOLD_FOLDER_CASE).unwrap();
    for (typed, rest) in [("~/otter-none/x", "/otter-none/x"), ("~", "")] {
        let v = d
            .ok(
                "PUT",
                "/mappings",
                json!({"folder": typed, "accountId": id}),
            )
            .await;
        assert_eq!(v["folders"], json!({ want(rest): id }), "{typed}");
        let v = d
            .ok(
                "PUT",
                "/mappings",
                json!({"folder": typed, "accountId": ""}),
            )
            .await;
        assert_eq!(v["folders"], json!({}), "{typed}");
    }
    let body = json!({"folder": "~nobody/x", "accountId": id});
    assert_eq!(
        d.refused("PUT", "/mappings", body).await,
        (400, "git_account_invalid".to_owned())
    );
}
