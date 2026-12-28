use serde_json::json;

use super::support::*;
use super::toolenv::tool_env;

const HEADLESS: &str = "/api/tools/headless";

#[tokio::test]
async fn a_headless_tool_is_made_in_the_background() {
    let env = tool_env(|_| {});
    let dir = tempfile::tempdir().unwrap();
    let cwd = dir.path().to_str().unwrap();
    let body = json!({"cwd": cwd, "command": "echo hi"}).to_string();
    let r = post_json(&env.srv, HEADLESS, &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
    let mut out = r.json();
    let id = out["toolId"].take();
    assert!(id.as_str().is_some_and(|s| !s.is_empty()), "{id}");
    assert_eq!(
        out,
        json!({"cols": 120, "command": "echo hi", "cwd": cwd, "headless": true, "rows": 40, "toolId": null})
    );
    assert_eq!(
        *env.cmds.published.lock().unwrap(),
        [r#"{"action":"tools_background_changed","args":null}"#]
    );
    let r = post_json(&env.srv, HEADLESS, "{").await;
    assert_eq!(r.status, 400, "{}", r.body);
}

#[tokio::test]
async fn a_headless_tool_needs_an_existing_absolute_folder() {
    let env = tool_env(|_| {});
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("f.txt");
    std::fs::write(&file, "x").unwrap();
    let none = dir.path().join("none");
    for cwd in [none.to_str().unwrap(), file.to_str().unwrap(), "."] {
        let body = json!({"cwd": cwd, "command": "echo hi"}).to_string();
        let r = post_json(&env.srv, HEADLESS, &body).await;
        assert_eq!(r.status, 400, "{cwd} {}", r.body);
        assert_eq!(
            r.header(otter_shared_httpresp::CODE_HEADER),
            otter_webserver_apierr::CODE_TOOL_CWD_MISSING
        );
        assert!(
            r.json()["error"].as_str().unwrap().contains(cwd),
            "{}",
            r.body
        );
    }
    assert!(
        env.hub.last.lock().unwrap().is_none(),
        "거절하고도 만들었다"
    );
    let r = post_json(&env.srv, HEADLESS, r#"{"command":"echo hi"}"#).await;
    assert_eq!(r.status, 200, "{}", r.body);
}
