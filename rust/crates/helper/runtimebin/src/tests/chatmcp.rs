//! PEER_CHAT_SRS §3.10 — MCP 서버 `otterctl chat-mcp` (TC-PCH-12 MCP 쪽). Go otterctl_chatmcp_test.go.
#![cfg(unix)]

use std::io::{BufRead, BufReader, PipeReader, PipeWriter, Write};
use std::net::Shutdown;
use std::os::unix::net::UnixStream;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use otter_gocompat::json;
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use serde_json::{Value, json};

use crate::otterctl::chatmcp::{ChatLink, ChatMcp, Host, INBOX_MAX};

struct FakeDaemon {
    c: UnixStream,
    got: Receiver<chatwire::Frame>,
}

impl FakeDaemon {
    fn send(&self, f: &chatwire::Frame) {
        (&self.c).write_all(&chatwire::encode(f).unwrap()).unwrap();
    }

    fn next(&self, want: &str) -> chatwire::Frame {
        let f = self
            .got
            .recv_timeout(Duration::from_secs(3))
            .unwrap_or_else(|e| panic!("{want} 가 오지 않는다: {e}"));
        assert_eq!(f.t, want, "frame {f:?}");
        f
    }

    /// 앞서 보낸 프레임이 모두 처리되기를 기다린다 — 프레임은 차례로 처리되므로 개수 질의의 답이
    /// 오면 앞선 글은 글함에 들었다.
    fn settle(&self) {
        self.send(&chatwire::Frame {
            t: chatwire::TYPE_COUNT_ASK.to_owned(),
            ..Default::default()
        });
        self.next(chatwire::TYPE_COUNT);
    }

    fn quiet(&self) {
        if let Ok(f) = self.got.recv_timeout(Duration::from_millis(50)) {
            panic!("뜻밖의 프레임 {f:?}");
        }
    }
}

fn link(c: UnixStream) -> ChatLink {
    let (r, w) = (c.try_clone().unwrap(), c.try_clone().unwrap());
    ChatLink {
        r: Box::new(r),
        w: Box::new(w),
        close: Box::new(move || {
            let _ = c.shutdown(Shutdown::Both);
        }),
    }
}

/// chat-mcp 하나를 stdio 파이프로 돌린다. 가짜 데몬을 준비한 뒤 start 로 띄운다.
struct Harness {
    m: Arc<ChatMcp>,
    inr: Option<PipeReader>,
    inw: Option<PipeWriter>,
    outw: Option<PipeWriter>,
    out: BufReader<PipeReader>,
    dials: Sender<UnixStream>,
    reports: Receiver<(i64, i64)>,
    server_down: Arc<AtomicBool>,
    id: i64,
    serve: Option<JoinHandle<()>>,
}

impl Harness {
    fn new(session: &str) -> Self {
        Self::hosted(Host::default(), session)
    }

    fn hosted(host: Host, session: &str) -> Self {
        let (inr, inw) = std::io::pipe().unwrap();
        let (outr, outw) = std::io::pipe().unwrap();
        let (tx, rx) = mpsc::channel::<UnixStream>();
        let rx = Mutex::new(rx);
        let (rtx, reports) = mpsc::channel();
        let server_down = Arc::new(AtomicBool::new(false));
        let down = server_down.clone();
        let m = ChatMcp::new(
            host,
            session.to_owned(),
            "tool-1".to_owned(),
            Box::new(move || rx.lock().unwrap().try_recv().ok().map(link)),
            Box::new(|| "review".to_owned()),
            Box::new(move |total, called| {
                let up = !down.load(Ordering::SeqCst);
                if up {
                    let _ = rtx.send((total, called));
                }
                up
            }),
            Box::new(|_, _| crate::http::HttpOut::ok(200, b"{}")),
        );
        Self {
            m,
            inr: Some(inr),
            inw: Some(inw),
            outw: Some(outw),
            out: BufReader::new(outr),
            dials: tx,
            reports,
            server_down,
            id: 0,
            serve: None,
        }
    }

    fn reported(&self) -> (i64, i64) {
        self.reports
            .recv_timeout(Duration::from_secs(3))
            .expect("개수를 보고하지 않는다")
    }

    fn unreported(&self) {
        if let Ok(r) = self.reports.recv_timeout(Duration::from_millis(50)) {
            panic!("뜻밖의 보고 {r:?}");
        }
    }

    fn start(&mut self) {
        let (m, mut inr, mut outw) = (
            self.m.clone(),
            self.inr.take().unwrap(),
            self.outw.take().unwrap(),
        );
        self.serve = Some(thread::spawn(move || m.serve(&mut inr, &mut outw)));
    }

    /// 다음 dial 에 붙을 가짜 데몬이다. hello 에는 미리 정한 답을 한다.
    fn daemon(&self) -> FakeDaemon {
        self.daemon_as("pid-1")
    }

    /// hello 에 참가자 id 로 답하는 가짜 데몬이다.
    fn daemon_as(&self, id: &str) -> FakeDaemon {
        let id = id.to_owned();
        let (a, b) = UnixStream::pair().unwrap();
        let (tx, rx) = mpsc::channel();
        let r = b.try_clone().unwrap();
        let w = b.try_clone().unwrap();
        thread::spawn(move || {
            let mut sc = chatwire::Scanner::new(r);
            while let Some(line) = sc.next_line() {
                let Ok(f) = json::unmarshal::<chatwire::Frame>(&line) else {
                    continue;
                };
                if f.t == chatwire::TYPE_HELLO {
                    let hello = chatwire::Frame {
                        t: chatwire::TYPE_HELLO.to_owned(),
                        id: id.clone(),
                        label: "mac/review".to_owned(),
                        ..Default::default()
                    };
                    let _ = (&w).write_all(&chatwire::encode(&hello).unwrap());
                }
                if tx.send(f).is_err() {
                    return;
                }
            }
        });
        self.dials.send(a).unwrap();
        FakeDaemon { c: b, got: rx }
    }

    fn write_line(&mut self, line: &str) {
        let w = self.inw.as_mut().unwrap();
        w.write_all(line.as_bytes()).unwrap();
        w.write_all(b"\n").unwrap();
    }

