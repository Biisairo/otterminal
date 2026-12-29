//! Telegram 알림 브리지. 사건은 알림과 채팅의 두 큐로 받고(NFR-TGB-2), 큐마다 작업자 하나와 polling 하나가 처리한다.
//! 상태 잠금(state)은 tabs·buttons 만 지킨다 — Telegram HTTP 는 잠금 밖에서 부른다
//! (REFACTOR3_DEFECTS_SRS FR-RD3-40).

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, Weak};
use std::time::Duration;

use otter_gocompat::time::format_std_duration;
use otter_shared_agentadapter as agentadapter;
use otter_shared_fanout::CancellationToken;
use otter_shared_otterlog::{infof, warnf};
use serde::Deserialize;
use serde_json::{Map, Value, json};
use time::OffsetDateTime;
use tokio::sync::{Notify, mpsc};

use crate::client::{CallbackQuery, Client, Error, Message, Update, with_deadline};
use crate::config::{Config, Store};
use crate::pair::{NowFn, Pairing};
use crate::posts::{PostMap, posts_path};
use crate::render::{
    AlarmKind, Body, Kind, READ_PREFIX, fit_alarm, plain_text, read_keyboard, talk_key,
};
use crate::texts::{Lang, Texts};
use crate::topics::{TopicMap, topics_path};
use crate::transcript::last_reply;

use gate::{Gate, Lane};
use held::Held;

#[cfg(test)]
mod chatrig;
mod gate;
mod held;
mod home;
mod image;
mod inbox;
mod kinds;
mod link;
mod menu;
mod mirror;
mod pending;
mod post;
mod talk;

pub use home::{HomeAgent, HomeError};
pub use link::{Link, TestError};
pub use menu::ChatOnline;
pub use mirror::{ChatPerson, ChatRoom, ChatView, display_name};
pub use post::{ChatImage, ChatPost};

/// hook 보고 하나 (FR-TGB-80·81). 서버가 활동 보고에서 옮겨 넣는다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Event {
    pub tool_id: String,
    pub agent: String,
    pub hook: String,
    pub tool: String,
    pub detail: String,
    /// 도구 입력의 JSON 원문. 없으면 비었다.
    pub input: Vec<u8>,
    pub input_over: bool,
    /// 대화 기록 파일의 경로. 내용은 실리지 않는다.
    pub transcript: String,
}

/// 알림의 위치 (FR-TGB-56). window 가 비면 알림에서 뺀다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Location {
    pub device: String,
    pub window: String,
    pub tab: String,
}

/// 브리지가 otterminal 에 닿는 자리. 서버가 채운다.
pub trait Host: Send + Sync {
    /// PC 브라우저에서 그 탭에 마지막으로 입력한 시각 (FR-TGB-57). 없으면 None.
    fn last_browser_input(&self, tool_id: &str) -> Option<OffsetDateTime>;
    fn location(&self, tool_id: &str) -> Location;
    /// PC 알람을 끈다. typed 가 거짓이면 포커스를 준 것과 같다 (FR-TGB-58a).
    fn attend(&self, tool_id: &str, typed: bool);
    /// 짝맞춤으로 허용 계정이 바뀌었다.
    fn paired(&self) {}
    fn lang(&self) -> Lang {
        Lang::Ko
    }
    fn link_changed(&self) {}
    fn alarms_changed(&self) {}
    /// 사람 참가자가 보는 채팅 (ISSUE_TREE_CHAT_SRS FR-TGT-3). 읽지 못하면 None 이다. 막힐 수 있어 작업자는
    /// 블로킹 스레드에서 부른다. 아래 채팅 연산도 같다.
    fn chat_view(&self) -> Option<ChatView> {
        None
    }
    /// 사람 참가자가 방에 들어가거나(join) 나간다 (FR-TGT-6).
    fn chat_join(&self, _room: &str, _join: bool) -> Result<(), String> {
        Err(CHAT_UNSUPPORTED.to_owned())
    }
    /// 사람 참가자로 방에 글을 보내고 그 글의 id 를 돌려준다 (FR-TGT-9).
    fn chat_send(
        &self,
        _room: &str,
        _text: &str,
        _call: &[String],
        _reply: &str,
        _images: &[Vec<u8>],
    ) -> Result<String, String> {
        Err(CHAT_UNSUPPORTED.to_owned())
    }
    fn chat_original(&self, _room: &str, _id: &str) -> Option<ChatPost> {
        None
    }
    fn chat_image(&self, _node: &str, _id: &str) -> Option<(String, Vec<u8>)> {
        None
    }
    fn chat_notify(&self, _room: &str, _level: &str) -> Result<(), String> {
        Err(CHAT_UNSUPPORTED.to_owned())
    }
    /// 지금 접속한 참가자 (CHAT_TELEGRAM_UX_SRS FR-CTU-25). 읽지 못하면 None 이다.
    fn chat_online(&self) -> Option<Vec<ChatOnline>> {
        None
    }
    /// 사람 참가자로 방을 만든다 (FR-CTU-23).
    fn chat_create(&self, _name: &str, _purpose: &str) -> Result<(), String> {
        Err(CHAT_UNSUPPORTED.to_owned())
    }
    /// 그 참가자와의 개인채팅을 열고 방 id 를 돌려준다 (FR-CTU-26). 이미 있으면 그 방이다 (FR-TCN-3).
    fn chat_direct(&self, _participant: &str) -> Result<String, String> {
        Err(CHAT_UNSUPPORTED.to_owned())
    }
    fn homes(&self) -> Vec<HomeAgent> {
        Vec::new()
    }
    fn home_choices(&self) -> Vec<String> {
        Vec::new()
    }
    fn home_open(&self, _agent: &str) -> Result<String, HomeError> {
        Err(HomeError::Failed)
    }
    fn home_close(&self, _tool: &str) -> Result<(), HomeError> {
        Err(HomeError::Failed)
    }
}

