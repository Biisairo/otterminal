use std::path::Path;
use std::sync::Arc;

use otter_shared_agentadapter::account_agents;
use serde_json::{Value, json};

use super::fakes::FakeHub;
use super::fsenv::qe;
use super::support::{LOCAL, Resp, call, server};
use crate::{Config, Deps, Server};

const PI: &str = "?agent=pi";

struct Desk {
    data: tempfile::TempDir,
    hub: Arc<FakeHub>,
    srv: Arc<Server>,
}

fn desk() -> Desk {
    let data = tempfile::tempdir().unwrap();
    let hub = Arc::new(FakeHub::default());
    let srv = server(
        data.path(),
        Deps {
            tools: Some(hub.clone()),
            ..Deps::default()
        },
    );
    Desk { data, hub, srv }
}

async fn ask(srv: &Arc<Server>, method: &str, path: &str, body: &Value) -> (Resp, Value) {
    let body = if body.is_null() {
        String::new()
    } else {
        body.to_string()
    };
    let head = [("Content-Type", "application/json")];
    let r = call(srv, method, path, &head, &body, LOCAL).await;
    let v = r.json();
    (r, v)
}

impl Desk {
    async fn ok(&self, method: &str, action: &str, body: Value) -> Value {
        let path = format!("/api/agent-accounts{action}{PI}");
        let (r, v) = ask(&self.srv, method, &path, &body).await;
        assert_eq!(r.status, 200, "{method} {path}: {}", r.body);
        v
    }

    async fn refused(&self, method: &str, path: &str, body: Value) -> (u16, String) {
        let (r, _) = ask(&self.srv, method, path, &body).await;
        (r.status, r.header("X-Error-Code"))
    }

    async fn add(&self, alias: &str) -> String {
        let v = self.ok("POST", "/add", json!({"alias": alias})).await;
        assert_eq!(v["created"], true);
        v["account"]["id"].as_str().unwrap().to_owned()
    }
}

fn names(v: &Value) -> Vec<&str> {
    let list = v["accounts"].as_array().unwrap();
    list.iter().map(|a| a["alias"].as_str().unwrap()).collect()
}

#[tokio::test]
async fn bundles_are_added_changed_and_removed() {
    let d = desk();
    assert_eq!(d.ok("GET", "", Value::Null).await["accounts"], json!([]));
    let (a, b) = (d.add("work").await, d.add("home").await);
    let file = d.data.path().join("agent-accounts").join("pi").join(&a);
    assert_eq!(
        std::fs::read_to_string(file.join("auth.json")).unwrap(),
        "{}"
    );
    let got = d
        .ok(
            "PUT",
            "/item",
            json!({"id": a, "alias": "job", "color": "acct-3"}),
        )
        .await;
    assert_eq!(
        (&got["alias"], &got["color"]),
        (&json!("job"), &json!("acct-3"))
    );
    d.ok("POST", "/order", json!({"ids": [b, a]})).await;
    let list = d.ok("GET", "", Value::Null).await;
    assert_eq!(names(&list), ["home", "job"]);
    assert_eq!(list["ranges"]["alias"]["max"].as_f64(), Some(24.0));
    d.ok("POST", "/remove", json!({"id": a})).await;
    assert_eq!(names(&d.ok("GET", "", Value::Null).await), ["home"]);
    assert!(!file.exists());
}

#[tokio::test]
async fn one_body_holds_every_agent() {
    let d = desk();
    d.add("work").await;
    let (r, v) = ask(&d.srv, "GET", "/api/agent-accounts", &Value::Null).await;
    assert_eq!(r.status, 200, "{}", r.body);
    assert_eq!(names(&v["pi"]), ["work"]);
    assert_eq!(v.as_object().unwrap().len(), account_agents().len());
}

