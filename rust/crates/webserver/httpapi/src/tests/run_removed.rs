use serde_json::Value;

use super::support::*;
use super::toolenv::tool_env;
use crate::channel::Outbox;

const GONE: [(&str, &str); 24] = [
    ("GET", "/api/runs"),
    ("POST", "/api/runs"),
    ("POST", "/api/runs/members"),
    ("POST", "/api/runs/report"),
    ("POST", "/api/runs/close"),
    ("POST", "/api/runs/branch/close"),
    ("GET", "/api/runs/preamble"),
    ("GET", "/api/runs/team"),
    ("POST", "/api/runs/attach"),
    ("POST", "/api/runs/detach"),
    ("POST", "/api/runs/succeed"),
    ("POST", "/api/runs/handoff"),
    ("POST", "/api/runs/assign"),
    ("POST", "/api/runs/coordinate"),
    ("POST", "/api/runs/recover"),
    ("POST", "/api/runs/room"),
    ("GET", "/api/runs/tree"),
    ("GET", "/api/runs/issues"),
    ("GET", "/api/runs/issue-tree"),
    ("POST", "/api/runs/context"),
    ("GET", "/api/runs/x/graph"),
    ("DELETE", "/api/runs/x"),
    ("DELETE", "/api/runs/"),
    ("GET", "/api/runs/x"),
];

#[tokio::test]
async fn run_paths_answer_like_any_unknown_path() {
    let env = tool_env(|_| {});
    let json = [("Content-Type", "application/json")];
    for (method, path) in GONE {
        let known = call(&env.srv, method, "/api/no-such-path", &json, "{}", LOCAL).await;
        let r = call(&env.srv, method, path, &json, "{}", LOCAL).await;
        assert_eq!(r.status, 404, "{method} {path} {}", r.body);
        assert_eq!(r.status, known.status, "{method} {path}");
        let code = |body: &str| {
            serde_json::from_str::<Value>(body)
                .ok()
                .map(|v| v["error"].clone())
        };
        assert_eq!(code(&r.body), code(&known.body), "{method} {path}");
    }
}

#[tokio::test]
async fn run_topics_are_unknown() {
    let env = tool_env(|_| {});
    for topic in ["runs", "run:x"] {
        let out = Outbox::new();
        assert!(
            env.srv
                .topics
                .subscribe(1, &out, topic, None, None)
                .await
                .is_err(),
            "{topic}"
        );
    }
}