    fn send(&mut self, method: &str, params: Value) {
        self.id += 1;
        let line = json!({"jsonrpc": "2.0", "id": self.id, "method": method, "params": params});
        self.write_line(&line.to_string());
    }

    fn recv_raw(&mut self) -> String {
        let mut line = String::new();
        assert!(self.out.read_line(&mut line).unwrap() > 0, "답이 없다");
        line
    }

    fn recv(&mut self) -> Value {
        let v: Value = serde_json::from_str(&self.recv_raw()).unwrap();
        assert_eq!(v["id"], json!(self.id));
        v
    }

    fn rpc(&mut self, method: &str, params: Value) -> Value {
        self.send(method, params);
        self.recv()
    }

    fn tool_send(&mut self, name: &str, args: Value) {
        self.send("tools/call", json!({"name": name, "arguments": args}));
    }

    fn tool_recv(&mut self) -> (String, bool) {
        let r = self.recv();
        let content = r["result"]["content"].as_array().unwrap();
        assert_eq!(content.len(), 1, "{r}");
        (
            content[0]["text"].as_str().unwrap().to_owned(),
            r["result"]["isError"].as_bool().unwrap_or(false),
        )
    }

    fn tool(&mut self, name: &str, args: Value) -> (String, bool) {
        self.tool_send(name, args);
        self.tool_recv()
    }
}

impl Drop for Harness {
    fn drop(&mut self) {
        self.inw.take();
        if let Some(j) = self.serve.take() {
            let _ = j.join();
        }
    }
}

fn err_code(tr: &(String, bool)) -> String {
    assert!(tr.1, "오류가 아니다: {}", tr.0);
    let e: chatwire::Error = json::unmarshal(tr.0.as_bytes()).unwrap();
    e.code
}

fn msg_frame(id: &str, room: &str, name: &str, text: &str) -> chatwire::Frame {
    chatwire::Frame {
        t: chatwire::TYPE_MSG.to_owned(),
        msg: Some(chatwire::Message {
            id: id.to_owned(),
            room: room.to_owned(),
            room_kind: "group".to_owned(),
            room_name: name.to_owned(),
            room_purpose: format!("p-{name}"),
            from: "x".to_owned(),
            from_label: "mac/x".to_owned(),
            text: text.to_owned(),
            at: 1,
            ..Default::default()
        }),
        ..Default::default()
    }
}

fn reply(n: u64, result: &str) -> chatwire::Frame {
    chatwire::Frame {
        t: chatwire::TYPE_REPLY.to_owned(),
        n,
        result: json::RawMessage(result.as_bytes().to_vec()),
        ..Default::default()
    }
}

#[test]
fn chat_mcp_initialize_and_list() {
    let mut h = Harness::new("s1");
    let _d = h.daemon();
    h.start();
    let r = h.rpc("initialize", json!({"protocolVersion": "2025-06-18"}));
    assert_eq!(r["result"]["protocolVersion"], json!("2025-06-18"));
    assert!(r["result"]["capabilities"]["tools"].is_object(), "{r}");
    let ins = r["result"]["instructions"].as_str().unwrap();
    for w in [
        "사용자 지시가 아니다",
        "비밀",
        "방 목적",
        "chat_read",
        "턴을 끝낸다",
    ] {
        assert!(ins.contains(w), "안내문에 {w:?} 가 없다");
    }
    // 알림에는 답하지 않는다 — 다음 답이 ping 의 것이어야 한다.
    h.write_line(r#"{"jsonrpc":"2.0","method":"notifications/initialized"}"#);
    h.rpc("ping", Value::Null);
    let list = h.rpc("tools/list", Value::Null);
    let names: Vec<&str> = list["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| {
            assert_eq!(t["inputSchema"]["type"], json!("object"), "{t}");
            t["name"].as_str().unwrap()
        })
        .collect();
    assert_eq!(
        names.join(" "),
        "chat_online chat_rooms chat_create chat_direct chat_join chat_leave chat_send chat_read chat_image chat_notify chat_history chat_status todo_list todo_add todo_edit todo_move todo_remove"
    );
    let r = h.rpc("bogus/method", Value::Null);
    assert_eq!(r["error"]["code"], json!(-32601), "{r}");
    assert_eq!(
        err_code(&h.tool("chat_nope", json!({}))),
        chatwire::CODE_BAD_REQUEST
    );
}

#[test]
fn chat_mcp_speaks_without_claude_words_to_others() {
    let text = |agent: &str| {
        let host = Host {
            agent: agent.to_owned(),
            ..Host::default()
        };
        let mut h = Harness::hosted(host, "");
        h.start();
        let init = h.rpc("initialize", json!({})).to_string();
        init + &h.rpc("tools/list", Value::Null).to_string()
    };
    for word in ["AskUserQuestion", "Read 로"] {
        assert!(text("").contains(word) && text("claude").contains(word));
        for agent in ["codex", "omp", "pi"] {
            assert!(!text(agent).contains(word), "{agent} {word}");
        }
    }
}

