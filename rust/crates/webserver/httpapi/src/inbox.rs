//! 탭으로 가는 글의 두 큐다 (AGENT_PROMPT_SUBMIT_SRS 묶음 Q·I·C·F).
//!
//! 연결로 글을 받는 에이전트(`agentadapter::takes_link`)에게 가는 글은 입력창에 넣지 않고 여기에 둔다. 주입한 mod 나 확장의 연결(`otterctl prompt-link`)이
//! `GET /api/tools/prompt/wait` 로 열어 둔 대기에, 그 탭의 턴이 닫혀 있을 때 건넨다. 다른 에이전트의 메시지와 사용자의 채팅 글은 턴 도중에도
//! 건넨다 (FR-PSM-19). 연결이 없으면
//! 남겨 둔다. 메모리에만 둔다 (NFR-PSM-3).

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::sync::{Arc, Mutex, MutexGuard};

use otter_shared_activity as activity;
use otter_shared_agentrec as agentrec;
use otter_shared_otterlog::{infof, warnf};
use otter_shared_toolhub::TurnNote;
use otter_webserver_domain_todo as todo;
use tokio::sync::oneshot;

use crate::todopace::{Next, Opened, Pace};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Enqueued {
    NoTarget,
    Queued,
    Held,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Stopped {
    #[default]
    No,
    ByUser,
    Other,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Delay {
    Turn,
    Stopped,
    Unlinked,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Queue {
    User,
    Agent,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Offer {
    pub(crate) id: String,
    pub(crate) text: String,
    pub(crate) as_user: bool,
    pub(crate) mid: bool,
    pub(crate) session: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Outcome {
    Queued,
    Entered,
    Missed,
    Dropped,
}

#[derive(Debug)]
pub(crate) enum Linked {
    Closed,
    Wait(u64, oneshot::Receiver<Option<Offer>>),
}

struct Link {
    name: String,
    n: u64,
    tx: Option<oneshot::Sender<Option<Offer>>>,
}

#[derive(Clone, Debug, PartialEq, Eq, serde::Deserialize)]
pub(crate) struct ChatRef {
    pub(crate) room: String,
    pub(crate) id: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct Late {
    pub(crate) chat: ChatRef,
    pub(crate) linked: bool,
}

#[derive(Debug, Default)]
pub(crate) struct Heard {
    pub(crate) late: Vec<Late>,
    pub(crate) unanswered: Vec<ChatRef>,
    pub(crate) stalled: bool,
}

struct UserText {
    text: String,
    chat: Option<ChatRef>,
    is_reminder: bool,
}

#[derive(Default)]
struct Owed {
    chats: BTreeMap<String, String>,
    asked: Option<Vec<String>>,
    is_reminded: bool,
}

impl Owed {
    fn give_up(&mut self, rooms: Vec<String>) -> Vec<ChatRef> {
        rooms
            .into_iter()
            .filter_map(|room| {
                let id = self.chats.remove(&room)?;
                Some(ChatRef { room, id })
            })
            .collect()
    }

    fn rooms(&self) -> Vec<String> {
        self.chats.keys().cloned().collect()
    }

    fn turn_ended(&mut self, failed: bool) -> (Vec<ChatRef>, Option<String>) {
        let mut gone = Vec::new();
        if std::mem::take(&mut self.is_reminded) {
            let rooms = self.asked.take().unwrap_or_default();
            gone = self.give_up(rooms);
        }
        if self.asked.is_some() || self.chats.is_empty() {
            return (gone, None);
        }
        if failed {
            gone.extend(self.give_up(self.rooms()));
            return (gone, None);
        }
        self.asked = Some(self.rooms());
        (gone, Some(self.reminder()))
    }

    fn reminder(&self) -> String {
        let chats = self
            .chats
            .iter()
            .map(|(room, id)| format!("\n- room=\"{room}\", reply_to=\"{id}\""));
        std::iter::once(REMINDER.to_owned()).chain(chats).collect()
    }

    fn answered(&mut self, room: &str) -> bool {
        self.chats.remove(room);
        let is_settled = self
            .asked
            .as_ref()
            .is_some_and(|rooms| rooms.iter().all(|r| !self.chats.contains_key(r)));
        if is_settled && !self.is_reminded {
            self.asked = None;
        }
        is_settled
    }
}

const REMINDER: &str = "[otterminal] 사용자가 채팅으로 한 말에 채팅으로 답하지 않고 턴이 끝났다. 채팅을 보는 사용자는 터미널을 보지 않는다. 아래 글마다 chat_send 로 답한다. 터미널에 쓴 글을 옮기지 말고 채팅에 맞게 짧게 새로 쓴다.";

#[derive(Clone, Copy)]
struct Unread {
    total: i64,
    called: i64,
}

impl Unread {
    fn text(self) -> String {
        format!(
            "[otterminal chat] 읽지 않은 글 {}건(나를 부른 글 {}건). chat_read 로 읽고, 나를 부른 글에는 채팅으로 답한다.",
            self.total, self.called
        )
    }
}

struct TodoFlight {
    text: String,
    tool: String,
    store: Arc<todo::Store>,
}

impl TodoFlight {
    fn settle(self, entered: bool) {
        if let Err(e) = self.store.settle_notice(&self.tool, entered) {
            warnf!(
                None,
                "[todo] 전달 결과를 저장하지 못했다 tool={}: {e}",
                self.tool
            );
        }
    }
}

struct Flight {
    todo: Option<TodoFlight>,
    id: String,
    user: Vec<UserText>,
    agent: Vec<String>,
    unread: Option<Unread>,
    go_on: bool,
    started: bool,
    mid: bool,
    session: String,
    is_accepted: bool,
    turns: u8,
}

impl Flight {
    fn text(&self) -> String {
        self.user
            .iter()
            .map(|u| u.text.clone())
            .chain(self.todo.iter().map(|t| t.text.clone()))
            .chain(self.agent.iter().cloned())
            .chain(self.unread.map(Unread::text))
            .chain(self.go_on.then(|| todo::GO_ON.to_owned()))
            .collect::<Vec<_>>()
            .join(BETWEEN)
    }
}

const RETIRED_MAX: usize = 8;
const ACCEPTED_TURNS_MAX: u8 = 2;
const BETWEEN: &str = "\n\n";

#[derive(Default)]
struct Slot {
    by_link: bool,
    /// 활동 보고로 본 턴이 열려 있다(`working`·`waiting`). 열려 있으면 에이전트의 메시지와 사용자의 채팅 글만 건넨다 (FR-PSM-13·19).
    turn_open: bool,
    /// 메시지를 건넸고, 깨어난 턴이 아직 `working` 을 보고하지 않았다 (FR-AMW-18).
    woken: bool,
    queue: VecDeque<String>,
    user: VecDeque<UserText>,
    unread: Option<Unread>,
    todo: bool,
    go_on: bool,
    pace: Pace,
    told_rooms: HashSet<String>,
    link: Option<Link>,
    retired: VecDeque<String>,
    flight: Option<Flight>,
    offers: u64,
    refused: bool,
    until_end: bool,
    ended: bool,
    stopped: Stopped,
    stopped_prompt: String,
    queues: bool,
    session: String,
    owed: Owed,
}

impl Slot {
    fn forget_chats(&mut self) {
        self.owed = Owed::default();
        self.drop_reminder();
    }

    fn drop_reminder(&mut self) {
        self.user.retain(|u| !u.is_reminder);
    }

    fn close_chats(&mut self, failed: bool) -> Vec<ChatRef> {
        let (gone, reminder) = self.owed.turn_ended(failed);
        if let Some(text) = reminder {
            self.user.push_front(UserText {
                text,
                chat: None,
                is_reminder: true,
            });
        }
        gone
    }

    fn is_linked(&self) -> bool {
        self.link.is_some() && !(self.queues && self.session.is_empty())
    }

    fn is_halted(&self) -> bool {
        match self.stopped {
            Stopped::No => false,
            Stopped::ByUser => true,
            Stopped::Other => self.queues,
        }
    }

    fn may_deliver(&self) -> bool {
        !self.turn_open
            && !self.ended
            && !self.refused
            && self.flight.is_none()
            && !self.is_halted()
    }

    fn may_enter_turn(&self) -> bool {
        self.turn_open
            && !self.ended
            && !self.refused
            && !self.until_end
            && self.flight.is_none()
            && !self.is_halted()
            && (self.may_user_enter_turn() || !self.queue.is_empty())
    }

    fn may_user_enter_turn(&self) -> bool {
        !self.queues && !self.user.is_empty()
    }

    fn is_empty(&self) -> bool {
        self.queue.is_empty() && self.user.is_empty() && self.unread.is_none() && !self.todo
    }

    fn left(&self) -> usize {
        self.user.len()
            + self.queue.len()
            + usize::from(self.unread.is_some())
            + usize::from(self.todo)
    }

    fn deferred(&mut self) -> Vec<Late> {
        let linked = self.is_linked();
        if linked && !self.refused && !self.is_halted() {
            return Vec::new();
        }
        let told = &mut self.told_rooms;
        self.user
            .iter()
            .filter_map(|u| u.chat.as_ref())
            .filter(|c| told.insert(c.room.clone()))
            .map(|c| Late {
                chat: c.clone(),
                linked,
            })
            .collect()
    }

    fn entered(&mut self) {
        let Some(f) = self.flight.take() else {
            return;
        };
        if !f.user.is_empty() {
            self.told_rooms.clear();
        }
        self.owed.is_reminded |= self.owed.asked.is_some() && f.user.iter().any(|u| u.is_reminder);
        if let Some(t) = f.todo {
            t.settle(true);
        }
        if f.mid && !self.turn_open && self.stopped == Stopped::No {
            self.woken = true;
        }
    }

    fn waits_for_turn(&self) -> bool {
        self.refused || self.stopped != Stopped::No
    }

    fn take_todo(&mut self, tool: &str, todos: Option<&Arc<todo::Store>>) -> Option<TodoFlight> {
        let store = todos.filter(|_| self.todo)?;
        match store.take_notice(tool) {
            Ok(text) => {
                self.todo = false;
                text.map(|text| TodoFlight {
                    text,
                    tool: tool.to_owned(),
                    store: Arc::clone(store),
                })
            }
            Err(e) => {
                warnf!(None, "[todo] 전할 변경을 꺼내지 못했다 tool={tool}: {e}");
                None
            }
        }
    }

    fn hand(&mut self, tool: &str, todos: Option<&Arc<todo::Store>>) {
        self.todo = todos.is_some_and(|t| t.untold(tool));
        self.go_on = self.go_on && todos.is_some_and(|t| t.to_go_on(tool).is_some());
        let listening = self.is_linked() && self.link.as_ref().is_some_and(|l| l.tx.is_some());
        if listening && self.may_enter_turn() {
            self.hand_mid(tool);
            return;
        }
        if !listening || !self.may_deliver() || (self.is_empty() && !self.go_on) {
            return;
        }
        let todo = self.take_todo(tool, todos);
        let go_on = self.go_on && todo.is_none() && self.is_empty();
        if !go_on
            && todo.is_none()
            && self.user.is_empty()
            && self.queue.is_empty()
            && self.unread.is_none()
        {
            return;
        }
        let Some(tx) = self.link.as_mut().and_then(|l| l.tx.take()) else {
            return;
        };
        self.offers += 1;
        let mut f = Flight {
            todo,
            id: self.offers.to_string(),
            user: std::mem::take(&mut self.user).into(),
            agent: Vec::new(),
            unread: None,
            go_on,
            started: false,
            mid: false,
            session: self.session.clone(),
            is_accepted: false,
            turns: 0,
        };
        self.go_on = false;
        let from = if f.user.is_empty() && f.todo.is_none() {
            f.agent = std::mem::take(&mut self.queue).into();
            f.unread = self.unread.take();
            Queue::Agent
        } else {
            Queue::User
        };
        self.pace.open(match from {
            _ if go_on => Opened::GoOn,
            Queue::Agent => Opened::Message,
            Queue::User => Opened::Other,
        });
        infof!(
            None,
            "[inbox] 건넨다 tool={tool} from={from:?} n={}",
            f.user.len()
                + f.agent.len()
                + usize::from(f.unread.is_some())
                + usize::from(f.todo.is_some())
                + usize::from(f.go_on)
        );
        let sent = tx.send(Some(Offer {
            id: f.id.clone(),
            text: f.text(),
            as_user: from == Queue::User,
            mid: false,
            session: f.session.clone(),
        }));
        self.flight = Some(f);
        self.woken = true;
        if sent.is_err() {
            self.link = None;
            self.put_back();
        }
    }

    fn hand_mid(&mut self, tool: &str) {
        let Some(tx) = self.link.as_mut().and_then(|l| l.tx.take()) else {
            return;
        };
        self.offers += 1;
        let as_user = self.may_user_enter_turn();
        let (user, agent) = if as_user {
            (std::mem::take(&mut self.user).into(), Vec::new())
        } else {
            (Vec::new(), std::mem::take(&mut self.queue).into())
        };
        let f = Flight {
            todo: None,
            id: self.offers.to_string(),
            user,
            agent,
            unread: None,
            go_on: false,
            started: false,
            mid: true,
            session: self.session.clone(),
            is_accepted: false,
            turns: 0,
        };
        infof!(
            None,
            "[inbox] 턴 도중에 건넨다 tool={tool} as_user={as_user} n={}",
            f.user.len() + f.agent.len()
        );
        let sent = tx.send(Some(Offer {
            id: f.id.clone(),
            text: f.text(),
            as_user,
            mid: true,
            session: f.session.clone(),
        }));
        self.flight = Some(f);
        if sent.is_err() {
            self.link = None;
            self.put_back();
        }
    }

    fn put_back(&mut self) {
        let Some(f) = self.flight.take() else {
            return;
        };
        for u in f.user.into_iter().rev() {
            self.user.push_front(u);
        }
        for m in f.agent.into_iter().rev() {
            self.queue.push_front(m);
        }
        if f.mid {
            return;
        }
        self.unread = self.unread.or(f.unread);
        self.go_on |= f.go_on;
        self.pace.open(Opened::Other);
        if let Some(t) = f.todo {
            t.settle(false);
            self.todo = true;
        }
        self.woken = false;
    }

    fn lose_link(&mut self) {
        self.link = None;
        self.close_flight();
    }

    fn count_accepted_turn(&mut self) {
        let Some(f) = self.flight.as_mut().filter(|f| f.is_accepted) else {
            return;
        };
        f.turns += 1;
        if f.turns >= ACCEPTED_TURNS_MAX {
            self.entered();
        }
    }

    fn close_flight(&mut self) {
        if self.flight.as_ref().is_some_and(|f| f.is_accepted) {
            return;
        }
        if self.flight.as_ref().is_some_and(|f| f.started) {
            self.entered();
        } else {
            self.put_back();
        }
    }

    fn end_turn(&mut self, tool: &str, todos: Option<&Arc<todo::Store>>, may_go_on: bool) -> bool {
        self.turn_open = false;
        self.stopped = Stopped::No;
        self.refused = false;
        self.until_end = false;
        let next = if may_go_on {
            self.pace.turn_ended(todos.and_then(|t| t.to_go_on(tool)))
        } else {
            self.pace.open(Opened::Other);
            Next::Rest
        };
        self.go_on = next == Next::GoOn;
        self.hand(tool, todos);
        next == Next::Stalled
    }

    fn interrupt(&mut self, tool: &str, note: &TurnNote<'_>, todos: Option<&Arc<todo::Store>>) {
        self.by_link = true;
        self.forget_chats();
        self.turn_open = false;
        self.woken = false;
        self.go_on = false;
        self.pace.open(Opened::Other);
        self.stopped = if note.by_user() {
            self.until_end = true;
            Stopped::ByUser
        } else {
            Stopped::Other
        };
        note.prompt_id.clone_into(&mut self.stopped_prompt);
        self.hand(tool, todos);
    }

    fn drop_queue(&mut self, tool: &str, why: &str) {
        if !self.is_empty() {
            // FR-AMW-6: 본문은 남기지 않는다.
            infof!(
                None,
                "[inbox] 대기열을 버린다 tool={tool} n={} why={why}",
                self.left()
            );
            self.queue.clear();
            self.user.clear();
            self.unread = None;
            self.told_rooms.clear();
        }
    }
}

#[derive(Default)]
pub(crate) struct Inbox {
    todos: Option<Arc<todo::Store>>,
    m: Mutex<(u64, HashMap<String, Slot>)>,
}

impl Inbox {
    pub(crate) fn new(todos: Arc<todo::Store>) -> Self {
        Self {
            todos: Some(todos),
            ..Self::default()
        }
    }

    fn lock(&self) -> MutexGuard<'_, (u64, HashMap<String, Slot>)> {
        self.m
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// 연결로 글을 받는 에이전트가 도는 탭이면 큐에 넣는다 (FR-PSM-40). `NoTarget` 이면 부르는 쪽이 붙여넣는다.
    pub(crate) fn enqueue(&self, tool: &str, to: Queue, msg: &str) -> Enqueued {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool).filter(|s| s.by_link) else {
            return Enqueued::NoTarget;
        };
        match to {
            Queue::User => s.user.push_back(UserText {
                text: msg.to_owned(),
                chat: None,
                is_reminder: false,
            }),
            Queue::Agent => s.queue.push_back(msg.to_owned()),
        }
        s.hand(tool, self.todos.as_ref());
        if !s.is_empty() && (!s.is_linked() || s.waits_for_turn()) {
            Enqueued::Held
        } else {
            Enqueued::Queued
        }
    }

    pub(crate) fn enqueue_todo(&self, tool: &str) -> Enqueued {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool).filter(|s| s.by_link) else {
            return Enqueued::NoTarget;
        };
        s.hand(tool, self.todos.as_ref());
        if s.todo && (!s.is_linked() || s.waits_for_turn()) {
            Enqueued::Held
        } else {
            Enqueued::Queued
        }
    }

    pub(crate) fn mark_by_link(&self, tool: &str) {
        self.lock().1.entry(tool.to_owned()).or_default().by_link = true;
    }

    pub(crate) fn is_by_link(&self, tool: &str) -> bool {
        self.lock().1.get(tool).is_some_and(|s| s.by_link)
    }

    pub(crate) fn saw_prompt(&self, tool: &str, prompt: &str) {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool).filter(|s| s.queues) else {
            return;
        };
        let shown = |t: &str| agentrec::sanitize(t, agentrec::DETAIL_MAX);
        if s.flight
            .as_ref()
            .is_some_and(|f| shown(&f.text()) == shown(prompt))
        {
            let chats = s.flight.iter().flat_map(|f| &f.user);
            let chats: Vec<ChatRef> = chats.filter_map(|u| u.chat.clone()).collect();
            s.owed
                .chats
                .extend(chats.into_iter().map(|c| (c.room, c.id)));
            s.entered();
        }
    }

    pub(crate) fn answered(&self, tool: &str, room: &str) {
        let mut g = self.lock();
        if let Some(s) = g.1.get_mut(tool)
            && s.owed.answered(room)
        {
            s.drop_reminder();
        }
    }

    pub(crate) fn saw_session(&self, tool: &str, session: &str, state: &str) {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool) else {
            return;
        };
        if s.session == session || (s.queues && state == activity::IDLE) {
            return;
        }
        if !s.session.is_empty() {
            s.forget_chats();
        }
        session.clone_into(&mut s.session);
        let is_left = s
            .flight
            .as_ref()
            .is_some_and(|f| f.is_accepted && f.session != session);
        if is_left {
            s.put_back();
        }
        if is_left || s.queues {
            s.hand(tool, self.todos.as_ref());
        }
    }

    pub(crate) fn enqueue_chat(&self, tool: &str, text: &str, chat: ChatRef) -> Vec<Late> {
        let mut g = self.lock();
        let s = g.1.entry(tool.to_owned()).or_default();
        s.by_link = true;
        s.user.push_back(UserText {
            text: text.to_owned(),
            chat: Some(chat),
            is_reminder: false,
        });
        s.hand(tool, self.todos.as_ref());
        s.deferred()
    }

    pub(crate) fn set_unread(&self, tool: &str, total: i64, called: i64) {
        let mut g = self.lock();
        let s = g.1.entry(tool.to_owned()).or_default();
        s.by_link = true;
        s.unread = (total > 0).then_some(Unread { total, called });
        s.hand(tool, self.todos.as_ref());
    }

    pub(crate) fn attach_link(&self, tool: &str, name: &str) -> Linked {
        self.attach(tool, name, None)
    }

    pub(crate) fn attach_queue(&self, tool: &str, name: &str, known_session: &str) -> Linked {
        self.attach(tool, name, Some(known_session))
    }

    fn attach(&self, tool: &str, name: &str, queue_session: Option<&str>) -> Linked {
        let mut g = self.lock();
        g.0 += 1;
        let n = g.0;
        let s = g.1.entry(tool.to_owned()).or_default();
        if s.retired.iter().any(|r| r == name) {
            return Linked::Closed;
        }
        if s.link.as_ref().is_some_and(|l| l.name != name)
            && let Some(old) = s.link.take()
        {
            if let Some(tx) = old.tx {
                let _ = tx.send(None);
            }
            s.retired.push_back(old.name);
            if s.retired.len() > RETIRED_MAX {
                s.retired.pop_front();
            }
            s.lose_link();
        }
        let (tx, rx) = oneshot::channel();
        s.by_link = true;
        s.queues = queue_session.is_some();
        if let Some(known) = queue_session.filter(|_| s.session.is_empty()) {
            known.clone_into(&mut s.session);
        }
        s.link = Some(Link {
            name: name.to_owned(),
            n,
            tx: Some(tx),
        });
        s.hand(tool, self.todos.as_ref());
        Linked::Wait(n, rx)
    }

    pub(crate) fn detach_link(&self, tool: &str, n: u64) {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool) else {
            return;
        };
        if s.link.as_ref().is_none_or(|l| l.n != n) {
            return;
        }
        s.lose_link();
    }

    #[must_use]
    pub(crate) fn settle(&self, tool: &str, offer: &str, outcome: Outcome) -> Vec<Late> {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool) else {
            return Vec::new();
        };
        if s.flight.as_ref().is_none_or(|f| f.id != offer) {
            return Vec::new();
        }
        match outcome {
            Outcome::Queued => {
                if let Some(f) = s.flight.as_mut() {
                    f.is_accepted = true;
                }
            }
            Outcome::Entered => s.entered(),
            Outcome::Missed => {
                s.put_back();
                s.until_end |= s.turn_open;
            }
            Outcome::Dropped => {
                s.put_back();
                s.refused = true;
            }
        }
        s.hand(tool, self.todos.as_ref());
        s.deferred()
    }

    /// 활동 보고 하나를 본다 (FR-AMW-12·17). 턴이 끝나면 대기열을 건넨다.
    #[must_use]
    pub(crate) fn on_activity(
        &self,
        tool: &str,
        state: &str,
        note: &TurnNote<'_>,
        may_go_on: bool,
    ) -> Heard {
        let mut heard = Heard::default();
        let mut g = self.lock();
        if note.interrupted() {
            let s = g.1.entry(tool.to_owned()).or_default();
            s.interrupt(tool, note, self.todos.as_ref());
            heard.late = s.deferred();
            return heard;
        }
        if g.1
            .get(tool)
            .is_some_and(|s| s.stopped != Stopped::No && note.is_late(state, &s.stopped_prompt))
        {
            return heard;
        }
        if matches!(state, activity::WORKING | activity::WAITING) {
            // 연결이 열리기 전의 턴도 기억한다 — 열린 턴에는 에이전트의 메시지와 사용자의 채팅 글만 건넨다. 깨어난 턴이 시작됐다.
            let s = g.1.entry(tool.to_owned()).or_default();
            s.turn_open = true;
            s.ended = false;
            if let Some(f) = s.flight.as_mut().filter(|f| !f.mid) {
                f.started = true;
            }
            s.woken = false;
            s.stopped = Stopped::No;
            return heard;
        }
        match state {
            activity::DONE | activity::IDLE => {
                if let Some(s) = g.1.get_mut(tool) {
                    s.ended = false;
                    if state == activity::DONE {
                        s.count_accepted_turn();
                        heard.unanswered = s.close_chats(note.failed);
                    }
                    heard.stalled = s.end_turn(tool, self.todos.as_ref(), may_go_on);
                }
            }
            activity::ENDED => {
                let s = g.1.entry(tool.to_owned()).or_default();
                s.close_flight();
                s.forget_chats();
                *s = Slot {
                    by_link: s.by_link,
                    queue: std::mem::take(&mut s.queue),
                    user: std::mem::take(&mut s.user),
                    unread: s.unread,
                    todo: s.todo,
                    told_rooms: std::mem::take(&mut s.told_rooms),
                    link: s.link.take(),
                    flight: s.flight.take(),
                    queues: s.queues,
                    retired: std::mem::take(&mut s.retired),
                    offers: s.offers,
                    ended: true,
                    ..Slot::default()
                };
            }
            _ => {}
        }
        heard
    }

    pub(crate) fn tools(&self) -> Vec<String> {
        self.lock().1.keys().cloned().collect()
    }

    pub(crate) fn listening(&self, tool: &str) -> bool {
        let g = self.lock();
        let link = g.1.get(tool).and_then(|s| s.link.as_ref());
        link.and_then(|l| l.tx.as_ref())
            .is_some_and(|tx| !tx.is_closed())
    }

    pub(crate) fn session_ended(&self, tool: &str) -> bool {
        self.lock().1.get(tool).is_some_and(|s| s.ended)
    }

    pub(crate) fn prune(&self, live: impl Fn(&str) -> bool, why: &str) {
        let gone: Vec<String> = self.tools().into_iter().filter(|id| !live(id)).collect();
        let mut g = self.lock();
        for tool in gone {
            let Some(mut s) = g.1.remove(&tool) else {
                continue;
            };
            s.drop_queue(&tool, why);
            if let Some(tx) = s.link.and_then(|l| l.tx) {
                let _ = tx.send(None);
            }
        }
    }

    pub(crate) fn delay(&self, tool: &str) -> Delay {
        let g = self.lock();
        match g.1.get(tool).filter(|s| s.is_linked()) {
            None => Delay::Unlinked,
            Some(s) if s.waits_for_turn() => Delay::Stopped,
            Some(_) => Delay::Turn,
        }
    }

    pub(crate) fn link_state(&self, tool: &str) -> (bool, usize) {
        self.lock()
            .1
            .get(tool)
            .map_or((false, 0), |s| (s.is_linked(), s.left()))
    }

    /// 이 탭에 건넬 메시지가 남았거나, 건넨 메시지의 깨어난 턴이 아직 시작하지 않았다. 그동안 그 탭은
    /// `done`·`idle` 이 아니라 `working` 으로 보인다 (FR-AMW-17·18 · D-AMW-5). 상태는 데몬이 판정할 수
    /// 있으므로 보고를 바꾸지 않고 보이는 곳에서 덧씌운다.
    pub(crate) fn holds(&self, tool: &str) -> bool {
        self.lock().1.get(tool).is_some_and(|s| {
            s.woken
                || (s.stopped == Stopped::No && s.flight.as_ref().is_some_and(|f| f.mid))
                || (s.is_linked() && !s.waits_for_turn() && (!s.is_empty() || s.go_on))
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prune_closes_the_link_of_a_gone_tool_only() {
        let ib = Inbox::default();
        let Linked::Wait(_, mut gone) = ib.attach_link("a", "l") else {
            panic!("연결을 닫았다");
        };
        let Linked::Wait(_, mut kept) = ib.attach_link("b", "l") else {
            panic!("연결을 닫았다");
        };
        ib.prune(|id| id != "a", "시험");
        assert_eq!(gone.try_recv(), Ok(None));
        assert_eq!(ib.link_state("a"), (false, 0));
        assert_eq!(kept.try_recv(), Err(oneshot::error::TryRecvError::Empty));
        assert_eq!(ib.link_state("b"), (true, 0));
        assert_eq!(ib.enqueue("a", Queue::Agent, "m"), Enqueued::NoTarget);
    }

    // 모르는 탭의 활동 보고는 그대로 지난다.
    #[test]
    fn unknown_tool_activity_passes() {
        let ib = Inbox::default();
        let _ = ib.on_activity("t", activity::DONE, &TurnNote::default(), true);
        assert!(!ib.holds("t"));
        assert_eq!(ib.enqueue("t", Queue::Agent, "m"), Enqueued::NoTarget);
    }
}
