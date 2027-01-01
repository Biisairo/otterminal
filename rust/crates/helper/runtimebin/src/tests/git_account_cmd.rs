use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use super::{TestServer, env_at, run_with};
use crate::ctx::Env;
use crate::helper;

fn book() -> Value {
    json!({
        "defaultId": "a1",
        "accounts": [
            {"id": "a1", "label": "개인", "name": "Kim", "email": "me@x", "username": "kim",
             "hosts": ["github.com"], "color": "acct-1", "publicKey": "ssh-ed25519 AAA me@x",
             "hasPassword": true, "hasGhToken": false},
            {"id": "a2", "label": "회사", "name": "Kim", "email": "kim@corp", "username": "",
             "hosts": ["git.corp"], "color": "acct-2", "publicKey": "", "hasPassword": false,
             "hasGhToken": false},
        ],
        "folders": {"/work": "a2"},
        "tabs": {"t9": "a1"},
    })
}

struct Desk {
    srv: TestServer,
    env: Env,
    _home: tempfile::TempDir,
}

fn desk() -> Desk {
    let resolved = Arc::new(Mutex::new(
        json!({"accountId": "a2", "source": "folder", "folder": "/work", "path": "/work/x"}),
    ));
    let srv = TestServer::new(move |r| {
        let body = if r.path().ends_with("/resolve") {
            resolved.lock().unwrap().clone()
        } else {
            book()
        };
        (200, body.to_string().into_bytes())
    });
    let home = tempfile::tempdir().unwrap();
    let mut env = env_at(home.path(), srv.port);
    env.set("OTTERMINAL_TOOL_ID", "t1");
    Desk {
        srv,
        env,
        _home: home,
    }
}

impl Desk {
    fn run(&self, args: &[&str], input: &str) -> (i32, String, String) {
        let args: Vec<&str> = ["git-account"].iter().chain(args).copied().collect();
        run_with(
            &self.env,
            helper("otterctl").unwrap(),
            &args,
            input.as_bytes(),
        )
    }

    fn sent(&self, args: &[&str], input: &str) -> (String, Value, String) {
        let (code, out, err) = self.run(args, input);
        assert_eq!((code, err.as_str()), (0, ""), "{args:?} {out}");
        let last = self.srv.requests().last().cloned().unwrap();
        (format!("{} {}", last.method, last.target), last.json(), out)
    }
}

#[test]
fn list_marks_the_default_and_shows_no_secret() {
    let d = desk();
    let (_, _, out) = d.sent(&["list"], "");
    let lines: Vec<&str> = out.lines().collect();
    assert!(
        lines[0].starts_with("* 개인") && lines[0].contains("me@x"),
        "{out}"
    );
    assert!(lines[1].starts_with("  회사"), "{out}");
    let (_, _, raw) = d.sent(&["list", "--json"], "");
    assert_eq!(serde_json::from_str::<Value>(&raw).unwrap(), book());
}

#[test]
fn every_change_reaches_the_server() {
    let d = desk();
    let abs = |p: &str| otter_gocompat::filepath::abs(p).unwrap();
    let base = "/api/git-accounts";
    let key_file = d._home.path().join("k").to_string_lossy().into_owned();
    std::fs::write(&key_file, "PRIV\n").unwrap();
    for (args, input, want, body) in [
        (
            &[
                "add",
                "--label",
                "일",
                "--email",
                "k@x",
                "--username",
                "k",
                "--hosts",
                "a.b, c.d",
            ][..],
            "",
            format!("POST {base}/add"),
            json!({"label": "일", "email": "k@x", "username": "k", "hosts": ["a.b", "c.d"]}),
        ),
        (
            &["edit", "회사", "--label", "일"],
            "",
            format!("PUT {base}/item"),
            json!({"id": "a2", "label": "일"}),
        ),
        (
            &["remove", "kim@corp", "--yes"],
            "",
            format!("POST {base}/remove"),
            json!({"id": "a2"}),
        ),
        (
            &["default-host", "git.corp"],
            "",
            format!("PUT {base}/default-host"),
            json!({"host": "git.corp"}),
        ),
        (
            &["default", "a2"],
            "",
            format!("POST {base}/default"),
            json!({"id": "a2"}),
        ),
        (
            &["password", "개인"],
            "tok en\n",
            format!("PUT {base}/secret"),
            json!({"id": "a1", "kind": "password", "value": "tok en"}),
        ),
        (
            &["password", "개인", "--gh"],
            "ghp\r\n",
            format!("PUT {base}/secret"),
            json!({"id": "a1", "kind": "gh", "value": "ghp"}),
        ),
        (
            &["password", "개인", "--clear"],
            "",
            format!("PUT {base}/secret"),
            json!({"id": "a1", "kind": "password", "value": ""}),
        ),
        (
            &["key", "회사", "--make"],
            "",
            format!("POST {base}/key"),
            json!({"id": "a2", "action": "make"}),
        ),
        (
            &["key", "회사", "--import", key_file.as_str()],
            "",
            format!("POST {base}/key"),
            json!({"id": "a2", "action": "import", "key": "PRIV\n"}),
        ),
        (
            &["pin", "회사"],
            "",
            format!("PUT {base}/mappings"),
            json!({"toolId": "t1", "accountId": "a2"}),
        ),
        (
            &["pin", "--clear", "--tab", "t7"],
            "",
            format!("PUT {base}/mappings"),
            json!({"toolId": "t7", "accountId": ""}),
        ),
        (
            &["map", "회사", "x"],
            "",
            format!("PUT {base}/mappings"),
            json!({"folder": abs("x"), "accountId": "a2"}),
        ),
        (
            &["unmap"],
            "",
            format!("PUT {base}/mappings"),
            json!({"folder": abs("."), "accountId": ""}),
        ),
    ] {
        let (request, sent, out) = d.sent(args, input);
        assert_eq!((request, sent), (want, body), "{args:?}");
        assert!(!out.contains("tok en") && !out.contains("ghp"), "{out}");
    }
}

#[test]
fn which_says_why_and_key_prints_the_public_key() {
    let d = desk();
    let (_, _, out) = d.sent(&["which"], "");
    assert!(
        out.contains("회사") && out.contains("kim@corp") && out.contains("/work"),
        "{out}"
    );
    let (_, _, out) = d.sent(&["key", "개인"], "");
    assert_eq!(out, "ssh-ed25519 AAA me@x\n");
    let (_, _, out) = d.sent(&["maps"], "");
    assert!(
        out.contains("/work → 회사") && out.contains("t9 → 개인"),
        "{out}"
    );
}

#[test]
fn bad_use_is_refused_before_anything_is_sent() {
    let d = desk();
    for args in [
        &[][..],
        &["nope"],
        &["add"],
        &["edit", "개인"],
        &["remove", "개인"],
        &["password"],
        &["password", "개인"],
        &["key", "개인", "--make", "--remove"],
        &["pin"],
        &["pin", "개인", "--clear"],
        &["map"],
    ] {
        let (code, _, err) = d.run(args, "");
        assert_eq!(code, 2, "{args:?}");
        assert!(!err.is_empty(), "{args:?}");
    }
    assert!(d.srv.requests().iter().all(|r| r.method == "GET"));
    let (code, _, err) = d.run(&["default", "없는"], "");
    assert_eq!(code, 1);
    assert!(err.contains("없는"), "{err}");
    let (code, out, _) = d.run(&["--help"], "");
    assert_eq!(code, 0);
    assert!(out.contains("otterctl git-account which"));
}