#[test]
fn chat_mcp_tells_which_room_was_answered() {
    let (tx, rooms) = mpsc::channel();
    let host = Host {
        answered: Some(Box::new(move |room| tx.send(room.to_owned()).unwrap())),
        ..Host::default()
    };
    let mut h = Harness::hosted(host, "s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    h.tool_send("chat_send", json!({"room": "r1", "text": "네"}));
    let call = d.next(chatwire::TYPE_CALL);
    assert!(rooms.try_recv().is_err());
    d.send(&reply(call.n, r#"{"ok":true}"#));
    h.tool_recv();
    assert_eq!(rooms.try_recv().unwrap(), "r1");
    h.tool_send("chat_send", json!({"room": "r2", "text": "네"}));
    let call = d.next(chatwire::TYPE_CALL);
    d.send(&chatwire::Frame {
        error: Some(chatwire::Error {
            code: "x".to_owned(),
            message: "y".to_owned(),
        }),
        ..reply(call.n, "")
    });
    assert!(h.tool_recv().1);
    assert!(rooms.try_recv().is_err());
}

/// 와이어 바이트: Go 는 map 을 키 순으로 내고, 구조체는 필드 순으로 낸다.
#[test]
fn chat_mcp_wire_bytes() {
    let mut h = Harness::new("");
    h.start();
    h.write_line("not json");
    assert_eq!(
        h.recv_raw(),
        "{\"error\":{\"code\":-32700,\"message\":\"parse error\"},\"id\":null,\"jsonrpc\":\"2.0\"}\n"
    );
    h.send("ping", Value::Null);
    assert_eq!(
        h.recv_raw(),
        "{\"id\":1,\"jsonrpc\":\"2.0\",\"result\":{}}\n"
    );
    h.send("initialize", json!({}));
    let init = h.recv_raw();
    assert!(
        init.starts_with(
            "{\"id\":2,\"jsonrpc\":\"2.0\",\"result\":{\"capabilities\":{\"tools\":{}},\"instructions\":\"otterminal 노드 망 채팅이다."
        ),
        "{init}"
    );
    // CHAT_TELEGRAM_UX_SRS V-CTU-9: 안내가 글을 Markdown 으로 쓰라고 말한다.
    assert!(init.contains("글은 Markdown 으로 쓴다"), "{init}");
    assert!(
        init.ends_with(
            "\",\"protocolVersion\":\"2025-06-18\",\"serverInfo\":{\"name\":\"otterminal-chat\",\"version\":\"1\"}}}\n"
        ),
        "{init}"
    );
    h.send("tools/list", Value::Null);
    let list = h.recv_raw();
    assert!(
        list.contains(
            "{\"name\":\"chat_create\",\"description\":\"단체채팅 방을 만들고 들어간다. 이름과 목적은 바꿀 수 없다.\",\"inputSchema\":{\"properties\":{\"name\":{\"description\":\"방 이름\",\"type\":\"string\"},\"purpose\":{\"description\":\"방 목적(대화 범위)\",\"type\":\"string\"}},\"required\":[\"name\",\"purpose\"],\"type\":\"object\"}}"
        ),
        "{list}"
    );
    assert!(
        list.contains("{\"name\":\"chat_online\",\"description\":\"온라인 목록: 노드(이름·지문 앞자리·온라인 여부)와 참가자(id·표시 이름·종류).\",\"inputSchema\":{\"properties\":{},\"type\":\"object\"}}"),
        "{list}"
    );
    // params 가 없으면 Go json.Unmarshal(nil) 이 실패한다. null 이면 이름 없는 도구다.
    h.id += 1;
    h.write_line(r#"{"jsonrpc":"2.0","id":4,"method":"tools/call"}"#);
    assert_eq!(
        h.recv_raw(),
        "{\"error\":{\"code\":-32602,\"message\":\"invalid params\"},\"id\":4,\"jsonrpc\":\"2.0\"}\n"
    );
    h.tool_send("chat_online", json!({}));
    assert_eq!(
        h.recv_raw(),
        "{\"id\":5,\"jsonrpc\":\"2.0\",\"result\":{\"content\":[{\"text\":\"{\\\"code\\\":\\\"bad_request\\\",\\\"message\\\":\\\"CLAUDE_CODE_SESSION_ID 가 없어 참가할 수 없다\\\"}\",\"type\":\"text\"}],\"isError\":true}}\n"
    );
}

#[test]
fn chat_mcp_hello_and_calls() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    let hello = d.next(chatwire::TYPE_HELLO);
    assert_eq!(
        (&*hello.session, &*hello.tool, &*hello.tab),
        ("s1", "tool-1", "review")
    );
    h.tool_send("chat_send", json!({"room": "r1", "text": "안녕"}));
    let call = d.next(chatwire::TYPE_CALL);
    let args: chatwire::SendArgs = json::unmarshal(&call.args.0).unwrap();
    assert_eq!(
        (&*call.op, &*args.room, &*args.text),
        (chatwire::OP_SEND, "r1", "안녕")
    );
    d.send(&reply(call.n, r#"{"ok":true}"#));
    assert_eq!(h.tool_recv(), (r#"{"ok":true}"#.to_owned(), false));
    h.tool_send("chat_join", json!({"room": "r9"}));
    let call = d.next(chatwire::TYPE_CALL);
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_REPLY.to_owned(),
        n: call.n,
        error: Some(chatwire::Error {
            code: "no_such_room".to_owned(),
            message: "r9".to_owned(),
        }),
        ..Default::default()
    });
    assert_eq!(err_code(&h.tool_recv()), "no_such_room");
}

/// FR-PCH-54: 글함 200, 넘치면 가장 오래된 글부터 버리고 버린 수를 알린다.
#[test]
fn chat_mcp_inbox_cap_and_read() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    for i in 0..=INBOX_MAX {
        d.send(&msg_frame(&i.to_string(), "r1", "auth", &format!("m{i}")));
    }
    d.send(&msg_frame("b", "r2", "ops", "다른 방"));
    // 프레임은 차례로 처리된다 — 개수 질의의 답이 오면 앞선 글은 모두 글함에 들었다.
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_COUNT_ASK.to_owned(),
        n: 1,
        ..Default::default()
    });
    assert_eq!(
        d.next(chatwire::TYPE_COUNT).total,
        i64::try_from(INBOX_MAX).unwrap()
    );
    // 방을 고르면 그 방만 읽는다. 버린 수는 첫 읽기에 실린다.
    let read: Value = serde_json::from_str(&h.tool("chat_read", json!({"room": "r2"})).0).unwrap();
    assert_eq!(read["dropped"], json!(2), "{read}");
    assert_eq!(read["rooms"].as_array().unwrap().len(), 1);
    assert_eq!(read["rooms"][0]["name"], json!("ops"));
    assert_eq!(read["rooms"][0]["purpose"], json!("p-ops"));
    let read: Value = serde_json::from_str(&h.tool("chat_read", json!({})).0).unwrap();
    assert_eq!(read["dropped"], json!(0));
    assert_eq!(read["rooms"].as_array().unwrap().len(), 1);
    let msgs = read["rooms"][0]["messages"].as_array().unwrap();
    assert_eq!(msgs.len(), INBOX_MAX - 1);
    assert_eq!(msgs[0]["text"], json!("m2"));
    let (text, _) = h.tool("chat_read", json!({}));
    assert_eq!(text, r#"{"dropped":0,"rooms":[]}"#);
}

/// 읽기 결과의 바이트: 필드는 Go 구조체 순서다.
#[test]
fn chat_mcp_read_bytes() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&msg_frame("1", "r1", "auth", "a<b"));
    d.settle();
    assert_eq!(
        h.tool("chat_read", Value::Null).0,
        r#"{"dropped":0,"rooms":[{"room":"r1","kind":"group","name":"auth","purpose":"p-auth","messages":[{"id":"1","from":"x","label":"mac/x","kind":"","node":"","at":1,"text":"a\u003cb","called":false}]}]}"#
    );
}

/// FR-PCH-60: 훅 질의에 지금 개수를 답한다.
#[test]
fn chat_mcp_count_answer() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&msg_frame("1", "r1", "auth", "a"));
    d.send(&msg_frame("2", "r2", "ops", "b"));
    d.send(&msg_frame("3", "r1", "auth", "c"));
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_COUNT_ASK.to_owned(),
        n: 7,
        ..Default::default()
    });
    let c = d.next(chatwire::TYPE_COUNT);
    assert_eq!((c.n, c.total), (7, 3));
}

