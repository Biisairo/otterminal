use serde_json::json;

use super::*;

const DONE: &str = r#"{"results":[{"toolId":"t1","agent":"claude","outcome":"resumed"},{"toolId":"t2","agent":"claude","outcome":"skipped","reason":"busy"}]}"#;

fn tmp() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

#[test]
fn session_resume_asks_for_one_tab_or_all() {
    let home = tmp();
    for (args, body) in [
        (
            &["session", "resume", "--at", "u-1"][..],
            json!({"id": "u-1"}),
        ),
        (
            &["session", "resume", "--at=u-1", "--force"][..],
            json!({"id": "u-1", "force": true}),
        ),
        (&["session", "resume", "--all"][..], json!({"all": true})),
    ] {
        let srv = TestServer::fixed(200, DONE);
        let (code, out, err) = ctl(&srv.env(home.path()), args);
        assert_eq!(
            (code, out.as_str(), err.as_str()),
            (0, "t1  resumed\nt2  skipped  busy\n", ""),
            "{args:?}"
        );
        let got = srv.requests();
        assert_eq!(got[0].target, "/api/tools/session/resume");
        assert_eq!(got[0].json(), body, "{args:?}");
    }
}

#[test]
fn session_resume_says_when_nothing_was_resumed() {
    let home = tmp();
    let srv = TestServer::fixed(200, r#"{"results":[]}"#);
    let got = ctl(&srv.env(home.path()), &["session", "resume", "--all"]);
    assert_eq!((got.0, got.1.as_str()), (1, "(끊긴 세션 없음)\n"));

    let unknown = r#"{"results":[{"toolId":"t1","agent":"claude","outcome":"skipped","reason":"unknown","needsForce":true}]}"#;
    let srv = TestServer::fixed(200, unknown);
    let env = srv.env(home.path());
    let got = ctl(&env, &["session", "resume", "--at", "u-1"]);
    assert_eq!((got.0, got.1.as_str()), (1, "t1  skipped  unknown\n"));
    assert!(got.2.contains("--force"), "{}", got.2);
    let got = ctl(&env, &["session", "resume", "--at", "u-1", "--json"]);
    assert_eq!((got.0, got.1.trim_end()), (1, unknown));
}

#[test]
fn session_resume_refuses_bad_arguments_without_asking() {
    let home = tmp();
    let srv = TestServer::fixed(200, DONE);
    let env = srv.env(home.path());
    for args in [
        &["session"][..],
        &["session", "list"][..],
        &["session", "resume"][..],
        &["session", "resume", "--at", "u", "--all"][..],
        &["session", "resume", "--all", "--force"][..],
        &["session", "resume", "--at"][..],
        &["session", "resume", "--nope"][..],
        &["session", "resume", "u-1"][..],
    ] {
        let got = ctl(&env, args);
        assert_eq!(got.0, 2, "{args:?}");
        assert!(got.1.is_empty() && !got.2.is_empty(), "{args:?}");
    }
    assert!(srv.requests().is_empty());
    let got = ctl(&env, &["session", "resume", "--help"]);
    assert_eq!(got.0, 0);
    assert!(got.1.contains("otterctl session resume"));
}

#[test]
fn session_resume_passes_a_refusal_on() {
    let home = tmp();
    let srv = TestServer::fixed(404, r#"{"error":"tool 없음: x"}"#);
    let got = ctl(
        &srv.env(home.path()),
        &["session", "resume", "--at", "none"],
    );
    assert_eq!((got.0, got.1.as_str()), (2, ""));
    assert!(got.2.contains("tool 없음"), "{}", got.2);
}
