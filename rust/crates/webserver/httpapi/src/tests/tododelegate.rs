use serde_json::{Value, json};

use super::attnenv::*;
use super::support::*;
use super::todos::{add, change, env, list, offer, report, settle, text};

async fn delegate(env: &Env, from: &str, item: &Value, to: &str) -> (u16, String, Value) {
    let r = post(
        &env.srv,
        "/api/todos/delegate",
        &json!({"id": "p1", "from": from, "item": item["id"], "rev": item["rev"], "to": to})
            .to_string(),
    )
    .await;
    (r.status, r.header("X-Error-Code"), r.json())
}

async fn list_of(env: &Env, tool: &str) -> Value {
    get(&env.srv, &format!("/api/todos?id={tool}")).await.json()
}

async fn worker_edits(env: &Env, patch: Value) {
    let item = list_of(env, "p2").await["items"][0].clone();
    let (status, v) = change(
        env,
        json!({"id": "p2", "from": "p2", "op": "edit", "item": item["id"], "rev": item["rev"], "patch": patch}),
    )
    .await;
    assert_eq!(status, 200, "{v}");
}

async fn delegated() -> Env {
    let env = env();
    report(&env, "idle", "").await;
    let v = add(&env, "p1", "맡길 일").await;
    let (status, _, v) = delegate(&env, "p1", &v["items"][0], "p2").await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["items"][0]["state"], "doing");
    assert_eq!(v["items"][0]["assignee"], "p2");
    env
}

async fn mine(env: &Env) -> Value {
    list(env).await["items"][0].clone()
}

#[tokio::test]
async fn the_worker_gets_the_item_and_its_result_comes_back() {
    let env = delegated().await;
    let theirs = list_of(&env, "p2").await;
    assert_eq!(theirs["items"][0]["title"], "맡길 일");
    assert_eq!(theirs["undelivered"], true);
    assert!(offer(&env).await.is_none(), "맡긴 것을 자신에게 알렸다");
    worker_edits(&env, json!({"state": "doing"})).await;
    assert!(offer(&env).await.is_none(), "시작을 알렸다");
    worker_edits(&env, json!({"state": "done", "result": "속내\n결과"})).await;
    let i = mine(&env).await;
    assert_eq!(
        (&i["state"], &i["result"]),
        (&json!("done"), &json!("속내\n결과"))
    );
    let o = offer(&env).await.expect("맡긴 쪽을 깨우지 않았다");
    assert!(
        text(&o).contains("에이전트(p2)가 맡은 일 완료: 맡길 일"),
        "{o}"
    );
    assert!(!text(&o).contains("속내"), "{o}");
}

#[tokio::test]
async fn a_blocked_worker_blocks_the_item_and_resuming_is_quiet() {
    let env = delegated().await;
    worker_edits(&env, json!({"state": "blocked", "reason": "권한이 없다"})).await;
    let i = mine(&env).await;
    assert_eq!(
        (&i["state"], &i["reason"]),
        (&json!("blocked"), &json!("권한이 없다"))
    );
    let o = offer(&env).await.expect("깨우지 않았다");
    assert!(text(&o).contains("맡은 일 막힘"), "{o}");
    settle(&env, &o, "entered").await;
    worker_edits(&env, json!({"state": "doing"})).await;
    let i = mine(&env).await;
    assert_eq!((&i["state"], &i["reason"]), (&json!("doing"), &json!("")));
    assert_eq!(list(&env).await["undelivered"], false);
}

#[tokio::test]
async fn a_vanished_worker_blocks_the_item() {
    let env = delegated().await;
    let srv = env.srv.clone();
    tokio::task::spawn_blocking(move || srv.prune_todos(&|id| id != "p2"))
        .await
        .unwrap();
    let i = mine(&env).await;
    assert_eq!(i["state"], "blocked");
    assert_ne!(i["reason"], "");
    assert!(offer(&env).await.is_some());
}

#[tokio::test]
async fn an_agent_that_left_its_tab_blocks_but_a_cleared_one_does_not() {
    let env = delegated().await;
    let gone = |env: &Env| {
        let srv = env.srv.clone();
        async move {
            tokio::task::spawn_blocking(move || srv.worker_gone("p2"))
                .await
                .unwrap()
        }
    };
    assert!(!gone(&env).await, "모르는 것을 끝났다고 했다");
    env.io.set_foreground("p2", "claude");
    assert!(!gone(&env).await);
    assert_eq!(mine(&env).await["state"], "doing");
    env.io.set_foreground("p2", "zsh");
    assert!(gone(&env).await);
    assert_eq!(mine(&env).await["state"], "blocked");
}

#[tokio::test]
async fn delegation_is_refused_when_it_would_be_unclear() {
    let env = delegated().await;
    let busy = mine(&env).await;
    let (status, code, _) = delegate(&env, "p1", &busy, "p2").await;
    assert_eq!((status, code.as_str()), (409, "already_delegated"));
    let got = list_of(&env, "p2").await["items"][0].clone();
    let r = post(
        &env.srv,
        "/api/todos/delegate",
        &json!({"id": "p2", "from": "p2", "item": got["id"], "rev": got["rev"], "to": "p1"})
            .to_string(),
    )
    .await;
    assert_eq!(
        (r.status, r.header("X-Error-Code").as_str()),
        (409, "delegated_item")
    );

    let v = add(&env, "p1", "둘째").await;
    let mut second = v["items"][1].clone();
    for (from, to, want) in [("p2", "p2", 400), ("p1", "p1", 400), ("p1", "none", 404)] {
        let (status, _, v) = delegate(&env, from, &second, to).await;
        assert_eq!(status, want, "{from} {to} {v}");
    }
    second["rev"] = json!(99);
    let (status, code, _) = delegate(&env, "p1", &second, "p2").await;
    assert_eq!((status, code.as_str()), (409, "stale_item"));
    assert_eq!(
        list_of(&env, "p2").await["items"].as_array().unwrap().len(),
        1
    );
}

#[tokio::test]
async fn an_assignee_named_by_tab_is_kept_as_its_tool() {
    let mut index = IdIndex::default();
    for (id, tool) in [("p1", "p1"), ("tab-2", "p2")] {
        index.resolve.insert(id.to_owned(), tool.to_owned());
    }
    let env = tracked_with(&["p1", "p2"], |d| {
        d.work_index = Some(std::sync::Arc::new(index));
    });
    add(&env, "p1", "일").await;
    for (given, want) in [("tab-2", "p2"), ("옆자리 동료", "옆자리 동료")] {
        let i = mine(&env).await;
        let (status, v) = change(
            &env,
            json!({"id": "p1", "from": "p1", "op": "edit", "item": i["id"], "rev": i["rev"], "patch": {"assignee": given}}),
        )
        .await;
        assert_eq!(status, 200, "{v}");
        assert_eq!(v["items"][0]["assignee"], want);
    }
}
