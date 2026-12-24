use serde_json::json;

use super::support::*;
use super::toolenv::tool_env;

const HEADLESS: &str = "/api/tools/headless";

#[tokio::test]
async fn a_headless_tool_is_made_in_the_background() {
    let env = tool_env(|_| {});
    let body = json!({"cwd": "/tmp", "command": "echo hi"}).to_string();
    let r = post_json(&env.srv, HEADLESS, &body).await;
    assert_eq!(r.status, 200, "{}", r.body);
    let mut out = r.json();
    let id = out["toolId"].take();
    assert!(id.as_str().is_some_and(|s| !s.is_empty()), "{id}");
    assert_eq!(
        out,
        json!({"cols": 120, "command": "echo hi", "cwd": "/tmp", "headless": true, "rows": 40, "toolId": null})
    );
    assert_eq!(
        *env.cmds.published.lock().unwrap(),
        [r#"{"action":"tools_background_changed","args":null}"#]
    );
    let r = post_json(&env.srv, HEADLESS, "{").await;
    assert_eq!(r.status, 400, "{}", r.body);
}
