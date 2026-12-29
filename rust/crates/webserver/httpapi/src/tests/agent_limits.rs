use std::convert::Infallible;
use std::fs;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use bytes::Bytes;
use http_body_util::Full;
use hyper_util::rt::TokioIo;
use serde_json::{Value, json};
use tokio_util::sync::CancellationToken;

use super::agent_logins::{Desk, conflict, desk_at, id_of, login};
use super::support::{LOCAL, call, get, post_json};

const WAIT: Duration = Duration::from_secs(10);
const POLL: Duration = Duration::from_millis(20);

#[derive(Default)]
struct Api {
    paths: Mutex<Vec<String>>,
    five_pct: Mutex<Vec<i64>>,
    slow: Mutex<Duration>,
    refuses: Mutex<bool>,
}

impl Api {
    fn answer(&self, path: &str) -> (u16, Value) {
        self.paths.lock().unwrap().push(path.to_owned());
        if path.ends_with("/token") {
            let new = json!({"access_token": "SECRET-new", "refresh_token": "SECRET-next"});
            return (200, new);
        }
        if std::mem::take(&mut *self.refuses.lock().unwrap()) {
            return (401, json!({}));
        }
        let pct = self.five_pct.lock().unwrap().pop().unwrap_or(10);
        let window = json!({
            "used_percent": pct, "limit_window_seconds": 18_000, "reset_at": 4_000_000_000_i64,
        });
        (200, json!({"rate_limit": {"primary_window": window}}))
    }

    fn renewals(&self) -> usize {
        let paths = self.paths.lock().unwrap();
        paths.iter().filter(|p| p.ends_with("/token")).count()
    }
}

async fn fake() -> (String, Arc<Api>) {
    let api = Arc::new(Api::default());
    let mut found = None;
    for port in 60_147..65_000 {
        if let Ok(l) = tokio::net::TcpListener::bind(("127.0.0.1", port)).await {
            found = Some((l, port));
            break;
        }
    }
    let (listener, port) = found.unwrap();
    let of = api.clone();
    tokio::spawn(async move {
        while let Ok((sock, _)) = listener.accept().await {
            let of = of.clone();
            let serve = hyper::service::service_fn(move |req: http::Request<_>| {
                let of = of.clone();
                async move {
                    let _: &hyper::body::Incoming = req.body();
                    let (status, body) = of.answer(req.uri().path());
                    let slow = *of.slow.lock().unwrap();
                    tokio::time::sleep(slow).await;
                    let mut res = http::Response::new(Full::new(Bytes::from(body.to_string())));
                    *res.status_mut() = http::StatusCode::from_u16(status).unwrap();
                    Ok::<_, Infallible>(res)
                }
            });
            tokio::spawn(
                hyper::server::conn::http1::Builder::new()
                    .serve_connection(TokioIo::new(sock), serve),
            );
        }
    });
    (format!("http://127.0.0.1:{port}"), api)
}

async fn rig() -> (Desk, Arc<Api>, String, String) {
    let (base, api) = fake().await;
    let d = desk_at(&base);
    let (a, b) = d.two().await;
    (d, api, a, b)
}

async fn until(mut done: impl AsyncFnMut() -> bool) {
    let waited = tokio::time::timeout(WAIT, async {
        while !done().await {
            tokio::time::sleep(POLL).await;
        }
    });
    waited.await.unwrap();
}

#[tokio::test]
async fn one_account_is_asked_and_shown() {
    let (d, _api, a, b) = rig().await;
    assert_eq!(d.ok("POST", "/refresh", json!({"id": a})).await["ok"], true);
    let list = d.list().await;
    let usage = &list["accounts"][0]["usage"];
    assert_eq!(usage["status"], "ok");
    assert_eq!(usage["windows"]["fiveHour"]["pct"], 10.0);
    assert!(list["accounts"][1]["usage"].get("windows").is_none());
    assert_eq!(
        list["autoswitch"],
        json!({"enabled": false, "status": "off"})
    );
    let again = d.refused("POST", "/refresh", json!({"id": a})).await;
    assert_eq!(again, conflict("agent_too_soon"));
    let none = d.refused("POST", "/refresh", json!({"id": "nope"})).await;
    assert_eq!(none, (404, "agent_account_not_found".to_owned()));
    fs::remove_file(d.dir().join(&b).join("auth.json")).unwrap();
    d.ok("POST", "/refresh", json!({"id": b})).await;
    let of_b = async || d.list().await["accounts"][1]["usage"]["status"].clone();
    assert_eq!(of_b().await, "relogin_required");
    fs::write(d.dir().join(&b).join("auth.json"), login("bob")).unwrap();
    assert_eq!(of_b().await, Value::Null);
}