pub(crate) const QUEUE_SIZE: usize = 256;
/// 탭 하나가 기억하는 `[읽음]` 메시지 수 (FR-RD3-42 · D-RD3-4).
pub(crate) const MAX_BUTTONS_PER_TAB: usize = 32;
const CALL_TIMEOUT: Duration = Duration::from_secs(15);
/// 꺼져 있을 때 설정을 다시 보는 간격.
const DISABLED_RECHECK: Duration = Duration::from_secs(3);
pub(crate) const BACKOFF_FIRST: Duration = Duration::from_secs(1);
const BACKOFF_MAX: Duration = Duration::from_secs(60);
/// 알림 재전송 전에 429 의 retry_after 를 지켜 기다리는 상한 (FR-ATF-76).
pub(crate) const ALARM_RETRY_AFTER_MAX: Duration = Duration::from_secs(30);
/// 버튼 걷기 요청을 한꺼번에 몇 개까지 띄우는가 (FR-QG-20 · D-QG-6).
pub(crate) const CLEAR_BUTTONS_PARALLEL: usize = 4;
/// Bot API 가 HTML 을 읽지 못했을 때 400 설명에 싣는 글.
const PARSE_ERROR_TEXT: &str = "can't parse entities";
const REASON_WAITING: &str = "waiting";
const REASON_DONE: &str = "done";
const REASON_FAILED: &str = "turn_failed";
const HTTP_TOO_MANY: i64 = 429;
/// 채팅을 모르는 Host 의 답.
const CHAT_UNSUPPORTED: &str = "chat unsupported";
const HTTP_BAD_REQUEST: i64 = 400;
const PAIR_COMMAND: &str = "/pair";
const START_COMMAND: &str = "/start";
const PRIVATE_CHAT: &str = "private";

/// 알림 재전송 전의 기다림. 시험은 자지 않는 것으로 바꾼다.
pub(crate) type SleepFn =
    Arc<dyn Fn(Duration) -> Pin<Box<dyn Future<Output = ()> + Send>> + Send + Sync>;

/// 작업자 큐의 한 칸.
#[derive(Debug)]
pub(crate) enum Item {
    Activity(Event),
    Attention {
        tool: String,
        reason: String,
    },
    Clear(String),
    /// 사라진 도구 — 그 탭의 직전 hook 을 잊는다 (GD-12).
    Gone(String),
    /// 탭과 무관한 글 (FR-CAC-100a).
    Notice(String),
    /// 채팅 상태가 바뀌었다 — 거울 토픽을 맞춘다 (ISSUE_TREE_CHAT_SRS FR-TGT-3).
    ChatSync,
    /// 토픽에 올릴 채팅 글 (FR-TGT-7).
    ChatPost(ChatPost),
    Album(String),
    Unhold {
        thread: i64,
        id: i64,
    },
}

impl Item {
    fn lane(&self) -> Lane {
        match self {
            Item::Activity(_)
            | Item::Attention { .. }
            | Item::Clear(_)
            | Item::Gone(_)
            | Item::Notice(_) => Lane::Alarm,
            Item::ChatSync | Item::ChatPost(_) | Item::Album(_) | Item::Unhold { .. } => Lane::Chat,
        }
    }

    fn sends_alarm(&self) -> bool {
        matches!(self, Item::Attention { .. } | Item::Notice(_))
    }
}

/// 탭 하나의 직전 hook (FR-TGB-51·55). 알람이 울릴 때 종류와 내용을 정한다.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Told {
    Waiting,
    Done,
    Unnamed,
}

impl Told {
    fn by(ev: &Event) -> Option<Told> {
        match ev.hook.as_str() {
            "PermissionRequest" | "Notification" => Some(Told::Waiting),
            "PreToolUse" if is_ask(ev) => Some(Told::Waiting),
            "Stop" | "StopFailure" => Some(Told::Done),
            "" => Some(Told::Unnamed),
            _ => None,
        }
    }

