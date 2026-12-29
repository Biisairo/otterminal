use std::collections::HashMap;

use serde_json::{Value, json};

use super::*;

const CODEX: &str = r#"{"activeId":"c1","accounts":[
 {"id":"c1","email":"ann@x.com","organizationName":"Team","alias":"work","active":true,"usage":{"status":"ok",
   "windows":{"fiveHour":{"pct":34,"resetsInSec":7800,"level":""},"scoped":[{"name":"30d","pct":95,"level":"critical"}]},"pace":{}}},
 {"id":"c2","email":"bob@x.com","organizationName":"","usage":{"pace":{}}}],
 "autoswitch":{"enabled":false,"status":"off"}}"#;
const PI: &str = r#"{"activeId":"","accounts":[{"id":"p1","email":"","alias":"회사"}]}"#;
const AUTO: &str = r#"{"settings":{"enabled":true,"threshold":90,"intervalSeconds":60,"cooldownSeconds":300,
 "hysteresisPct":10,"strategy":"best","unhealthyTicks":3},"state":{"status":"on","quarantined":["c2"]}}"#;
const MAPS: &str =
    r#"{"folders":{"/repo":{"accountId":"p1"}},"tabs":{"tool-9":{"accountId":"p1"}}}"#;
const RISK: &str = "여러 구독 계정을 자동으로 돌려 쓰면";

struct Desk {
    srv: TestServer,
    _home: tempfile::TempDir,
    env: Env,
}