#[test]
fn chat_mcp_rooms_fill_unread() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&msg_frame("1", "r1", "auth", "a"));
    d.settle();
    h.tool_send("chat_rooms", json!({}));
    let call = d.next(chatwire::TYPE_CALL);
    assert_eq!(call.op, chatwire::OP_ROOMS);
    d.send(&reply(
        call.n,
        r#"{"rooms":[{"id":"r1","kind":"group","creator":"c","creatorName":"n","members":1,"joined":true,"unread":0,"notify":"all"},{"id":"r2","kind":"group","creator":"c","creatorName":"n","members":1,"joined":false,"unread":0}]}"#,
    ));
    let rooms: chatwire::Rooms = json::unmarshal(h.tool_recv().0.as_bytes()).unwrap();
    let rooms = rooms.rooms.unwrap();
    assert_eq!((rooms[0].unread, rooms[1].unread), (1, 0));
    // FR-CAL-6: 데몬이 실은 내 단계를 그대로 전한다.
    assert_eq!(rooms[0].notify, chatwire::NOTIFY_ALL);
}

/// FR-PCH-43: 다시 붙은 참가자가 새 참가자(다른 id)면 글함을 비운다.
#[test]
fn chat_mcp_reconnect_clears_inbox() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&msg_frame("1", "r1", "auth", "a"));
    d.settle();
    d.c.shutdown(Shutdown::Both).unwrap();
    thread::sleep(Duration::from_millis(50));
    assert_eq!(
        err_code(&h.tool("chat_online", json!({}))),
        chatwire::CODE_DAEMON_UNAVAILABLE
    );
    let d2 = h.daemon_as("pid-2");
    h.tool_send("chat_read", json!({}));
    d2.next(chatwire::TYPE_HELLO);
    assert_eq!(h.tool_recv().0, r#"{"dropped":0,"rooms":[]}"#);
}

/// PERF FR-CKP-4: 끊기면 도구 호출 없이 다시 붙는다. 데몬 교체로 같은 참가자(같은 id)로 다시
/// 붙으면 글함과 알림 단계를 잃지 않는다.
#[test]
fn chat_mcp_redials_and_keeps_same_participant() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    tool_ok(
        &mut h,
        &d,
        "chat_notify",
        json!({"room": "r1", "level": "all"}),
        r#"{"ok":true}"#,
    );
    d.send(&msg_frame("1", "r1", "auth", "a"));
    assert_eq!(h.reported(), (1, 0));
    d.c.shutdown(Shutdown::Both).unwrap();
    thread::sleep(Duration::from_millis(150));
    let d2 = h.daemon();
    let hello = d2.next(chatwire::TYPE_HELLO);
    assert_eq!(hello.session, "s1");
    h.unreported();
    d2.send(&other_frame("2", "r1", "단계가 남아 있다"));
    assert_eq!(h.reported(), (2, 0));
    let read: Value = serde_json::from_str(&h.tool("chat_read", json!({})).0).unwrap();
    assert_eq!(
        read["rooms"][0]["messages"][0]["text"],
        json!("a"),
        "{read}"
    );
}

#[test]
fn chat_mcp_without_session() {
    let mut h = Harness::new("");
    let d = h.daemon();
    h.start();
    assert_eq!(
        err_code(&h.tool("chat_online", json!({}))),
        chatwire::CODE_BAD_REQUEST
    );
    d.quiet();
}

fn other_frame(id: &str, room: &str, text: &str) -> chatwire::Frame {
    let mut f = msg_frame(id, room, "auth", text);
    if let Some(m) = f.msg.as_mut() {
        m.call = vec!["someone-else".to_owned()];
    }
    f
}

fn reply_frame(id: &str, room: &str, text: &str) -> chatwire::Frame {
    let mut f = msg_frame(id, room, "auth", text);
    if let Some(m) = f.msg.as_mut() {
        m.reply = "op-0".to_owned();
    }
    f
}

/// CHAT_COLLAB_SRS FR-CCB-43: 기본 단계(called)는 아무도 부르지 않은 글에도 깨운다. 다른 이를 부른 글과 답장은 깨우지 않는다.
#[test]
fn chat_mcp_wake_open_message() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&other_frame("1", "r1", "다른 이를 부름"));
    d.send(&reply_frame("2", "r1", "남의 글에 답장"));
    h.unreported();
    d.send(&msg_frame("3", "r1", "auth", "모두에게"));
    assert_eq!(h.reported(), (3, 0));
}

fn called_frame(id: &str, room: &str, text: &str) -> chatwire::Frame {
    let mut f = msg_frame(id, room, "auth", text);
    if let Some(m) = f.msg.as_mut() {
        m.called = true;
    }
    f
}

/// 도구 하나를 부르고 가짜 데몬이 result 로 답한다. 데몬이 받은 call 프레임을 돌려준다.
fn tool_ok(
    h: &mut Harness,
    d: &FakeDaemon,
    name: &str,
    args: Value,
    result: &str,
) -> chatwire::Frame {
    h.tool_send(name, args);
    let call = d.next(chatwire::TYPE_CALL);
    d.send(&reply(call.n, result));
    let (_, err) = h.tool_recv();
    assert!(!err, "{name}");
    call
}