    fn wanted(reason: &str) -> Option<Told> {
        match reason {
            REASON_WAITING => Some(Told::Waiting),
            REASON_DONE | REASON_FAILED => Some(Told::Done),
            _ => None,
        }
    }
}

fn is_ask(ev: &Event) -> bool {
    agentadapter::get(&ev.agent).is_ok_and(|a| !ev.tool.is_empty() && a.ask_tool == ev.tool)
}

#[derive(Clone, Debug, Default)]
pub(crate) struct TabState {
    agent: String,
    told: Option<Told>,
    transcript: String,
    ask: Option<Arc<Event>>,
    perm: Option<Arc<Event>>,
    notice: String,
    failed: bool,
    failure: String,
}

impl TabState {
    fn close(&mut self) {
        self.ask = None;
        self.perm = None;
        self.notice.clear();
        self.failed = false;
        self.failure.clear();
    }

    fn observe(&mut self, ev: Event) {
        self.told = Told::by(&ev);
        self.agent.clone_from(&ev.agent);
        if !ev.transcript.is_empty() {
            self.transcript = ev.transcript.clone();
        }
        match ev.hook.as_str() {
            "PreToolUse" if is_ask(&ev) => self.ask = Some(Arc::new(ev)),
            "PermissionRequest" => self.perm = Some(Arc::new(ev)),
            "Notification" => self.notice = ev.detail,
            "StopFailure" => {
                self.close();
                self.failed = true;
                self.failure = ev.detail;
            }
            "PostToolUse" | "PostToolUseFailure" | "Stop" | "UserPromptSubmit" | "SessionStart"
            | "SessionEnd" | "Interrupt" => self.close(),
            _ => {}
        }
    }
}

/// 알람 사유와 직전 hook 으로 종류와 내용을 정한다. ts 가 None 이면 hook 이 없는 에이전트다
/// (FR-TGB-52·59).
fn command_body(reason: &str, tx: &'static Texts) -> Option<(AlarmKind, Body)> {
    let (word, ms) = reason.split_once(':')?;
    let secs = ms.parse::<u64>().ok()? / 1_000;
    let (kind, say) = match word {
        "cmd_done" => (Kind::Done, tx.command_done),
        "cmd_failed" => (Kind::Error, tx.command_failed),
        _ => return None,
    };
    Some((AlarmKind::new(kind), Body::Plain(say(&(tx.took)(secs)))))
}

fn classify(reason: &str, ts: Option<&TabState>, tx: &'static Texts) -> (AlarmKind, Body) {
    let empty = TabState::default();
    let ts = ts.unwrap_or(&empty);
    match reason {
        REASON_DONE | REASON_FAILED => {
            if ts.failed || reason != REASON_DONE {
                return (AlarmKind::new(Kind::Error), Body::Plain(ts.failure.clone()));
            }
            if ts.transcript.is_empty() {
                return (AlarmKind::new(Kind::Done), Body::None);
            }
            (
                AlarmKind::new(Kind::Done),
                Body::Reply(last_reply(&ts.agent, &ts.transcript)),
            )
        }
        REASON_WAITING => {
            if let Some(p) = &ts.perm
                && !is_ask(p)
            {
                let mut k = AlarmKind::new(Kind::Permission);
                k.tool = p.tool.clone();
                let summary = crate::render::perm_summary(&p.input, &p.detail);
                return (k, Body::Code(summary));
            }
            if ts.ask.is_some() || ts.perm.is_some() {
                return (
                    AlarmKind::new(Kind::Question),
                    Body::Question(question_input(ts)),
                );
            }
            (
                AlarmKind::new(Kind::Waiting),
                Body::Plain(ts.notice.clone()),
            )
        }
        _ => command_body(reason, tx).unwrap_or((AlarmKind::new(Kind::Other), Body::None)),
    }
}

/// 질문의 입력. 권한 요청에 입력이 없으면 앞서 연 질문의 것이다 (FR-TGB-55).
fn question_input(ts: &TabState) -> Vec<u8> {
    if let Some(p) = &ts.perm
        && !p.input.is_empty()
    {
        return p.input.clone();
    }
    ts.ask.as_ref().map(|a| a.input.clone()).unwrap_or_default()
}

#[derive(Default)]
pub(crate) struct State {
    pub(crate) tabs: HashMap<String, TabState>,
    /// 탭마다 `[읽음]` 이 남은 알림의 메시지 id (FR-TGB-58b).
    pub(crate) buttons: HashMap<String, Vec<talk::Posted>>,
    pub(crate) greetings: BTreeMap<String, String>,
    /// 일반 대화의 메뉴 (CHAT_TELEGRAM_UX_SRS 묶음 T).
    pub(crate) menu: menu::Menu,
    pub(crate) albums: HashMap<String, image::Album>,
    pub(crate) pending: HashMap<i64, pending::Pending>,
    pub(crate) lost: HashMap<String, usize>,
    pub(crate) cuts: HashSet<String>,
    pub(crate) topic_fails: BTreeMap<String, mirror::TopicFail>,
    pub(crate) edited: VecDeque<i64>,
}