#[tokio::test]
async fn switching_by_a_strategy_is_written_down() {
    let (d, api, a, b) = rig().await;
    *api.five_pct.lock().unwrap() = vec![20, 70];
    let best = json!({"strategy": "best", "by": "otterctl"});
    let v = d.ok("POST", "/switch", best).await;
    assert_eq!((&v["from"], &v["to"]), (&json!(a), &json!(b)));
    let v = d.ok("POST", "/switch", json!({"strategy": "next"})).await;
    assert_eq!(v["to"], json!(a));
    let past = d.ok("GET", "/history", Value::Null).await;
    let past = past["entries"].as_array().unwrap();
    let by: Vec<_> = past
        .iter()
        .map(|e| (e["trigger"].as_str().unwrap(), e["by"].as_str().unwrap()))
        .collect();
    assert_eq!(by, [("next", "ui"), ("best", "otterctl")]);
    assert_eq!(past[1]["headroomFrom"], 30.0);
    for body in [
        json!({}),
        json!({"strategy": "?"}),
        json!({"id": b, "by": "?"}),
    ] {
        let got = d.refused("POST", "/switch", body).await;
        assert_eq!(got, (400, "agent_account_invalid".to_owned()));
    }
}

#[tokio::test]
async fn a_lone_account_has_nowhere_to_go() {
    let d = desk_at("http://127.0.0.1:0");
    d.sign_in(&login("ann"));
    id_of(&d.ok("POST", "/add", json!({})).await);
    let got = d
        .refused("POST", "/switch", json!({"strategy": "next"}))
        .await;
    assert_eq!(got, conflict("agent_no_candidate"));
}

#[tokio::test]
async fn automatic_switching_has_its_own_settings() {
    let (d, _api, ..) = rig().await;
    let v = d.ok("GET", "/autoswitch", Value::Null).await;
    assert_eq!(v["settings"]["enabled"], false);
    assert_eq!(v["state"]["status"], "off");
    let put = json!({"enabled": true, "threshold": 80});
    let v = d.ok("PUT", "/autoswitch", put).await;
    assert_eq!(v["settings"]["threshold"], 80.0);
    assert_eq!(d.list().await["autoswitch"]["enabled"], true);
    assert!(d.dir().join("autoswitch.json").is_file());
    let r = get(&d.srv, "/api/claude-accounts/autoswitch").await;
    assert_eq!(r.json()["settings"]["enabled"], false);
    let got = d.refused("PUT", "/autoswitch", json!({"nope": 1})).await;
    assert_eq!(got, (400, "agent_account_invalid".to_owned()));
}

#[tokio::test]
async fn bundles_have_no_limits() {
    let (d, ..) = rig().await;
    for (method, action) in [
        ("POST", "refresh"),
        ("POST", "switch"),
        ("GET", "history"),
        ("GET", "autoswitch"),
        ("PUT", "autoswitch"),
    ] {
        let path = format!("/api/agent-accounts/{action}?agent=pi");
        let head = [("Content-Type", "application/json")];
        let r = call(&d.srv, method, &path, &head, r#"{"id":"x"}"#, LOCAL).await;
        let code = r.header("X-Error-Code");
        assert_eq!(
            (r.status, code.as_str()),
            (400, "agent_account_invalid"),
            "{path}"
        );
    }
    let list = get(&d.srv, "/api/agent-accounts?agent=pi").await.json();
    assert!(list.get("autoswitch").is_none());
}

#[tokio::test]
async fn the_recorded_limits_give_way_to_the_accounts() {
    let d = desk_at("http://127.0.0.1:0");
    let limits = async || {
        let r = get(&d.srv, "/api/tools/activity").await.json();
        let all = r["limits"].as_array().unwrap().clone();
        all.iter()
            .map(|l| l["agent"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>()
    };
    for agent in ["codex", "omp"] {
        let body = json!({"toolId": "t1", "agent": agent, "usage": {
            "rateLimits": {"five_hour": {"usedPct": 12.5}},
        }});
        let r = post_json(&d.srv, "/api/tools/usage", &body.to_string()).await;
        assert_eq!(r.status, 200, "{}", r.body);
    }
    assert_eq!(limits().await, ["codex", "omp"]);
    d.sign_in(&login("ann"));
    let id = id_of(&d.ok("POST", "/add", json!({})).await);
    assert_eq!(limits().await, ["omp"]);
    d.ok("POST", "/remove", json!({"id": id})).await;
    assert_eq!(limits().await, ["codex", "omp"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_running_server_asks_by_itself_and_finishes_what_it_began() {
    let (d, api, _, b) = rig().await;
    let stop = CancellationToken::new();
    d.srv.start_agent_accounts(stop.clone());
    until(async || {
        let list = d.list().await;
        let all = list["accounts"].as_array().unwrap();
        all.iter().all(|a| a["usage"]["status"] == "ok")
    })
    .await;
    stop.cancel();
    assert_eq!(api.renewals(), 0);

    let (d, api, _, b2) = rig().await;
    assert_ne!(b, b2);
    *api.refuses.lock().unwrap() = true;
    *api.slow.lock().unwrap() = Duration::from_millis(150);
    let asked = tokio::time::timeout(
        Duration::from_millis(220),
        d.ok("POST", "/refresh", json!({"id": b2})),
    );
    assert!(asked.await.is_err());
    assert_eq!(api.renewals(), 1);
    d.srv.finish_agent_accounts().await;
    let kept = fs::read_to_string(d.dir().join(&b2).join("auth.json")).unwrap();
    assert!(kept.contains("SECRET-next"));
}