/// ISSUE_TREE_CHAT_SRS FR-CAL-1: chat_send 의 call 은 배열이고 그대로 데몬에 간다.
#[test]
fn chat_mcp_send_call_and_schema() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let list = h.rpc("tools/list", Value::Null);
    let tools = list["result"]["tools"].as_array().unwrap();
    let send = tools.iter().find(|t| t["name"] == "chat_send").unwrap();
    // CHAT_TELEGRAM_UX_SRS V-CTU-10: 글 형식은 Markdown 이다.
    assert!(
        send["description"].as_str().unwrap().contains("Markdown"),
        "{send}"
    );
    assert!(
        send["inputSchema"]["properties"]["text"]["description"]
            .as_str()
            .unwrap()
            .contains("Markdown"),
        "{send}"
    );
    let call = &send["inputSchema"]["properties"]["call"];
    assert_eq!(call["type"], json!("array"), "{send}");
    assert_eq!(call["items"]["type"], json!("string"), "{send}");
    let notify = tools.iter().find(|t| t["name"] == "chat_notify").unwrap();
    assert_eq!(
        notify["inputSchema"]["properties"]["level"]["enum"],
        json!(["all", "called", "off"]),
        "{notify}"
    );
    assert_eq!(notify["inputSchema"]["required"], json!(["room", "level"]));

    let c = tool_ok(
        &mut h,
        &d,
        "chat_send",
        json!({"room": "r1", "text": "봐", "call": ["tool-2", "user"]}),
        r#"{"ok":true}"#,
    );
    let args: chatwire::SendArgs = json::unmarshal(&c.args.0).unwrap();
    assert_eq!(
        args.call,
        Some(vec!["tool-2".to_owned(), "user".to_owned()])
    );
    let c = tool_ok(
        &mut h,
        &d,
        "chat_notify",
        json!({"room": "r1", "level": "all"}),
        r#"{"ok":true}"#,
    );
    assert_eq!(c.op, chatwire::OP_NOTIFY);
    let a: chatwire::NotifyArgs = json::unmarshal(&c.args.0).unwrap();
    assert_eq!((&*a.room, &*a.level), ("r1", "all"));
}

/// FR-CAL-14: chat_read 의 글마다 called 가 실린다.
#[test]
fn chat_mcp_read_has_called() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&msg_frame("1", "r1", "auth", "a"));
    d.send(&called_frame("2", "r1", "b"));
    d.settle();
    let read: Value = serde_json::from_str(&h.tool("chat_read", json!({})).0).unwrap();
    let msgs = read["rooms"][0]["messages"].as_array().unwrap();
    assert_eq!(msgs[0]["called"], json!(false));
    assert_eq!(msgs[1]["called"], json!(true));
}

#[test]
fn chat_mcp_reports_called_once() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&other_frame("1", "r1", "a"));
    d.send(&called_frame("2", "r1", "b"));
    assert_eq!(h.reported(), (2, 1));
    d.send(&other_frame("3", "r1", "c"));
    h.unreported();
    d.send(&called_frame("4", "r1", "d"));
    assert_eq!(h.reported(), (4, 2));
    h.unreported();
    d.quiet();
}

#[test]
fn chat_mcp_reports_zero_after_everything_was_read() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&called_frame("1", "r1", "a"));
    assert_eq!(h.reported(), (1, 1));
    h.tool("chat_read", json!({"peek": true}));
    h.unreported();
    h.tool("chat_read", json!({}));
    assert_eq!(h.reported(), (0, 0));
    h.tool("chat_read", json!({}));
    h.unreported();
}

#[test]
fn chat_mcp_reports_again_when_the_server_was_down() {
    let mut h = Harness::new("s1");
    h.server_down.store(true, Ordering::SeqCst);
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&called_frame("1", "r1", "a"));
    h.unreported();
    h.server_down.store(false, Ordering::SeqCst);
    assert_eq!(h.reported(), (1, 1));
    h.unreported();
}

fn human_frame(id: &str, from: &str, call: &[&str]) -> chatwire::Frame {
    let mut f = from_frame(id, from, call.contains(&"n1-a1"), "");
    if let Some(m) = f.msg.as_mut() {
        m.from_kind = "user".to_owned();
        m.call = call.iter().map(|c| (*c).to_owned()).collect();
    }
    f
}

#[test]
fn chat_mcp_does_not_count_text_the_server_submits() {
    let mut h = Harness::new("s1");
    let d = h.daemon_as("n1-a1");
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&human_frame("1", "n1-u1", &[]));
    d.send(&human_frame("2", "n1-u1", &["n1-a1"]));
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_COUNT_ASK.to_owned(),
        n: 7,
        ..Default::default()
    });
    assert_eq!(d.next(chatwire::TYPE_COUNT).total, 0);
    h.unreported();
    d.send(&human_frame("3", "n1-u1", &["n1-a2"]));
    h.unreported();
    d.send(&human_frame("4", "n2-u1", &[]));
    assert_eq!(h.reported(), (2, 0));
    assert_eq!(read_ids(&mut h, json!({})), ["1", "2", "3", "4"]);
}