/// Telegram 알림.
pub struct Bridge {
    me: Weak<Bridge>,
    st: Arc<Store>,
    host: Arc<dyn Host>,
    base: String,
    now: NowFn,
    pair: Pairing,
    tx: mpsc::Sender<Item>,
    pub(crate) rx: Mutex<Option<mpsc::Receiver<Item>>>,
    chat_tx: mpsc::Sender<Item>,
    pub(crate) chat_rx: Mutex<Option<mpsc::Receiver<Item>>>,
    gate: Gate,
    link: Mutex<Option<(String, Link)>>,
    repoll: Notify,
    pub(crate) sleep: Mutex<SleepFn>,
    pub(crate) state: Mutex<State>,
    /// 방과 토픽의 짝 (FR-TGT-4).
    topics: TopicMap,
    pub(crate) posts: PostMap,
    /// 큐에 처리하지 않은 ChatSync 가 있다.
    sync_queued: AtomicBool,
    /// 마지막 맞추기에서 읽은 채팅 (FR-TGT-7·8).
    view: Mutex<Option<ChatView>>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Sent {
    message_id: i64,
}

impl Bridge {
    /// 브리지를 만든다. base 가 비면 Bot API 주소다.
    pub fn new(st: Arc<Store>, host: Arc<dyn Host>, base: &str, now: NowFn) -> Arc<Bridge> {
        let (tx, rx) = mpsc::channel(QUEUE_SIZE);
        let (chat_tx, chat_rx) = mpsc::channel(QUEUE_SIZE);
        let st_path = st.path();
        let sleep: SleepFn = Arc::new(|d| Box::pin(tokio::time::sleep(d)));
        Arc::new_cyclic(|me| Bridge {
            me: me.clone(),
            st,
            host,
            base: base.to_owned(),
            pair: Pairing::new(Arc::clone(&now)),
            now,
            tx,
            rx: Mutex::new(Some(rx)),
            chat_tx,
            chat_rx: Mutex::new(Some(chat_rx)),
            gate: Gate::new(),
            link: Mutex::new(None),
            repoll: Notify::new(),
            sleep: Mutex::new(sleep),
            state: Mutex::new(State::default()),
            topics: TopicMap::open(&topics_path(&st_path)),
            posts: PostMap::open(&posts_path(&st_path)),
            sync_queued: AtomicBool::new(false),
            view: Mutex::new(None),
        })
    }

    pub fn pairing(&self) -> &Pairing {
        &self.pair
    }

    pub(crate) fn tx(&self) -> &'static Texts {
        self.host.lang().texts()
    }

    pub(crate) fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// hook 보고를 큐에 넣는다. 막지 않고, 차면 버린다 (NFR-TGB-2).
    pub fn on_activity(&self, ev: Event) {
        self.enqueue(Item::Activity(ev));
    }

    /// PC 알람 (FR-TGB-50).
    pub fn on_attention(&self, tool_id: &str, reason: &str) {
        self.enqueue(Item::Attention {
            tool: tool_id.to_owned(),
            reason: reason.to_owned(),
        });
    }

    /// PC 알람이 꺼진 것 (FR-TGB-58b).
    pub fn on_attention_clear(&self, tool_id: &str) {
        self.enqueue(Item::Clear(tool_id.to_owned()));
    }

    /// 탭과 무관한 글 한 통 (FR-CAC-100a). 무음 규칙은 탭 입력 기준이라 쓰지 않는다.
    pub fn on_notice(&self, text: &str) {
        self.enqueue(Item::Notice(text.to_owned()));
    }

    /// 도구가 끝났거나 지워진 것 (GD-12). 꺼져 있어도 받는다 — 켜 있던 동안 쌓인 것을 걷는다.
    pub fn on_tool_gone(&self, tool_id: &str) {
        self.push(Item::Gone(tool_id.to_owned()));
    }

    fn enqueue(&self, it: Item) {
        if !self.st.config().enabled {
            return;
        }
        self.push(it);
    }

    fn push(&self, it: Item) {
        let alarm = it.sends_alarm();
        let tx = match it.lane() {
            Lane::Alarm => &self.tx,
            Lane::Chat => &self.chat_tx,
        };
        if alarm {
            self.gate.add_alarm();
        }
        if let Err(e) = tx.try_send(it) {
            if alarm {
                self.gate.end_alarm();
            }
            if let Item::ChatPost(p) = e.into_inner() {
                *self.lock().lost.entry(p.room).or_default() += 1;
            }
            warnf!(None, "telegram: 사건 큐가 가득 찼다 — 하나를 버린다");
        }
    }

