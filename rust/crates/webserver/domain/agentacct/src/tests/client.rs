use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::sync::mpsc;
use std::thread;

use otter_webserver_domain_claudeacct::Sentinel;
use serde_json::{Value, json};

use super::owned::login;
use crate::{Client, Login, LoginApi};

struct Seen {
    line: String,
    heads: Vec<String>,
    body: String,
}

fn serve(status: u16, answer: Value) -> (Client, mpsc::Receiver<Seen>) {
    let listener = (60_147..65_000)
        .find_map(|port| TcpListener::bind(("127.0.0.1", port)).ok())
        .unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        let (mut sock, _) = listener.accept().unwrap();
        let mut from = BufReader::new(sock.try_clone().unwrap());
        let mut heads = Vec::new();
        loop {
            let mut line = String::new();
            from.read_line(&mut line).unwrap();
            if line.trim().is_empty() {
                break;
            }
            heads.push(line.trim().to_lowercase());
        }
        let length = heads
            .iter()
            .find_map(|h| h.strip_prefix("content-length: "))
            .map_or(0, |n| n.parse().unwrap());
        let mut body = vec![0; length];
        from.read_exact(&mut body).unwrap();
        tx.send(Seen {
            line: heads.remove(0),
            heads,
            body: String::from_utf8(body).unwrap(),
        })
        .unwrap();
        let answer = answer.to_string();
        write!(
            sock,
            "HTTP/1.1 {status} X\r\nretry-after: 7\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{answer}",
            answer.len()
        )
        .unwrap();
    });
    (Client::new(&base, "otterminal/1"), rx)
}

fn of(v: &Value) -> Login {
    Login::parse(v.to_string().as_bytes()).unwrap()
}

#[tokio::test]
async fn limits_are_asked_with_the_token_and_the_workspace() {
    let (client, seen) = serve(200, json!({"ok": 1}));
    let raw = client.limits(&of(&login("ann", "s1", "r"))).await.unwrap();
    assert_eq!(raw, br#"{"ok":1}"#);
    let seen = seen.recv().unwrap();
    assert_eq!(seen.line, "get /wham/usage http/1.1");
    for want in [
        "authorization: bearer at",
        "chatgpt-account-id: s1",
        "user-agent: otterminal/1",
    ] {
        assert!(seen.heads.iter().any(|h| h == want), "{want}");
    }
}

#[tokio::test]
async fn a_refused_question_tells_its_status() {
    let (client, _seen) = serve(429, json!({"token": "at"}));
    let e = client
        .limits(&of(&login("ann", "s1", "r")))
        .await
        .unwrap_err();
    let status = e.http_status().unwrap();
    assert_eq!((status.status, status.retry_after.as_str()), (429, "7"));
}

#[tokio::test]
async fn renewing_uses_the_client_that_made_the_login() {
    let mut made = login("ann", "s1", "r-1");
    made["tokens"]["oauth_provenance"] = json!({"issuer": "https://x.test/", "client_id": "mine"});
    for (v, client_id) in [
        (login("ann", "s1", "r-1"), "app_EMoamEEZ73f0CkXaXp7hrann"),
        (made, "mine"),
    ] {
        let (client, seen) = serve(200, json!({"access_token": "a2", "refresh_token": "r-2"}));
        let got = client.renew(&of(&v)).await.unwrap();
        assert_eq!(
            (got.access_token.as_str(), got.refresh_token.as_str()),
            ("a2", "r-2")
        );
        assert_eq!(got.id_token, "");
        let seen = seen.recv().unwrap();
        assert_eq!(seen.line, "post /oauth/token http/1.1");
        assert_eq!(
            serde_json::from_str::<Value>(&seen.body).unwrap(),
            json!({"grant_type": "refresh_token", "refresh_token": "r-1", "client_id": client_id})
        );
    }
}

#[test]
fn the_real_places_are_used_when_none_is_given() {
    let client = Client::new("", "");
    let mut v = login("ann", "s1", "r");
    assert_eq!(
        client.limits_url(),
        "https://chatgpt.com/backend-api/wham/usage"
    );
    assert_eq!(
        client.token_url(&of(&v)),
        "https://auth.openai.com/oauth/token"
    );
    v["tokens"]["oauth_provenance"] = json!({"issuer": "https://x.test/", "client_id": "mine"});
    assert_eq!(client.token_url(&of(&v)), "https://x.test/oauth/token");
}

#[tokio::test]
async fn only_final_refusals_ask_for_a_new_login() {
    for (status, answer, dead) in [
        (400, json!({"error": "invalid_grant"}), true),
        (
            400,
            json!({"error": {"code": "refresh_token_reused"}}),
            true,
        ),
        (403, json!({"code": "REFRESH_TOKEN_EXPIRED"}), true),
        (400, json!({"error": "refresh_token_invalidated"}), true),
        (401, json!({}), true),
        (400, json!({"error": "invalid_request"}), false),
        (403, json!({"error": "invalid_grant"}), false),
        (500, json!("r-secret"), false),
        (200, json!({}), false),
        (200, json!([]), false),
    ] {
        let (client, _seen) = serve(status, answer.clone());
        let e = client
            .renew(&of(&login("ann", "s1", "r-secret")))
            .await
            .err()
            .unwrap();
        assert_eq!(e.is(Sentinel::ReloginRequired), dead, "{status} {answer}");
        assert!(!e.to_string().contains("secret"), "{e}");
    }
}