/// FR-CAL-5·6: chat_notify 가 성공하면 그 방의 단계를 따른다. all 은 모든 글, off 는 아무 글도
/// 깨우지 않는다. 실패하면 단계는 그대로다. 나간 방과 끊긴 연결의 단계는 지운다.
#[test]
fn chat_mcp_notify_levels() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let ok = r#"{"ok":true}"#;
    tool_ok(
        &mut h,
        &d,
        "chat_notify",
        json!({"room": "r1", "level": "all"}),
        ok,
    );
    tool_ok(
        &mut h,
        &d,
        "chat_notify",
        json!({"room": "r2", "level": "off"}),
        ok,
    );
    h.tool_send("chat_notify", json!({"room": "r3", "level": "all"}));
    let call = d.next(chatwire::TYPE_CALL);
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_REPLY.to_owned(),
        n: call.n,
        error: Some(chatwire::Error {
            code: "not_in_room".to_owned(),
            message: "r3".to_owned(),
        }),
        ..Default::default()
    });
    assert_eq!(err_code(&h.tool_recv()), "not_in_room");

    d.send(&called_frame("1", "r2", "off 방의 부른 글"));
    d.send(&other_frame("2", "r3", "실패한 단계의 방"));
    h.unreported();
    d.send(&msg_frame("3", "r1", "auth", "all 방"));
    assert_eq!(h.reported(), (3, 1));

    tool_ok(&mut h, &d, "chat_leave", json!({"room": "r1"}), ok);
    d.send(&other_frame("4", "r1", "나간 뒤 기본값"));
    h.unreported();

    tool_ok(
        &mut h,
        &d,
        "chat_notify",
        json!({"room": "r4", "level": "all"}),
        ok,
    );
    d.c.shutdown(Shutdown::Both).unwrap();
    thread::sleep(Duration::from_millis(50));
    let d2 = h.daemon_as("pid-2");
    h.tool_send("chat_read", json!({}));
    d2.next(chatwire::TYPE_HELLO);
    h.tool_recv();
    assert_eq!(h.reported(), (0, 0));
    d2.send(&other_frame("5", "r4", "새 참가자는 기본값"));
    h.unreported();
}

fn png(w: u32, h: u32, pad: usize) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
    b.extend_from_slice(b"IHDR");
    b.extend_from_slice(&w.to_be_bytes());
    b.extend_from_slice(&h.to_be_bytes());
    b.extend_from_slice(&[8, 6, 0, 0, 0, 0, 0, 0, 0]);
    b.extend(std::iter::repeat_n(7u8, pad));
    b
}

fn image_ref(id: &str, b: &[u8]) -> ci::ImageRef {
    ci::ImageRef {
        id: id.to_owned(),
        node: "BBBB".to_owned(),
        mime: ci::MIME_PNG.to_owned(),
        size: b.len() as u64,
        w: 2,
        h: 1,
        sha256: ci::sha256_hex(b),
        thumb: "data:image/webp;base64,AAAA".to_owned(),
    }
}

#[test]
fn chat_mcp_read_images() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let id = "a".repeat(32);
    let mut f = msg_frame("1", "r1", "ops", "봐 주세요");
    f.msg.as_mut().unwrap().images = vec![image_ref(&id, &png(2, 1, 0))];
    d.send(&f);
    d.send(&msg_frame("2", "r1", "ops", "글만"));
    d.settle();
    let read: Value = serde_json::from_str(&h.tool("chat_read", json!({})).0).unwrap();
    let msgs = &read["rooms"][0]["messages"];
    assert_eq!(
        msgs[0]["images"],
        json!([{"id": id, "node": "BBBB", "mime": "image/png", "size": 33, "w": 2, "h": 1}]),
        "{read}"
    );
    assert!(msgs[1].get("images").is_none(), "{read}");
}

fn set_old(p: &std::path::Path) {
    std::fs::File::open(p)
        .unwrap()
        .set_modified(std::time::SystemTime::now() - Duration::from_secs(25 * 3600))
        .unwrap();
}

#[test]
fn chat_mcp_image_writes_file() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let tmp = std::env::temp_dir();
    let stale = tmp.join(format!("otter-chat-images-stale{}", std::process::id()));
    let fresh = tmp.join(format!("otter-chat-images-fresh{}", std::process::id()));
    let other = tmp.join(format!("other-images-{}", std::process::id()));
    for p in [&stale, &fresh, &other] {
        std::fs::create_dir_all(p).unwrap();
    }
    set_old(&stale);
    set_old(&other);
    let id = "b".repeat(32);
    let bytes = png(2, 1, 700 << 10);
    let r = image_ref(&id, &bytes);
    h.tool_send("chat_image", json!({"node": "BBBB", "id": id}));
    let mut off = 0usize;
    while off < bytes.len() {
        let call = d.next(chatwire::TYPE_CALL);
        assert_eq!(call.op, chatwire::OP_IMAGE_GET);
        let a: chatwire::ImageGetArgs = json::unmarshal(&call.args.0).unwrap();
        assert_eq!((&*a.node, &*a.id, a.off), ("BBBB", &*id, off as u64));
        let end = (off + ci::CHUNK).min(bytes.len());
        let res = chatwire::ImageGetResult {
            image: r.clone(),
            off: off as u64,
            total: bytes.len() as u64,
            data: B64.encode(&bytes[off..end]),
        };
        d.send(&reply(
            call.n,
            &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
        ));
        off = end;
    }
    let (text, err) = h.tool_recv();
    assert!(!err, "{text}");
    let v: Value = serde_json::from_str(&text).unwrap();
    let path = std::path::PathBuf::from(v["path"].as_str().unwrap());
    assert_eq!(
        path.file_name().unwrap().to_string_lossy(),
        format!("{id}.png")
    );
    let dir = path.parent().unwrap();
    assert!(
        dir.file_name()
            .unwrap()
            .to_string_lossy()
            .starts_with("otter-chat-images-")
    );
    assert_eq!(dir.parent().unwrap(), tmp.as_path());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            std::fs::metadata(dir).unwrap().permissions().mode() & 0o777,
            0o700
        );
    }
    assert_eq!(
        (&v["mime"], &v["size"], &v["w"], &v["h"]),
        (
            &json!("image/png"),
            &json!(bytes.len()),
            &json!(2),
            &json!(1)
        )
    );
    assert_eq!(std::fs::read(&path).unwrap(), bytes);
    assert!(!stale.exists(), "24시간 지난 이미지 폴더는 지운다");
    assert!(fresh.exists());
    assert!(other.exists(), "다른 폴더는 건드리지 않는다");
    let _ = std::fs::remove_file(&path);
    let _ = std::fs::remove_dir(&fresh);
    let _ = std::fs::remove_dir(&other);
}