    /// 작업자와 polling 을 돌린다. cancel 이 끝나면 돌아온다. 두 번째 호출은 곧바로 돌아온다.
    pub async fn run(self: Arc<Self>, cancel: CancellationToken) {
        let rx = self.rx.lock().unwrap_or_else(|p| p.into_inner()).take();
        let chat_rx = self
            .chat_rx
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .take();
        let (Some(rx), Some(chat_rx)) = (rx, chat_rx) else {
            return;
        };
        tokio::spawn(Arc::clone(&self).poll_loop(cancel.clone()));
        let alarms = async {
            self.work(Lane::Alarm, rx, &cancel).await;
            self.gate.forget_alarms();
        };
        tokio::join!(alarms, self.work(Lane::Chat, chat_rx, &cancel));
    }

    async fn work(&self, lane: Lane, mut rx: mpsc::Receiver<Item>, cancel: &CancellationToken) {
        let mut held = Held::default();
        loop {
            let (it, is_overdue) = tokio::select! {
                _ = cancel.cancelled() => return,
                it = rx.recv() => (it, false),
                it = held.overdue() => (Some(it), true),
            };
            let Some(it) = it else {
                return;
            };
            if !is_overdue && self.awaits_report(&it) {
                held.put(it);
                continue;
            }
            if let Item::Clear(tool) = &it {
                while let Some(alarm) = held.next_of(tool) {
                    self.finish(alarm).await;
                }
            }
            let is_report = matches!(it, Item::Activity(_));
            self.finish(it).await;
            while is_report && let Some(alarm) = held.next_told(self) {
                self.finish(alarm).await;
            }
            if lane == Lane::Chat
                && rx.is_empty()
                && let Some(c) = self.active()
            {
                self.tell_lost(&c).await;
            }
        }
    }

    async fn finish(&self, it: Item) {
        let alarm = it.sends_alarm();
        self.process(it).await;
        if alarm {
            self.gate.end_alarm();
        }
    }

    pub(crate) fn awaits_report(&self, it: &Item) -> bool {
        let Item::Attention { tool, reason } = it else {
            return false;
        };
        let Some(wanted) = Told::wanted(reason) else {
            return false;
        };
        let told = self.lock().tabs.get(tool).and_then(|t| t.told);
        !told.is_some_and(|t| t == wanted || t == Told::Unnamed)
    }

    /// 큐의 한 칸을 처리한다. 작업자만 부른다(시험은 직접 부른다).
    pub(crate) async fn process(&self, it: Item) {
        if let Item::Gone(t) = &it {
            self.lock().tabs.remove(t);
            return;
        }
        if let Item::Unhold { thread, id } = it {
            self.unhold(thread, id);
            return;
        }
        if let Item::ChatSync = it {
            self.sync_queued.store(false, Ordering::Release);
        }
        let Some(c) = self.active() else {
            return;
        };
        match it {
            Item::Activity(ev) => {
                let mut g = self.lock();
                g.tabs.entry(ev.tool_id.clone()).or_default().observe(ev);
            }
            Item::Clear(t) => self.clear_buttons(&c, &t).await,
            Item::Notice(text) => {
                let p = json!({"chat_id": c.user_id, "text": text});
                if let Err(e) = self.call_in(&c, Lane::Alarm, "sendMessage", &p).await {
                    infof!(None, "telegram: 글을 보내지 못했다: {e}");
                }
            }
            // CHAT_TELEGRAM_UX_SRS FR-CTU-31: 알림을 끄면 에이전트 알림만 보내지 않는다.
            Item::Attention { tool, reason } if !c.alarms_off => {
                self.alarm(&c, &tool, &reason).await;
            }
            Item::Attention { .. } => {}
            Item::ChatSync => self.sync_topics(&c).await,
            Item::ChatPost(p) => self.post_chat(&c, p).await,
            Item::Album(g) => self.flush_album(&c, &g).await,
            Item::Gone(_) | Item::Unhold { .. } => {}
        }
    }

    fn active(&self) -> Option<Config> {
        let c = self.st.config();
        (c.enabled && !c.token.is_empty() && c.user_id != 0).then_some(c)
    }

    fn client(&self, c: &Config) -> Client {
        Client::new(&self.base, &c.token)
    }

    async fn call(&self, c: &Config, method: &str, p: &Value) -> Result<(), Error> {
        let cl = self.client(c);
        self.heed_limit(with_deadline(method, CALL_TIMEOUT, cl.call_discard(method, Some(p))).await)
    }

    async fn call_in(&self, c: &Config, lane: Lane, method: &str, p: &Value) -> Result<(), Error> {
        self.enter(c, lane).await?;
        self.call(c, method, p).await
    }

