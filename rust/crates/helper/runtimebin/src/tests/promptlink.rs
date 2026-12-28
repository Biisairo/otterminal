use std::io::{PipeWriter, Write, pipe};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use otter_shared_apipath as apipath;
use serde_json::{Value, json};

use super::{Req, TestServer};
use crate::otterctl::promptlink::{serve_link, serve_queue};

const WITHIN: Duration = Duration::from_secs(5);
const HELD: Duration = Duration::from_secs(8);

#[derive(Clone, Default)]
struct Out(Arc<Mutex<Vec<u8>>>);

impl Write for Out {
    fn write(&mut self, b: &[u8]) -> std::io::Result<usize> {
        self.0.lock().unwrap().extend_from_slice(b);
        Ok(b.len())
    }
    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl Out {
    fn lines(&self) -> Vec<Value> {
        String::from_utf8(self.0.lock().unwrap().clone())
            .unwrap()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect()
    }
}

struct Link {
    srv: TestServer,
    out: Out,
    stdin: PipeWriter,
    run: JoinHandle<i32>,
    _home: tempfile::TempDir,
}

fn start(handler: impl Fn(&Req, usize) -> (u16, Vec<u8>) + Send + Sync + 'static) -> Link {
    start_with(200, handler)
}

fn start_with(
    result_status: u16,
    handler: impl Fn(&Req, usize) -> (u16, Vec<u8>) + Send + Sync + 'static,
) -> Link {
    let polls = AtomicUsize::new(0);
    let srv = TestServer::new(move |r: &Req| {
        if r.path() == apipath::TOOLS_PROMPT_RESULT {
            return (result_status, b"{}".to_vec());
        }
        if r.path() == apipath::TOOLS_SUBAGENTS {
            return (200, br#"{"ok":true}"#.to_vec());
        }
        handler(r, polls.fetch_add(1, Ordering::SeqCst))
    });
    let home = tempfile::tempdir().unwrap();
    let env = srv.env(home.path());
    let (rd, stdin) = pipe().unwrap();
    let out = Out::default();
    let mut w = out.clone();
    let run = thread::spawn(move || serve_link(&env, "t1", rd, &mut w));
    Link {
        srv,
        out,
        stdin,
        run,
        _home: home,
    }
}

fn hold() -> (u16, Vec<u8>) {
    thread::sleep(HELD);
    (200, br#"{"closed":true}"#.to_vec())
}

fn offer() -> (u16, Vec<u8>) {
    (
        200,
        json!({"offer": {"id": "o1", "text": "하나\n둘", "chats": [{"room": "r1", "id": "m1"}]}})
            .to_string()
            .into_bytes(),
    )
}

fn until(what: &str, ok: impl Fn() -> bool) {
    let end = Instant::now() + WITHIN;
    while !ok() {
        assert!(Instant::now() < end, "{what}");
        thread::sleep(Duration::from_millis(10));
    }
}

fn results(srv: &TestServer) -> Vec<Value> {
    srv.requests()
        .iter()
        .filter(|r| r.path() == apipath::TOOLS_PROMPT_RESULT)
        .map(Req::json)
        .collect()
}

fn agents(srv: &TestServer) -> Vec<Value> {
    srv.requests()
        .iter()
        .filter(|r| r.path() == apipath::TOOLS_SUBAGENTS)
        .map(Req::json)
        .collect()
}

fn waits(srv: &TestServer) -> Vec<String> {
    srv.requests()
        .iter()
        .filter(|r| r.path() == apipath::TOOLS_PROMPT_WAIT)
        .map(|r| r.target.clone())
        .collect()
}

#[test]
fn relays_offer_and_posts_result() {
    let mut l = start(|_, n| if n == 0 { offer() } else { hold() });
    until("글을 넘기지 않았다", || !l.out.lines().is_empty());
    assert_eq!(
        l.out.lines(),
        [
            json!({"t": "offer", "id": "o1", "text": "하나\n둘", "chats": [{"room": "r1", "id": "m1"}]})
        ]
    );
    until("대기를 다시 열지 않았다", || {
        waits(&l.srv).len() == 2
    });
    let seen = waits(&l.srv);
    assert_eq!(seen[0], seen[1], "한 연결은 같은 이름을 쓴다");
    assert!(seen[0].contains("id=t1&link="), "{seen:?}");
    writeln!(
        l.stdin,
        r#"{{"t":"result","id":"o1","result":"dropped","reason":"r"}}"#
    )
    .unwrap();
    until("결과를 보내지 않았다", || {
        !results(&l.srv).is_empty()
    });
    let got = results(&l.srv).remove(0);
    assert_eq!(got["id"], "t1");
    assert_eq!(got["offer"], "o1");
    assert_eq!(got["result"], "dropped");
    assert_eq!(got["reason"], "r");
    assert!(seen[0].ends_with(got["link"].as_str().unwrap()));
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn relays_a_mid_turn_offer_and_its_missed_result() {
    let mut l = start(|_, n| {
        if n == 0 {
            (
                200,
                br#"{"offer":{"id":"o1","text":"a","mid":true}}"#.to_vec(),
            )
        } else {
            hold()
        }
    });
    until("글을 넘기지 않았다", || !l.out.lines().is_empty());
    assert_eq!(l.out.lines()[0]["mid"], true);
    writeln!(l.stdin, r#"{{"t":"result","id":"o1","result":"missed"}}"#).unwrap();
    until("결과를 보내지 않았다", || {
        !results(&l.srv).is_empty()
    });
    assert_eq!(results(&l.srv)[0]["result"], "missed");
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn reconnects_after_server_failure() {
    let l = start(|_, n| match n {
        0 | 1 => (503, b"{}".to_vec()),
        2 => offer(),
        _ => hold(),
    });
    until("다시 잇지 않았다", || l.out.lines().len() == 1);
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn superseded_link_says_closed_and_ends() {
    let l = start(|_, _| (200, br#"{"closed":true}"#.to_vec()));
    assert_eq!(l.run.join().unwrap(), 0);
    assert_eq!(l.out.lines(), [json!({"t": "closed"})]);
    assert_eq!(waits(&l.srv).len(), 1);
}

#[test]
fn stdin_close_ends_while_waiting() {
    let l = start(|_, _| hold());
    until("대기를 열지 않았다", || waits(&l.srv).len() == 1);
    let at = Instant::now();
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
    assert!(at.elapsed() < HELD / 2);
}

#[test]
fn broken_line_is_skipped_and_error_is_reported() {
    let mut l = start(|_, _| hold());
    writeln!(l.stdin, "not json").unwrap();
    writeln!(l.stdin, r#"{{"t":"error","reason":"bad"}}"#).unwrap();
    until("오류를 넘기지 않았다", || {
        !results(&l.srv).is_empty()
    });
    let got = results(&l.srv);
    assert_eq!(got.len(), 1);
    assert_eq!(got[0]["error"], "bad");
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn unanswered_chat_is_passed_on() {
    let mut l = start(|_, _| hold());
    writeln!(l.stdin, r#"{{"t":"unanswered","room":"r1","id":"m1"}}"#).unwrap();
    until("답 없는 글을 넘기지 않았다", || {
        !results(&l.srv).is_empty()
    });
    let got = results(&l.srv);
    assert_eq!(got[0]["unanswered"], json!({"room": "r1", "id": "m1"}));
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn reports_agents_with_allowed_fields_only() {
    let mut l = start(|_, _| hold());
    writeln!(l.stdin, r#"{{"t":"agents","tasks":"x"}}"#).unwrap();
    writeln!(
        l.stdin,
        r#"{{"t":"agents","tasks":[{{"id":"a1","agentType":"Explore","status":"running","label":"secret","cwd":"/Users/x","tokenCount":10}}]}}"#
    )
    .unwrap();
    writeln!(l.stdin, r#"{{"t":"agents","tasks":[]}}"#).unwrap();
    until("목록을 보고하지 않았다", || {
        agents(&l.srv).len() == 2
    });
    let got = agents(&l.srv);
    assert_eq!(got[0]["toolId"], "t1");
    assert_eq!(got[0]["tasks"][0]["id"], "a1");
    assert_eq!(got[0]["tasks"][0]["agentType"], "Explore");
    assert!(!got[0].to_string().contains("secret") && !got[0].to_string().contains("/Users/x"));
    assert_eq!(got[1], json!({"tasks": [], "toolId": "t1"}));
    assert!(results(&l.srv).is_empty());
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

#[test]
fn agents_are_reported_while_a_result_is_retried() {
    let mut l = start_with(503, |_, _| hold());
    writeln!(l.stdin, r#"{{"t":"result","id":"o1","result":"entered"}}"#).unwrap();
    until("결과를 보내지 않았다", || {
        !results(&l.srv).is_empty()
    });
    writeln!(l.stdin, r#"{{"t":"agents","tasks":[]}}"#).unwrap();
    until("목록이 막혔다", || !agents(&l.srv).is_empty());
    drop(l.stdin);
    assert_eq!(l.run.join().unwrap(), 0);
}

fn queue_run(put: impl Fn(&str, &str) -> Result<(), String>) -> (Vec<Value>, Vec<String>) {
    let polls = AtomicUsize::new(0);
    let srv = TestServer::new(move |r: &Req| {
        if r.path() == apipath::TOOLS_PROMPT_RESULT {
            return (200, b"{}".to_vec());
        }
        match polls.fetch_add(1, Ordering::SeqCst) {
            0 => (503, b"{}".to_vec()),
            1 => (
                200,
                br#"{"offer":{"id":"o1","text":"a\nb","session":"s1"}}"#.to_vec(),
            ),
            _ => (200, br#"{"closed":true}"#.to_vec()),
        }
    });
    let home = tempfile::tempdir().unwrap();
    serve_queue(&srv.env(home.path()), "t1", put);
    (results(&srv), waits(&srv))
}

#[test]
fn queue_link_puts_the_text_and_tells_the_result() {
    let seen = Mutex::new(Vec::new());
    let (got, waits) = queue_run(|session, text| {
        seen.lock()
            .unwrap()
            .push((session.to_owned(), text.to_owned()));
        Ok(())
    });
    assert_eq!(
        *seen.lock().unwrap(),
        [("s1".to_owned(), "a\nb".to_owned())]
    );
    assert_eq!(got.len(), 1);
    assert_eq!(
        (&got[0]["id"], &got[0]["offer"], &got[0]["result"]),
        (&json!("t1"), &json!("o1"), &json!("queued"))
    );
    assert!(waits.iter().all(|w| w.contains("&queue=1")), "{waits:?}");
}

#[test]
fn queue_link_gives_a_refused_text_back() {
    let (got, _) = queue_run(|_, _| Err("no rollout found".to_owned()));
    assert_eq!(got[0]["result"], "dropped");
    assert_eq!(got[0]["reason"], "no rollout found");
}

#[cfg(unix)]
#[test]
fn queue_command_runs_in_the_home_and_tells_why_it_failed() {
    use crate::otterctl::promptlink::run_queue;

    let home = tempfile::tempdir().unwrap();
    let home = home.path().canonicalize().unwrap();
    let sh = |body: &str| ["/bin/sh", "-c", body].map(str::to_owned).to_vec();
    assert_eq!(run_queue(&sh("pwd > at"), &home), Ok(()));
    let at = std::fs::read_to_string(home.join("at")).unwrap();
    assert_eq!(at.trim(), home.to_str().unwrap());
    let why = run_queue(&sh("echo first >&2; echo last >&2; exit 3"), &home).unwrap_err();
    assert!(why.contains("last"), "{why}");
    assert!(run_queue(&["/none/codex".to_owned()], &home).is_err());
    assert!(run_queue(&[], &home).is_err());
}