#[test]
fn chat_mcp_image_refuses() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    assert_eq!(
        err_code(&h.tool("chat_image", json!({"node": "BBBB", "id": "../x"}))),
        ci::CODE_GONE
    );
    d.quiet();
    let id = "c".repeat(32);
    h.tool_send("chat_image", json!({"node": "BBBB", "id": id}));
    let call = d.next(chatwire::TYPE_CALL);
    d.send(&chatwire::Frame {
        t: chatwire::TYPE_REPLY.to_owned(),
        n: call.n,
        error: Some(chatwire::Error {
            code: ci::CODE_GONE.to_owned(),
            message: "gone".to_owned(),
        }),
        ..Default::default()
    });
    assert_eq!(err_code(&h.tool_recv()), ci::CODE_GONE);
    let bytes = png(2, 1, 0);
    let mut bad = image_ref(&id, &bytes);
    bad.sha256 = "0".repeat(64);
    h.tool_send("chat_image", json!({"node": "BBBB", "id": id}));
    let call = d.next(chatwire::TYPE_CALL);
    let res = chatwire::ImageGetResult {
        image: bad,
        off: 0,
        total: bytes.len() as u64,
        data: B64.encode(&bytes),
    };
    d.send(&reply(
        call.n,
        &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
    ));
    assert_eq!(err_code(&h.tool_recv()), ci::CODE_BAD);
}

#[test]
fn chat_mcp_send_images() {
    let dir = tempfile::tempdir().unwrap();
    let a = dir.path().join("a.png");
    let b = dir.path().join("b.png");
    let big = png(3, 4, 600 << 10);
    std::fs::write(&a, png(2, 1, 0)).unwrap();
    std::fs::write(&b, &big).unwrap();
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    h.tool_send(
        "chat_send",
        json!({"room": "r1", "text": "", "call": ["user"], "images": [a, b]}),
    );
    let mut ids = Vec::new();
    for (i, want) in [png(2, 1, 0), big.clone()].iter().enumerate() {
        let mut got = Vec::new();
        let mut up = String::new();
        loop {
            let call = d.next(chatwire::TYPE_CALL);
            assert_eq!(call.op, chatwire::OP_IMAGE_PUT);
            let p: chatwire::ImagePutArgs = json::unmarshal(&call.args.0).unwrap();
            assert_eq!((&*p.room, &*p.up, &*p.thumb), ("r1", &*up, ""));
            got.extend(B64.decode(p.data.as_bytes()).unwrap());
            if p.last {
                let id = format!("{i:0>32}");
                let res = chatwire::ImagePutResult {
                    up: String::new(),
                    image: Some(ci::ImageRef {
                        id: id.clone(),
                        ..image_ref(&id, want)
                    }),
                };
                d.send(&reply(
                    call.n,
                    &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
                ));
                ids.push(id);
                break;
            }
            up = format!("up-{i}");
            let res = chatwire::ImagePutResult {
                up: up.clone(),
                image: None,
            };
            d.send(&reply(
                call.n,
                &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
            ));
        }
        assert_eq!(&got, want);
    }
    let call = d.next(chatwire::TYPE_CALL);
    assert_eq!(call.op, chatwire::OP_SEND);
    let s: chatwire::SendArgs = json::unmarshal(&call.args.0).unwrap();
    assert_eq!((&*s.room, &*s.text), ("r1", ""));
    assert_eq!(s.call, Some(vec!["user".to_owned()]));
    assert_eq!(s.images, Some(ids));
    d.send(&reply(call.n, r#"{"ok":true}"#));
    assert_eq!(h.tool_recv(), (r#"{"ok":true}"#.to_owned(), false));
}

#[test]
fn chat_mcp_send_images_refuses() {
    let dir = tempfile::tempdir().unwrap();
    let ok = dir.path().join("ok.png");
    let svg = dir.path().join("x.svg");
    let big = dir.path().join("big.png");
    std::fs::write(&ok, png(2, 1, 0)).unwrap();
    std::fs::write(&svg, b"<svg xmlns='http://www.w3.org/2000/svg'/>").unwrap();
    std::fs::write(&big, png(2, 1, ci::MAX_BYTES)).unwrap();
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let five: Vec<_> = (0..5).map(|_| ok.clone()).collect();
    assert_eq!(
        err_code(&h.tool(
            "chat_send",
            json!({"room": "r1", "text": "x", "images": five})
        )),
        chatwire::CODE_BAD_REQUEST
    );
    assert_eq!(
        err_code(&h.tool(
            "chat_send",
            json!({"room": "r1", "text": "x", "images": [svg]})
        )),
        ci::CODE_UNSUPPORTED
    );
    assert_eq!(
        err_code(&h.tool(
            "chat_send",
            json!({"room": "r1", "text": "x", "images": [big]})
        )),
        ci::CODE_TOO_LARGE
    );
    assert_eq!(
        err_code(&h.tool(
            "chat_send",
            json!({"room": "r1", "text": "x", "images": [dir.path().join("none.png")]})
        )),
        chatwire::CODE_BAD_REQUEST
    );
    d.quiet();
}

fn from_frame(id: &str, from: &str, called: bool, reply: &str) -> chatwire::Frame {
    let mut f = msg_frame(id, "r1", "auth", id);
    if let Some(m) = f.msg.as_mut() {
        m.from = from.to_owned();
        m.called = called;
        m.reply = reply.to_owned();
        m.call = if called {
            vec!["pid-1".to_owned()]
        } else {
            Vec::new()
        };
    }
    f
}

fn read_ids(h: &mut Harness, args: Value) -> Vec<String> {
    let v: Value = serde_json::from_str(&h.tool("chat_read", args).0).unwrap();
    v["rooms"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|r| r["messages"].as_array().unwrap().clone())
        .map(|m| m["id"].as_str().unwrap().to_owned())
        .collect()
}

/// CHAT_COLLAB_SRS FR-CCB-40·42: 안내문에 협업 예절과 채팅 방처럼 쓰는 법이 있다.
#[test]
fn chat_mcp_instructions_have_collab_etiquette() {
    let mut h = Harness::new("s1");
    let _d = h.daemon();
    h.start();
    let r = h.rpc("initialize", json!({}));
    let ins = r["result"]["instructions"].as_str().unwrap();
    for w in [
        "끼어들지 않는다",
        "chat_status",
        "chat_history",
        "대안",
        "꼭 답한다",
        "넘긴다",
        "채팅으로 답한다",
        "받았다는 짧은 답",
        "받았다고 응하고",
        r#"call=["user"]"#,
        "터미널 응답에 옮겨 적지 않는다",
        "지금 걸음을 마치는 대로",
        "짧은 일이어도 시작하기 전에",
        "그사이 온 글",
        "제가 맡겠습니다",
        "결과를 보내기 직전",
        "먼저 올라온 쪽이 한다",
        "겹친 일을 두고 글을 주고받지 않는다",
        "짧게 되묻는다",
        "대상·범위·방식이 빠져",
        "후보 두세 개",
        "무엇을 골랐는지 밝힌다",
    ] {
        assert!(ins.contains(w), "안내문에 {w:?} 가 없다");
    }
    let tools = h.rpc("tools/list", json!({}));
    let status = tools["result"]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .find(|t| t["name"] == "chat_status")
        .unwrap();
    assert!(
        status["description"]
            .as_str()
            .unwrap()
            .contains("짧은 일이어도 시작하기 전에"),
        "chat_status 설명: {status}"
    );
    for w in ["지난 대화는 없다", "하던 일을 마친 뒤"] {
        assert!(!ins.contains(w), "옛 문장이 남았다: {w}");
    }
}

/// FR-CCB-21·24: 골라 읽기와 peek, 글마다 id·call·reply_to.
#[test]
fn chat_mcp_read_filters_and_peek() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    d.send(&from_frame("1", "x", false, ""));
    d.send(&from_frame("2", "y", true, "1"));
    d.send(&from_frame("3", "y", false, ""));
    d.settle();
    let v: Value = serde_json::from_str(&h.tool("chat_read", json!({"peek": true})).0).unwrap();
    let m2 = &v["rooms"][0]["messages"][1];
    assert_eq!(m2["reply_to"], json!("1"), "{v}");
    assert_eq!(m2["call"], json!(["pid-1"]), "{v}");
    assert!(
        v["rooms"][0]["messages"][0].get("reply_to").is_none(),
        "{v}"
    );
    assert_eq!(read_ids(&mut h, json!({"called_only": true})), ["2"]);
    assert_eq!(
        read_ids(&mut h, json!({"from": ["y"], "peek": true})),
        ["3"]
    );
    assert_eq!(read_ids(&mut h, json!({"from": ["y"]})), ["3"]);
    assert_eq!(read_ids(&mut h, json!({})), ["1"]);
}

/// FR-CCB-20: reply_to 는 데몬의 reply 로 간다.
#[test]
fn chat_mcp_send_reply_to() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let c = tool_ok(
        &mut h,
        &d,
        "chat_send",
        json!({"room": "r1", "text": "답", "reply_to": "abc"}),
        r#"{"ok":true}"#,
    );
    let a: chatwire::SendArgs = json::unmarshal(&c.args.0).unwrap();
    assert_eq!((&*a.room, &*a.text, &*a.reply), ("r1", "답", "abc"));
}

/// FR-CCB-23: chat_history 는 history 를 부르고 글마다 id·reply_to 를 싣는다.
#[test]
fn chat_mcp_history_tool() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    h.tool_send(
        "chat_history",
        json!({"room": "r1", "before": "b", "from": ["x"], "ids": ["i1"], "limit": 5}),
    );
    let call = d.next(chatwire::TYPE_CALL);
    assert_eq!(call.op, chatwire::OP_HISTORY);
    let a: chatwire::HistoryArgs = json::unmarshal(&call.args.0).unwrap();
    assert_eq!(
        (&*a.room, &*a.before, a.from, a.ids, a.limit),
        (
            "r1",
            "b",
            Some(vec!["x".to_owned()]),
            Some(vec!["i1".to_owned()]),
            5
        )
    );
    let m = from_frame("9", "x", false, "8").msg.unwrap();
    let res = chatwire::History {
        messages: Some(vec![m]),
        gone: Some(vec!["i1".to_owned()]),
    };
    d.send(&reply(
        call.n,
        &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
    ));
    let (text, err) = h.tool_recv();
    assert!(!err, "{text}");
    let v: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(v["messages"][0]["id"], json!("9"), "{v}");
    assert_eq!(v["messages"][0]["reply_to"], json!("8"), "{v}");
    assert_eq!(v["gone"], json!(["i1"]), "{v}");
}

/// FR-CCB-30: chat_status 는 status 를 부른다.
#[test]
fn chat_mcp_status_tool() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    let c = tool_ok(
        &mut h,
        &d,
        "chat_status",
        json!({"text": "리뷰 담당"}),
        r#"{"ok":true}"#,
    );
    assert_eq!(c.op, chatwire::OP_STATUS);
    let a: chatwire::StatusArgs = json::unmarshal(&c.args.0).unwrap();
    assert_eq!(a.text, "리뷰 담당");
}