    async fn poll_loop(self: Arc<Self>, cancel: CancellationToken) {
        let mut offset: i64 = 0;
        let mut wait = BACKOFF_FIRST;
        let mut token = String::new();
        while !cancel.is_cancelled() {
            let c = self.st.config();
            if !c.enabled || c.token.is_empty() {
                tokio::select! {
                    _ = self.repoll.notified() => {}
                    on = sleep_ctx(&cancel, DISABLED_RECHECK) => if !on {
                        return;
                    }
                }
                continue;
            }
            if c.token != token {
                token = c.token.clone();
                offset = 0;
                wait = BACKOFF_FIRST;
            }
            let cl = self.client(&c);
            let res = tokio::select! {
                _ = cancel.cancelled() => return,
                _ = self.repoll.notified() => continue,
                r = cl.get_updates(offset, self.poll_secs()) => r,
            };
            self.polled(&token, &res);
            match res {
                Err(e) => {
                    let d = match e.api() {
                        Some(a) if a.retry_after > 0 => Duration::from_secs(a.retry_after as u64),
                        _ => wait,
                    };
                    infof!(
                        None,
                        "telegram: 받기 실패 — {} 뒤 다시: {e}",
                        format_std_duration(d)
                    );
                    tokio::select! {
                        _ = self.repoll.notified() => {
                            wait = BACKOFF_FIRST;
                            continue;
                        }
                        on = sleep_ctx(&cancel, d) => if !on {
                            return;
                        }
                    }
                    wait = (wait * 2).min(BACKOFF_MAX);
                }
                Ok(ups) => {
                    wait = BACKOFF_FIRST;
                    for u in ups {
                        offset = u.update_id + 1;
                        self.handle_update(u).await;
                    }
                }
            }
        }
    }

    // ── 받는 쪽 ─────────────────────────────────────

    /// Telegram 에서 온 것 하나. polling 이 부른다. 받는 것은 짝맞춤뿐이다.
    pub(crate) async fn handle_update(&self, u: Update) {
        let c = self.st.config();
        if !c.enabled || c.token.is_empty() {
            return;
        }
        if let Some(m) = u.message {
            self.on_message(c, m).await;
        } else if let Some(m) = u.edited_message {
            self.on_edited(&c, &m).await;
        } else if let Some(q) = u.callback_query {
            self.on_callback(&c, q).await;
        }
    }

    async fn reply(&self, c: &Config, m: &Message, text: &str) {
        let _ = self
            .call(
                c,
                "sendMessage",
                &json!({"chat_id": m.chat.id, "text": text}),
            )
            .await;
    }

    async fn on_message(&self, mut c: Config, m: Message) {
        let Some(from) = &m.from else {
            return;
        };
        let from_id = from.id;
        let owner = c.user_id != 0 && from_id == c.user_id;
        // 짝맞춤은 등록 전에도 받는다 (FR-TGB-11).
        if let Some(code) = pair_code(&m.text, owner) {
            let live = self.pair.pending().is_some();
            if self.pair.redeem(code) {
                if let Err(e) = self.st.set_user(from_id) {
                    infof!(None, "telegram: 짝맞춤 저장 실패 from={from_id}: {e}");
                    self.reply(&c, &m, self.tx().pair_save_failed).await;
                    return;
                }
                c.user_id = from_id;
                self.host.paired();
                // CHAT_TELEGRAM_UX_SRS FR-CTU-21 · FR-TCN-20: 토픽이 꺼져 있으면 알림 종류 단추만 단다.
                let kb = if c.topics_active() {
                    menu::menu_keyboard(self.tx(), c.homes_active())
                } else {
                    kinds::kinds_only(self.tx())
                };
                self.menu_send(&c, self.tx().paired, kb, false).await;
                return;
            }
            infof!(None, "telegram: 짝맞춤 실패 from={from_id}");
            if owner || (live && m.chat.kind == PRIVATE_CHAT) {
                let text = if code.is_empty() {
                    self.tx().start_hint
                } else {
                    self.tx().pair_wrong
                };
                self.reply(&c, &m, text).await;
            }
            return;
        }
        // 허용 계정이 아니면 답하지 않는다. 판정은 보낸 사람이다 (FR-TGB-12·13).
        if !owner {
            infof!(
                None,
                "telegram: 등록되지 않은 사람의 message 를 버렸다 from={from_id}"
            );
            return;
        }
        if self.topic_message(&c, &m).await {
            return;
        }
        if self.kinds_message(&c, &m).await
            || self.home_message(&c, &m).await
            || self.menu_message(&c, &m).await
        {
            return;
        }
        let tx = self.tx();
        let p = json!({"chat_id": m.chat.id, "text": tx.alarm_only,
            "reply_markup": kinds::kinds_only(tx)});
        let _ = self.call(&c, "sendMessage", &p).await;
    }