#[tokio::test]
async fn the_login_never_leaves_the_file() {
    let d = desk();
    let id = d.add("work").await;
    let file = d.data.path().join("agent-accounts").join("pi").join(&id);
    std::fs::write(file.join("auth.json"), r#"{"anthropic":"SECRET"}"#).unwrap();
    d.hub.seed("t1", "x");
    d.ok("PUT", "/mappings", json!({"toolId": "t1", "accountId": id}))
        .await;
    let cwd = d.data.path().to_str().unwrap();
    for v in [
        d.ok("GET", "", Value::Null).await,
        d.ok("POST", "/launch", json!({"toolId": "t1", "cwd": cwd}))
            .await,
    ] {
        let text = v.to_string();
        assert!(!text.contains("SECRET") && !text.contains("anthropic"));
    }
}

#[tokio::test]
async fn launch_gives_the_login_file_of_the_tab_or_folder() {
    let d = desk();
    let (a, b) = (d.add("one").await, d.add("two").await);
    let repo = tempfile::tempdir().unwrap();
    let repo = repo.path().canonicalize().unwrap();
    let sub = repo.join("sub");
    std::fs::create_dir(&sub).unwrap();
    d.hub.seed("t1", "x");
    let login = |id: &str| {
        let dir = d.data.path().join("agent-accounts").join("pi").join(id);
        json!(dir.join("auth.json"))
    };
    let at = json!({"toolId": "t1", "cwd": sub});
    let v = d.ok("POST", "/launch", at.clone()).await;
    assert_eq!(v["source"], "none");
    assert!(v.get("loginFile").is_none() && v.get("accountId").is_none());

    let maps = d
        .ok("PUT", "/mappings", json!({"folder": repo, "accountId": a}))
        .await;
    assert_eq!(maps["folders"].as_object().unwrap().len(), 1);
    let v = d.ok("POST", "/launch", at.clone()).await;
    assert_eq!(
        (&v["accountId"], &v["source"]),
        (&json!(a), &json!("folder"))
    );
    assert_eq!(v["loginFile"], login(&a));

    d.ok("PUT", "/mappings", json!({"toolId": "t1", "accountId": b}))
        .await;
    let v = d.ok("POST", "/launch", at).await;
    assert_eq!((&v["accountId"], &v["source"]), (&json!(b), &json!("tab")));
    assert_eq!(v["loginFile"], login(&b));

    let path = format!(
        "/api/agent-accounts/resolve{PI}&toolId=t1&cwd={}",
        qe(&sub.to_string_lossy())
    );
    let (r, v) = ask(&d.srv, "GET", &path, &Value::Null).await;
    assert_eq!((r.status, &v["accountId"]), (200, &json!(b)));
    assert!(v.get("loginFile").is_none());

    d.ok("PUT", "/mappings", json!({"toolId": "t1", "accountId": ""}))
        .await;
    let maps = d.ok("GET", "/mappings", Value::Null).await;
    assert_eq!(maps["tabs"], json!({}));
}

#[tokio::test]
async fn a_closed_tab_loses_its_assignment() {
    let d = desk();
    let id = d.add("one").await;
    d.ok(
        "PUT",
        "/mappings",
        json!({"toolId": "gone", "accountId": id}),
    )
    .await;
    let maps = d.ok("GET", "/mappings", Value::Null).await;
    assert_eq!(maps["tabs"], json!({}));
}

#[tokio::test]
async fn a_login_that_cannot_be_used_is_an_error() {
    let d = desk();
    let id = d.add("one").await;
    d.hub.seed("t1", "x");
    d.ok("PUT", "/mappings", json!({"toolId": "t1", "accountId": id}))
        .await;
    let file = d.data.path().join("agent-accounts").join("pi").join(&id);
    std::fs::remove_file(file.join("auth.json")).unwrap();
    std::fs::create_dir(file.join("auth.json")).unwrap();
    let body = json!({"toolId": "t1", "cwd": d.data.path()});
    let path = format!("/api/agent-accounts/launch{PI}");
    assert_eq!(
        d.refused("POST", &path, body).await,
        (500, "internal_error".to_owned())
    );
}

#[tokio::test]
async fn bad_requests_are_told_apart() {
    let d = desk();
    let id = d.add("one").await;
    let invalid = (400, "agent_account_invalid".to_owned());
    let missing = (404, "agent_account_not_found".to_owned());
    for (method, path, body, want) in [
        ("POST", "/add?agent=claude", json!({"alias": "x"}), &invalid),
        ("POST", "/add?agent=omp", json!({"alias": "x"}), &invalid),
        ("POST", "/add", json!({"alias": "x"}), &invalid),
        ("GET", "?agent=nope", Value::Null, &invalid),
        ("POST", "/add?agent=pi", json!({}), &invalid),
        (
            "PUT",
            "/item?agent=pi",
            json!({"id": id, "alias": " "}),
            &invalid,
        ),
        (
            "PUT",
            "/item?agent=pi",
            json!({"id": "no", "alias": "x"}),
            &missing,
        ),
        ("POST", "/remove?agent=pi", json!({"id": "no"}), &missing),
        ("POST", "/order?agent=pi", json!({"ids": []}), &invalid),
        (
            "PUT",
            "/mappings?agent=pi",
            json!({"accountId": id}),
            &invalid,
        ),
        (
            "PUT",
            "/mappings?agent=pi",
            json!({"toolId": "t", "accountId": "no"}),
            &missing,
        ),
        (
            "PUT",
            "/mappings?agent=pi",
            json!({"folder": "rel", "accountId": id}),
            &invalid,
        ),
        ("POST", "/launch?agent=pi", json!({"cwd": "rel"}), &invalid),
    ] {
        let path = format!("/api/agent-accounts{path}");
        assert_eq!(
            &d.refused(method, &path, body).await,
            want,
            "{method} {path}"
        );
    }
}

#[tokio::test]
async fn a_server_without_a_home_has_no_accounts() {
    let srv = Server::new(Config::default(), Deps::default());
    for path in ["/api/agent-accounts", "/api/agent-accounts?agent=pi"] {
        let (r, _) = ask(&srv, "GET", path, &Value::Null).await;
        assert_eq!(
            (r.status, r.header("X-Error-Code")),
            (503, "agent_accounts_unavailable".to_owned())
        );
    }
    assert!(!Path::new("agent-accounts").exists());
}

#[tokio::test]
async fn a_folder_may_start_at_home() {
    let d = desk();
    let id = d.add("work").await;
    let home = d.srv.entries.home().unwrap();
    let want = otter_shared_platform::normalize_folder(
        &format!("{home}/otter-none"),
        otter_shared_platform::FOLD_FOLDER_CASE,
    );
    let v = d
        .ok(
            "PUT",
            "/mappings",
            json!({"folder": "~/otter-none", "accountId": id}),
        )
        .await;
    let folders = v["folders"].as_object().unwrap();
    assert_eq!(folders.keys().next(), want.as_ref());
}