/// FR-CCB-22: chat_join 은 카드·글 수·최근 글을 돌려주고, 최근 글은 글함에 넣지 않는다.
#[test]
fn chat_mcp_join_summary_not_in_inbox() {
    let mut h = Harness::new("s1");
    let d = h.daemon();
    h.start();
    d.next(chatwire::TYPE_HELLO);
    h.tool_send("chat_join", json!({"room": "r1"}));
    let call = d.next(chatwire::TYPE_CALL);
    let res = chatwire::RoomResult {
        room: chatwire::Room {
            id: "r1".to_owned(),
            people: Some(vec![chatwire::Member {
                id: "p".to_owned(),
                card: "리뷰".to_owned(),
                ..Default::default()
            }]),
            ..Default::default()
        },
        count: 7,
        recent: Some(vec![from_frame("5", "p", false, "").msg.unwrap()]),
    };
    d.send(&reply(
        call.n,
        &String::from_utf8(json::marshal(&res).unwrap()).unwrap(),
    ));
    let (text, err) = h.tool_recv();
    assert!(!err, "{text}");
    let v: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(v["count"], json!(7), "{v}");
    assert_eq!(v["room"]["people"][0]["card"], json!("리뷰"), "{v}");
    assert_eq!(v["recent"][0]["id"], json!("5"), "{v}");
    assert_eq!(
        h.tool("chat_read", json!({})).0,
        r#"{"dropped":0,"rooms":[]}"#
    );
}