    /// `[✓ 읽음]` (FR-TGB-58a). 그 밖의 버튼은 로딩으로 멈추지 않게 답만 한다 (FR-TGB-14).
    async fn on_callback(&self, c: &Config, q: CallbackQuery) {
        if c.user_id == 0 || q.from.id != c.user_id {
            infof!(
                None,
                "telegram: 등록되지 않은 사람의 버튼을 버렸다 from={}",
                q.from.id
            );
            return;
        }
        if self.room_button(c, &q).await
            || self.notify_button(c, &q).await
            || self.send_button(c, &q).await
            || self.people_button(c, &q).await
            || self.talk_button(c, &q).await
            || self.kinds_button(c, &q).await
            || self.home_button(c, &q).await
            || self.menu_button(c, &q).await
        {
            return;
        }
        let tool = match q.data.strip_prefix(READ_PREFIX) {
            Some(t) if !t.is_empty() => t.to_owned(),
            _ => {
                self.answer(c, &q.id, self.tx().unsupported_button).await;
                return;
            }
        };
        self.host.attend(&tool, false);
        self.answer(c, &q.id, self.tx().read).await;
        if let Some(m) = &q.message {
            self.drop_read(c, &tool, m).await;
        }
    }

    async fn drop_read(&self, c: &Config, tool: &str, m: &Message) {
        let posted = talk::Posted {
            id: m.message_id,
            has_talk: talk::has_talk(m),
        };
        // 걷지 못하면 목록에 남겨 해제 때 다시 걷는다 (FR-ATF-41).
        if self.drop_button(c, m.chat.id, tool, posted).await.is_ok() {
            self.forget_button(tool, m.message_id);
        }
    }

    async fn answer(&self, c: &Config, id: &str, text: &str) {
        let p = json!({"callback_query_id": id, "text": text});
        let _ = self.call(c, "answerCallbackQuery", &p).await;
    }

    // ── 알림 ────────────────────────────────────────

    async fn alarm(&self, c: &Config, tool_id: &str, reason: &str) {
        // classify 는 transcript 를 읽으므로 잠금 밖에서 사본으로 한다 (FR-ATF-43 · FR-RD3-40).
        let snap = self.lock().tabs.get_mut(tool_id).map(|t| {
            t.told = None;
            t.clone()
        });
        let tx = self.tx();
        let (kind, body) = classify(reason, snap.as_ref(), tx);
        if kind
            .kind
            .key()
            .is_some_and(|k| c.alarm_kinds_off.iter().any(|off| off == k))
        {
            return;
        }
        let text = fit_alarm(&kind, &self.host.location(tool_id), &body, tx);
        let mut p = Map::new();
        p.insert("chat_id".into(), json!(c.user_id));
        p.insert("text".into(), json!(text));
        p.insert("parse_mode".into(), json!("HTML"));
        let has_talk = c.topics_active() && talk::is_agent_reason(reason);
        let kb = read_keyboard(tool_id, has_talk, tx);
        if let Some(kb) = &kb {
            p.insert("reply_markup".into(), kb.clone());
        }
        if self.silent(c, tool_id) {
            p.insert("disable_notification".into(), json!(true));
        }
        let sent = match self.send_alarm(c, Lane::Alarm, p).await {
            Ok(s) => s,
            Err(e) => {
                infof!(None, "telegram: 알림을 보내지 못했다: {e}");
                return;
            }
        };
        if kb.is_some() {
            let mut g = self.lock();
            let ids = g.buttons.entry(tool_id.to_owned()).or_default();
            ids.push(talk::Posted {
                id: sent.message_id,
                has_talk,
            });
            // 넘치면 가장 오래된 것을 잊는다 (FR-RD3-42).
            if ids.len() > MAX_BUTTONS_PER_TAB {
                let drop = ids.len() - MAX_BUTTONS_PER_TAB;
                ids.drain(..drop);
            }
        }
    }

    async fn send_once(
        &self,
        c: &Config,
        lane: Lane,
        p: &Map<String, Value>,
    ) -> Result<Sent, Error> {
        self.enter(c, lane).await?;
        let cl = self.client(c);
        let p = Value::Object(p.clone());
        let res = with_deadline(
            "sendMessage",
            CALL_TIMEOUT,
            cl.call::<Option<Sent>>("sendMessage", Some(&p)),
        )
        .await;
        self.heed_limit(res).map(Option::unwrap_or_default)
    }

