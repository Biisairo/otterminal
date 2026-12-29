//! 채팅 토픽 시험의 공용 틀 (ISSUE_TREE_CHAT_SRS 묶음 T). Telegram 은 가짜 서버, 채팅 상태는 가짜 Host 다.

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex as StdMutex;
use std::sync::atomic::{AtomicI64, Ordering};

use time::OffsetDateTime;

use std::sync::Arc;

use serde_json::Value;

use crate::bridge::{
    Bridge, ChatOnline, ChatPerson, ChatPost, ChatRoom, ChatView, HomeAgent, HomeError, Host, Item,
    Location,
};
use crate::config::Store;
use crate::testsrv::{self, Handler, Server};
use crate::texts::Lang;
use crate::topics::{TopicMap, topics_path};

pub(crate) const ME: i64 = 42;
const TEST_TOKEN: &str = "123456:SECRET-token-value";
pub(crate) const THREAD_BASE: i64 = 500;
/// 사람 참가자(나)의 id 와 표시 이름.
pub(crate) const ME_ID: &str = "fpA-u1";
pub(crate) const ME_NAME: &str = "나";

#[derive(Clone, Debug)]
pub(crate) struct Call {
    pub(crate) method: String,
    pub(crate) body: Value,
}

#[derive(Default)]
pub(crate) struct FakeTg {
    calls: Vec<Call>,
    fails: HashMap<String, VecDeque<(u16, String)>>,
    threads: i64,
    pub(crate) files: HashMap<String, Vec<u8>>,
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn header_param(h: &str, key: &str) -> Option<String> {
    let k = format!("{key}=\"");
    let i = h.find(&k)? + k.len();
    let j = h[i..].find('"')?;
    Some(h[i..i + j].to_owned())
}

pub(crate) fn parse_form(raw: &[u8]) -> Value {
    let Some(eol) = find(raw, b"\r\n") else {
        return Value::Null;
    };
    let sep = [b"\r\n", &raw[..eol]].concat();
    let mut out = serde_json::Map::new();
    let mut rest = &raw[eol..];
    while let Some(start) = rest.strip_prefix(b"\r\n".as_slice()) {
        let Some(hend) = find(start, b"\r\n\r\n") else {
            break;
        };
        let head = String::from_utf8_lossy(&start[..hend]).to_string();
        let body = &start[hend + 4..];
        let Some(end) = find(body, &sep) else {
            break;
        };
        let data = &body[..end];
        let name = header_param(&head, "name").unwrap_or_default();
        let v = match header_param(&head, "filename") {
            Some(filename) => {
                let mime = head
                    .lines()
                    .find_map(|l| l.strip_prefix("Content-Type: "))
                    .unwrap_or_default();
                serde_json::json!({"filename": filename, "mime": mime, "len": data.len(),
                    "head": data.iter().take(8).copied().collect::<Vec<u8>>()})
            }
            None => Value::String(String::from_utf8_lossy(data).to_string()),
        };
        out.insert(name, v);
        rest = &body[end + sep.len()..];
    }
    Value::Object(out)
}

pub(crate) type Tg = Arc<StdMutex<FakeTg>>;

fn handler(tg: Tg) -> Handler {
    Arc::new(move |method, raw| {
        let tg = Arc::clone(&tg);
        Box::pin(async move {
            let body: Value = serde_json::from_slice(&raw).unwrap_or_else(|_| parse_form(&raw));
            let mut f = tg.lock().unwrap();
            if let Some(path) = method.strip_prefix("file:") {
                let id = path.strip_prefix("f/").unwrap_or_default();
                return match f.files.get(id) {
                    Some(b) => (200, testsrv::hex_body(b)),
                    None => (404, "not found".to_owned()),
                };
            }
            f.calls.push(Call {
                method: method.clone(),
                body,
            });
            let id = f.calls.len();
            if let Some(fail) = f.fails.get_mut(&method).and_then(VecDeque::pop_front) {
                return fail;
            }
            match method.as_str() {
                "createForumTopic" => {
                    f.threads += 1;
                    let n = THREAD_BASE + f.threads;
                    (
                        200,
                        format!(r#"{{"ok":true,"result":{{"message_thread_id":{n},"name":"x"}}}}"#),
                    )
                }
                "sendMessage" | "sendPhoto" | "sendDocument" => (
                    200,
                    format!(r#"{{"ok":true,"result":{{"message_id":{id}}}}}"#),
                ),
                "sendMediaGroup" => (
                    200,
                    format!(r#"{{"ok":true,"result":[{{"message_id":{id}}}]}}"#),
                ),
                "getFile" => {
                    let fid = f.calls[id - 1].body["file_id"]
                        .as_str()
                        .unwrap_or_default()
                        .to_owned();
                    match f.files.get(&fid) {
                        Some(b) => (
                            200,
                            format!(
                                r#"{{"ok":true,"result":{{"file_id":"{fid}","file_size":{},"file_path":"f/{fid}"}}}}"#,
                                b.len()
                            ),
                        ),
                        None => (400, r#"{"ok":false,"error_code":400,"description":"Bad Request: invalid file_id"}"#.to_owned()),
                    }
                }
                _ => (200, r#"{"ok":true,"result":true}"#.to_owned()),
            }
        })
    })
}

pub(crate) type Stored = (String, Vec<u8>);

#[derive(Default)]
pub(crate) struct FakeHost {
    view: StdMutex<Option<ChatView>>,
    /// (방, 들어가기인가).
    pub(crate) joins: StdMutex<Vec<(String, bool)>>,
    /// (방, 본문, 부른 상대).
    pub(crate) sends: StdMutex<Vec<(String, String, Vec<String>)>>,
    pub(crate) fail: StdMutex<bool>,
    pub(crate) online: StdMutex<Option<Vec<ChatOnline>>>,
    /// (이름, 목적).
    pub(crate) creates: StdMutex<Vec<(String, String)>>,
    pub(crate) directs: StdMutex<Vec<String>>,
    pub(crate) images: StdMutex<HashMap<(String, String), Stored>>,
    pub(crate) sent_images: StdMutex<Vec<Vec<Vec<u8>>>>,
    pub(crate) sent_replies: StdMutex<Vec<String>>,
    pub(crate) originals: StdMutex<HashMap<String, ChatPost>>,
    pub(crate) lang: StdMutex<Lang>,
    pub(crate) create_error: StdMutex<Option<String>>,
    pub(crate) direct_error: StdMutex<Option<String>>,
    pub(crate) attends: StdMutex<Vec<String>>,
    pub(crate) alarm_changes: StdMutex<usize>,
    pub(crate) homes: StdMutex<Vec<HomeAgent>>,
    pub(crate) home_choices: StdMutex<Vec<String>>,
    pub(crate) home_opened: StdMutex<Vec<String>>,
    pub(crate) home_closed: StdMutex<Vec<String>>,
    pub(crate) home_error: StdMutex<Option<HomeError>>,
}

impl Host for FakeHost {
    fn lang(&self) -> Lang {
        *self.lang.lock().unwrap()
    }
    fn last_browser_input(&self, _: &str) -> Option<OffsetDateTime> {
        None
    }
    fn location(&self, tool: &str) -> Location {
        Location {
            tab: tool.into(),
            ..Location::default()
        }
    }
    fn attend(&self, tool: &str, typed: bool) {
        let s = if typed { "typed" } else { "seen" };
        self.attends.lock().unwrap().push(format!("{tool}|{s}"));
    }
    fn homes(&self) -> Vec<HomeAgent> {
        self.homes.lock().unwrap().clone()
    }
    fn home_choices(&self) -> Vec<String> {
        self.home_choices.lock().unwrap().clone()
    }
    fn home_open(&self, agent: &str) -> Result<String, HomeError> {
        if let Some(e) = *self.home_error.lock().unwrap() {
            return Err(e);
        }
        self.home_opened.lock().unwrap().push(agent.into());
        Ok("tool-H".into())
    }
    fn home_close(&self, tool: &str) -> Result<(), HomeError> {
        if let Some(e) = *self.home_error.lock().unwrap() {
            return Err(e);
        }
        self.home_closed.lock().unwrap().push(tool.into());
        self.homes.lock().unwrap().retain(|a| a.tool != tool);
        Ok(())
    }
    fn alarms_changed(&self) {
        *self.alarm_changes.lock().unwrap() += 1;
    }
    fn chat_view(&self) -> Option<ChatView> {
        self.view.lock().unwrap().clone()
    }
    fn chat_join(&self, room: &str, join: bool) -> Result<(), String> {
        if *self.fail.lock().unwrap() {
            return Err("no_such_room".into());
        }
        self.joins.lock().unwrap().push((room.into(), join));
        Ok(())
    }
    fn chat_send(
        &self,
        room: &str,
        text: &str,
        call: &[String],
        reply: &str,
        images: &[Vec<u8>],
    ) -> Result<String, String> {
        if *self.fail.lock().unwrap() {
            return Err("rate_limited".into());
        }
        self.sends
            .lock()
            .unwrap()
            .push((room.into(), text.into(), call.to_vec()));
        self.sent_images.lock().unwrap().push(images.to_vec());
        let mut replies = self.sent_replies.lock().unwrap();
        replies.push(reply.to_owned());
        Ok(format!("sent{}", replies.len()))
    }
    fn chat_original(&self, _: &str, id: &str) -> Option<ChatPost> {
        self.originals.lock().unwrap().get(id).cloned()
    }
    fn chat_image(&self, node: &str, id: &str) -> Option<(String, Vec<u8>)> {
        self.images
            .lock()
            .unwrap()
            .get(&(node.to_owned(), id.to_owned()))
            .cloned()
    }
    fn chat_online(&self) -> Option<Vec<ChatOnline>> {
        self.online.lock().unwrap().clone()
    }
    fn chat_notify(&self, room: &str, level: &str) -> Result<(), String> {
        if *self.fail.lock().unwrap() {
            return Err("not_in_room".into());
        }
        if let Some(v) = self.view.lock().unwrap().as_mut() {
            for r in v.rooms.iter_mut().filter(|r| r.id == room) {
                r.notify = level.into();
            }
        }
        Ok(())
    }
    fn chat_create(&self, name: &str, purpose: &str) -> Result<(), String> {
        if let Some(code) = self.create_error.lock().unwrap().clone() {
            return Err(code);
        }
        if *self.fail.lock().unwrap() {
            return Err("no_such_room".into());
        }
        self.creates
            .lock()
            .unwrap()
            .push((name.into(), purpose.into()));
        Ok(())
    }
    fn chat_direct(&self, participant: &str) -> Result<String, String> {
        if let Some(code) = self.direct_error.lock().unwrap().clone() {
            return Err(code);
        }
        if *self.fail.lock().unwrap() {
            return Err("no_such_participant".into());
        }
        self.directs.lock().unwrap().push(participant.into());
        Ok(format!("d-{participant}"))
    }
}

pub(crate) struct Rig {
    pub(crate) b: Arc<Bridge>,
    pub(crate) tg: Tg,
    pub(crate) host: Arc<FakeHost>,
    pub(crate) st: Arc<Store>,
    pub(crate) dir: tempfile::TempDir,
    pub(crate) srv: Server,
    clock: Arc<AtomicI64>,
}

pub(crate) async fn rig_with(topics: bool) -> Rig {
    let tg: Tg = Arc::default();
    let srv = testsrv::serve(handler(Arc::clone(&tg))).await;
    let dir = tempfile::tempdir().unwrap();
    let st = Arc::new(Store::open(dir.path().join("telegram.json")));
    st.set_token(TEST_TOKEN, "office_bot").unwrap();
    st.set_user(ME).unwrap();
    st.set_enabled(true).unwrap();
    if topics {
        st.set_chat_topics(true).unwrap();
    }
    let host = Arc::new(FakeHost::default());
    let clock = Arc::new(AtomicI64::new(10_000));
    let at = Arc::clone(&clock);
    let b = Bridge::new(
        Arc::clone(&st),
        host.clone(),
        &srv.url,
        Arc::new(move || OffsetDateTime::from_unix_timestamp(at.load(Ordering::Relaxed)).unwrap()),
    );
    Rig {
        b,
        tg,
        host,
        st,
        dir,
        srv,
        clock,
    }
}

pub(crate) async fn rig() -> Rig {
    rig_with(true).await
}

pub(crate) fn room(id: &str, name: &str, joined: bool) -> ChatRoom {
    ChatRoom {
        id: id.into(),
        name: name.into(),
        purpose: "설계 논의".into(),
        members: 3,
        joined,
        ..ChatRoom::default()
    }
}

impl Rig {
    pub(crate) fn set_rooms(&self, rooms: Option<Vec<ChatRoom>>) {
        *self.host.view.lock().unwrap() = rooms.map(|rooms| ChatView {
            me: ChatPerson {
                id: ME_ID.into(),
                name: ME_NAME.into(),
                human: false,
            },
            rooms,
        });
    }
    pub(crate) fn advance(&self, secs: i64) {
        self.clock.fetch_add(secs, Ordering::Relaxed);
    }
    pub(crate) async fn sync(&self) {
        self.b.process(Item::ChatSync).await;
    }
    pub(crate) fn calls(&self) -> Vec<Call> {
        self.tg.lock().unwrap().calls.clone()
    }
    pub(crate) fn methods(&self) -> Vec<String> {
        self.calls().into_iter().map(|c| c.method).collect()
    }
    pub(crate) fn reset(&self) {
        self.tg.lock().unwrap().calls.clear();
    }
    pub(crate) fn fail(&self, method: &str, code: u16, body: &str) {
        self.tg
            .lock()
            .unwrap()
            .fails
            .entry(method.into())
            .or_default()
            .push_back((code, body.into()));
    }
    pub(crate) fn map(&self) -> TopicMap {
        TopicMap::open(&topics_path(&self.dir.path().join("telegram.json")))
    }
    pub(crate) fn queued(&self) -> usize {
        let mut g = self.b.chat_rx.lock().unwrap();
        let rx = g.as_mut().unwrap();
        let mut n = 0;
        while rx.try_recv().is_ok() {
            n += 1;
        }
        n
    }
}