fn desk(routes: &[(&str, &str)]) -> Desk {
    let routes: HashMap<String, Vec<u8>> = routes
        .iter()
        .map(|(k, v)| ((*k).to_owned(), v.as_bytes().to_vec()))
        .collect();
    let srv = TestServer::new(
        move |r| match routes.get(&format!("{} {}", r.method, r.target)) {
            Some(body) => (200, body.clone()),
            None => (404, br#"{"code":"x","message":"none"}"#.to_vec()),
        },
    );
    let home = tempfile::tempdir().unwrap();
    let env = srv.env(home.path());
    Desk {
        srv,
        _home: home,
        env,
    }
}

impl Desk {
    fn run(&self, args: &[&str]) -> (i32, String, String) {
        let mut full = vec!["account"];
        full.extend_from_slice(args);
        ctl(&self.env, &full)
    }

    fn sent(&self) -> Value {
        self.srv.requests().pop().unwrap().json()
    }
}

const CODEX_LIST: (&str, &str) = ("GET /api/agent-accounts?agent=codex", CODEX);
const PI_LIST: (&str, &str) = ("GET /api/agent-accounts?agent=pi", PI);

#[test]
fn each_agent_lists_its_own_accounts() {
    let d = desk(&[CODEX_LIST, PI_LIST]);
    let (rc, out, err) = d.run(&["list", "--agent", "codex"]);
    assert_eq!((rc, err.as_str()), (0, ""));
    assert_eq!(
        out,
        "* work <ann@x.com>  org=Team  id=c1\n  bob@x.com  org=  id=c2\n"
    );
    assert_eq!(d.run(&["list", "--agent", "pi"]).1, "  회사  id=p1\n");
    let (_, out, _) = d.run(&["list", "--agent=codex", "--json"]);
    let v: Value = serde_json::from_str(&out).unwrap();
    assert_eq!(
        (&v["schemaVersion"], &v["activeId"]),
        (&json!(1), &json!("c1"))
    );
}

#[test]
fn an_unknown_agent_is_refused_before_any_request() {
    let d = desk(&[]);
    for sub in ["list", "add", "maps", "history"] {
        for agent in ["claude", "omp", "nope"] {
            let (rc, _, err) = d.run(&[sub, "--agent", agent]);
            assert_eq!(rc, 2, "{sub} {agent}");
            assert!(err.contains("codex, pi"), "{err}");
        }
    }
    let (rc, _, err) = d.run(&["reset", "--agent", "codex", "work"]);
    assert!(rc == 2 && err.contains("모르는 인자: --agent"), "{err}");
    assert!(d.srv.requests().is_empty());
}

#[test]
fn adding_takes_a_name_only_for_named_logins() {
    let d = desk(&[
        (
            "POST /api/agent-accounts/add?agent=codex",
            r#"{"created":true,"account":{"id":"c3","email":"eve@x.com"}}"#,
        ),
        (
            "POST /api/agent-accounts/add?agent=pi",
            r#"{"created":true,"account":{"id":"p2","email":"","alias":"개인"}}"#,
        ),
    ]);
    let (rc, out, _) = d.run(&["add", "--agent", "codex"]);
    assert_eq!((rc, out.as_str()), (0, "등록: eve@x.com  id=c3\n"));
    assert_eq!(d.sent(), json!({}));
    let (rc, out, _) = d.run(&["add", "--agent", "pi", "개인"]);
    assert_eq!(rc, 0);
    assert!(out.starts_with("등록: 개인  id=p2\n"), "{out}");
    assert!(out.contains("/login"), "{out}");
    assert_eq!(d.sent(), json!({"alias": "개인"}));
    let asked = d.srv.requests().len();
    assert_eq!(d.run(&["add", "--agent", "pi"]).0, 2);
    assert_eq!(d.run(&["add", "--agent", "codex", "x"]).0, 2);
    assert_eq!(d.srv.requests().len(), asked);
}

#[test]
fn switching_tells_what_keeps_the_old_account() {
    let d = desk(&[
        CODEX_LIST,
        (
            "POST /api/agent-accounts/switch?agent=codex",
            r#"{"from":"c9","to":"c2","outgoing":"added","pinnedRunning":true}"#,
        ),
    ]);
    let (rc, out, err) = d.run(&["switch", "--agent", "codex", "bob@x.com"]);
    assert_eq!((rc, err.as_str()), (0, ""));
    assert_eq!(d.sent(), json!({"id": "c2", "by": "otterctl"}));
    assert!(out.contains("\n전환: bob@x.com\n"), "{out}");
    for part in [
        "다음에 실행하는 codex 부터",
        "otterminal 밖에서 띄운 codex",
        "새 계정으로 등록했습니다",
        "id=c9",
        "고정 실행 중인 탭이 있습니다",
    ] {
        assert!(out.contains(part), "{part}: {out}");
    }
    assert!(!out.contains("Claude"), "{out}");
    d.run(&["switch", "--agent", "codex", "--strategy", "best"]);
    assert_eq!(d.sent(), json!({"strategy": "best", "by": "otterctl"}));
}

#[test]
fn usage_and_history_read_the_agent() {
    let d = desk(&[
        CODEX_LIST,
        ("POST /api/agent-accounts/refresh?agent=codex", "{}"),
        (
            "GET /api/agent-accounts/history?agent=codex&limit=5",
            r#"{"entries":[{"at":1800000000,"from":"c1","to":"c2","trigger":"manual","by":"ui"}]}"#,
        ),
    ]);
    let (rc, out, err) = d.run(&["usage", "--agent", "codex", "work", "--refresh"]);
    assert_eq!((rc, err.as_str()), (0, ""));
    assert!(
        out.contains("5시간 34%") && out.contains("30d 95% (위험)"),
        "{out}"
    );
    let asked = d.srv.requests();
    assert!(
        asked
            .iter()
            .any(|r| r.method == "POST" && r.json() == json!({"id": "c1"}))
    );
    let (rc, out, _) = d.run(&["history", "--agent", "codex", "--limit", "5"]);
    assert_eq!(rc, 0);
    assert!(out.contains("work <ann@x.com> → bob@x.com"), "{out}");
}

#[test]
fn turning_auto_switch_on_shows_the_risk() {
    let d = desk(&[
        CODEX_LIST,
        ("PUT /api/agent-accounts/autoswitch?agent=codex", AUTO),
        ("GET /api/agent-accounts/autoswitch?agent=codex", AUTO),
    ]);
    let (rc, out, _) = d.run(&["auto", "--agent", "codex", "on"]);
    assert_eq!(rc, 0);
    assert_eq!(d.sent(), json!({"enabled": true}));
    assert!(
        out.starts_with("자동 전환: 켜짐\n") && out.contains(RISK),
        "{out}"
    );
    assert!(!d.run(&["auto", "--agent", "codex", "off"]).1.contains(RISK));
    let (rc, out, _) = d.run(&["auto", "--agent", "codex", "status"]);
    assert_eq!(rc, 0);
    assert!(out.contains("bob@x.com") && !out.contains(RISK), "{out}");
}

#[test]
fn an_agent_without_limits_has_no_limit_commands() {
    let d = desk(&[PI_LIST]);
    for args in [
        &["usage"][..],
        &["history"],
        &["switch", "회사"],
        &["auto", "on"],
        &["auto", "status"],
    ] {
        let mut full = args.to_vec();
        full.extend(["--agent", "pi"]);
        let (rc, _, err) = d.run(&full);
        assert_eq!(rc, 2, "{args:?}");
        assert!(err.contains("pi 에는 한도와 전환이 없습니다"), "{err}");
    }
    assert!(d.srv.requests().is_empty());
}

#[test]
fn pins_and_links_go_to_the_agent() {
    let d = desk(&[
        PI_LIST,
        ("PUT /api/agent-accounts/mappings?agent=pi", MAPS),
        ("GET /api/agent-accounts/mappings?agent=pi", MAPS),
    ]);
    let (rc, out, err) = d.run(&["pin", "--agent", "pi", "--tab", "tool-9", "회사"]);
    assert_eq!((rc, err.as_str()), (0, ""));
    assert_eq!(d.sent(), json!({"toolId": "tool-9", "accountId": "p1"}));
    assert_eq!(
        out,
        "탭 지정: tool-9 → 회사\n실행 중인 pi 에는 적용되지 않고 다음 실행부터 적용됩니다.\n"
    );
    let (rc, out, _) = d.run(&["map", "--agent", "pi", "회사", "/repo"]);
    assert_eq!(rc, 0);
    assert!(out.ends_with("다음 pi 실행부터 적용됩니다.\n"), "{out}");
    assert_eq!(d.run(&["unmap", "--agent", "pi", "/repo"]).0, 0);
    assert_eq!(d.sent()["accountId"], "");
    assert_eq!(
        d.run(&["maps", "--agent", "pi"]).1,
        "폴더 연결:\n  /repo → 회사\n탭 지정:\n  tool-9 → 회사\n"
    );
}