    /// 알림을 보내고, 실패하면 한 번 다시 보낸다 (FR-ATF-76 · AT-TG-3). 429 면 retry_after 를
    /// ALARM_RETRY_AFTER_MAX 까지 지켜 기다리고, HTML 해석 오류(400)면 parse_mode 를 빼고
    /// 보낸다. 그 밖의 실패는 BACKOFF_FIRST 뒤에 같은 것을 다시 보낸다. 잠금은 쥐지 않는다.
    async fn send_alarm(
        &self,
        c: &Config,
        lane: Lane,
        mut p: Map<String, Value>,
    ) -> Result<Sent, Error> {
        let err = match self.send_once(c, lane, &p).await {
            Ok(s) => return Ok(s),
            // 토픽이 없어졌다 — 같은 것을 다시 보내도 같다. 부른 쪽이 토픽을 다시 만든다 (FR-TGT-11).
            Err(e) if mirror::topic_missing(&e) || post::reply_missing(&e) => return Err(e),
            Err(e) => e,
        };
        let sleep = Arc::clone(&self.sleep.lock().unwrap_or_else(|x| x.into_inner()));
        match err.api() {
            Some(a) if a.code == HTTP_TOO_MANY => {}
            Some(a) if a.code == HTTP_BAD_REQUEST && a.description.contains(PARSE_ERROR_TEXT) => {
                // parse_mode 만 빼면 태그가 글자로 보인다 — 평문은 태그를 걷고 이스케이프를 푼다.
                p.remove("parse_mode");
                if let Some(Value::String(t)) = p.get("text") {
                    let plain = plain_text(t);
                    p.insert("text".into(), Value::String(plain));
                }
            }
            _ => sleep(BACKOFF_FIRST).await,
        }
        self.send_once(c, lane, &p).await
    }

    /// 그 탭의 남은 `[읽음]` 을 모두 걷는다 (FR-TGB-58b). 잠금 밖에서 상한 있는 병렬로 보낸다.
    pub(crate) async fn clear_buttons(&self, c: &Config, tool_id: &str) {
        if self.enter(c, Lane::Alarm).await.is_err() {
            return;
        }
        let ids = self.lock().buttons.remove(tool_id).unwrap_or_default();
        let failed: Vec<AtomicBool> = ids.iter().map(|_| AtomicBool::new(false)).collect();
        let none = CancellationToken::new();
        otter_shared_fanout::each(&none, CLEAR_BUTTONS_PARALLEL, ids.len(), |i| {
            let (id, failed) = (ids[i], &failed[i]);
            async move {
                if self.drop_button(c, c.user_id, tool_id, id).await.is_err() {
                    failed.store(true, Ordering::Relaxed);
                }
            }
        })
        .await;
        let left: Vec<talk::Posted> = ids
            .iter()
            .zip(&failed)
            .filter(|(_, f)| f.load(Ordering::Relaxed))
            .map(|(id, _)| *id)
            .collect();
        self.keep_buttons(tool_id, left);
    }

    /// 걷지 못한 메시지를 목록 앞(오래된 쪽)에 되돌린다 — 다음 해제 때 다시 걷는다 (FR-ATF-41).
    fn keep_buttons(&self, tool_id: &str, mut ids: Vec<talk::Posted>) {
        if ids.is_empty() {
            return;
        }
        let mut g = self.lock();
        if let Some(rest) = g.buttons.get(tool_id) {
            ids.extend_from_slice(rest);
        }
        if ids.len() > MAX_BUTTONS_PER_TAB {
            ids.drain(..ids.len() - MAX_BUTTONS_PER_TAB);
        }
        g.buttons.insert(tool_id.to_owned(), ids);
    }

    /// 이미 걷은 메시지를 목록에서 뺀다.
    fn forget_button(&self, tool_id: &str, msg_id: i64) {
        let mut g = self.lock();
        let Some(ids) = g.buttons.get_mut(tool_id) else {
            return;
        };
        ids.retain(|p| p.id != msg_id);
        if ids.is_empty() {
            g.buttons.remove(tool_id);
        }
    }

    async fn drop_button(
        &self,
        c: &Config,
        chat_id: i64,
        tool_id: &str,
        posted: talk::Posted,
    ) -> Result<(), Error> {
        let rows = if posted.has_talk {
            json!([[talk_key(tool_id, self.tx())]])
        } else {
            json!([])
        };
        self.set_buttons(c, chat_id, posted.id, rows).await
    }

    async fn set_buttons(
        &self,
        c: &Config,
        chat_id: i64,
        msg_id: i64,
        rows: Value,
    ) -> Result<(), Error> {
        let p = json!({"chat_id": chat_id, "message_id": msg_id,
            "reply_markup": {"inline_keyboard": rows}});
        self.call(c, "editMessageReplyMarkup", &p).await
    }

    fn silent(&self, c: &Config, tool_id: &str) -> bool {
        if c.silence_min <= 0 {
            return false;
        }
        match self.host.last_browser_input(tool_id) {
            Some(last) => (self.now)() - last < time::Duration::minutes(c.silence_min),
            None => false,
        }
    }
}

fn pair_code(text: &str, owner: bool) -> Option<&str> {
    let text = text.trim();
    if let Some(code) = text.strip_prefix(PAIR_COMMAND) {
        return Some(code.trim());
    }
    let (command, code) = text.split_once(char::is_whitespace).unwrap_or((text, ""));
    let code = code.trim();
    (command == START_COMMAND && !(owner && code.is_empty())).then_some(code)
}

async fn sleep_ctx(cancel: &CancellationToken, d: Duration) -> bool {
    tokio::select! {
        _ = cancel.cancelled() => false,
        _ = tokio::time::sleep(d) => true,
    }
}

#[cfg(test)]
mod tests;
