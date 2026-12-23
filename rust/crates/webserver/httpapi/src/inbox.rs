//! 에이전트 메시지의 전달 대기열이다 (AGENT_MSG_REWAKE_SRS 묶음 Q·H·S).
//!
//! claude 에게 가는 에이전트 메시지는 입력창에 넣지 않고 이 대기열에 둔다. 깨움 훅
//! (`otterctl chat-wait`)이 `GET /api/tools/inbox/wait` 로 열어 둔 대기에, 그 탭이 일하는 중이
//! 아닐 때만 건넨다 — 일하는 중에 건네면 claude 는 그것을 지시가 아닌 알림으로 받아 무시한다
//! (§2.3b). 메모리에만 둔다 (NFR-AMW-3).

use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::{Mutex, MutexGuard};

use otter_shared_activity as activity;
use otter_shared_otterlog::infof;
use otter_shared_toolhub::TurnNote;
use tokio::sync::oneshot;

/// 훅 대기에 건넬 메시지 묶음이다. 온 순서다.
pub(crate) type Batch = Vec<String>;

/// 훅 대기를 열었을 때의 결말이다.
pub(crate) enum Attach {
    /// 곧바로 답한다. 비어 있을 수 있다(`now`).
    Ready(Batch),
    /// 건넬 것이 생길 때까지 기다린다. 앞의 것은 대기 번호다 — 끊기면 `detach` 에 넘긴다.
    Wait(u64, oneshot::Receiver<Batch>),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Enqueued {
    NoTarget,
    Queued,
    Held,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum WaitMode {
    Now,
    Hold,
    Release,
}

#[derive(Clone, Copy, Default, PartialEq, Eq)]
enum Stopped {
    #[default]
    No,
    ByUser,
    Other,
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

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ChatRef {
    pub(crate) room: String,
    pub(crate) id: String,
}

struct UserText {
    text: String,
    chat: Option<ChatRef>,
}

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

struct Flight {
    id: String,
    user: Vec<UserText>,
    agent: Vec<String>,
    unread: Option<Unread>,
    started: bool,
}

impl Flight {
    fn text(&self) -> String {
        self.user
            .iter()
            .map(|u| u.text.clone())
            .chain(self.agent.iter().cloned())
            .chain(self.unread.map(Unread::text))
            .collect::<Vec<_>>()
            .join(BETWEEN)
    }
}

const RETIRED_MAX: usize = 8;
const BETWEEN: &str = "\n\n";

struct Waiter {
    n: u64,
    tx: oneshot::Sender<Batch>,
    release: bool,
}

#[derive(Default)]
struct Slot {
    /// 훅 대기가 알린 세션이다. 바뀌면 대기열을 버린다 (FR-AMW-5).
    session: String,
    /// 이 세션에서 훅 대기가 한 번이라도 열렸다 — 깨움 대상이다 (FR-AMW-1).
    hooked: bool,
    /// 활동 보고로 본 턴이 열려 있다(`working`·`waiting`). 열려 있으면 건네지 않는다 (FR-AMW-12).
    turn_open: bool,
    /// 메시지를 건넸고, 깨어난 턴이 아직 `working` 을 보고하지 않았다 (FR-AMW-18).
    woken: bool,
    queue: VecDeque<String>,
    user: VecDeque<UserText>,
    unread: Option<Unread>,
    told_rooms: HashSet<String>,
    link: Option<Link>,
    retired: VecDeque<String>,
    flight: Option<Flight>,
    offers: u64,
    refused: bool,
    ended: bool,
    waiter: Option<Waiter>,
    stopped: Stopped,
    stopped_prompt: String,
}

impl Slot {
    fn may_deliver(&self) -> bool {
        !self.turn_open
            && !self.ended
            && !self.refused
            && self.flight.is_none()
            && self.stopped != Stopped::ByUser
    }

    fn is_empty(&self) -> bool {
        self.queue.is_empty() && self.user.is_empty() && self.unread.is_none()
    }

    fn left(&self) -> usize {
        self.user.len() + self.queue.len() + usize::from(self.unread.is_some())
    }

    fn deferred(&mut self) -> Vec<ChatRef> {
        if !self.refused && self.stopped != Stopped::ByUser {
            return Vec::new();
        }
        let told = &mut self.told_rooms;
        self.user
            .iter()
            .filter_map(|u| u.chat.as_ref())
            .filter(|c| told.insert(c.room.clone()))
            .cloned()
            .collect()
    }

    fn entered(&mut self) {
        if self.flight.take().is_some_and(|f| !f.user.is_empty()) {
            self.told_rooms.clear();
        }
    }

    fn waits_for_turn(&self) -> bool {
        self.refused || self.stopped != Stopped::No
    }

    fn hand(&mut self, tool: &str) {
        if !self.may_deliver() || self.is_empty() {
            return;
        }
        let Some(tx) = self.link.as_mut().and_then(|l| l.tx.take()) else {
            return;
        };
        self.offers += 1;
        let mut f = Flight {
            id: self.offers.to_string(),
            user: std::mem::take(&mut self.user).into(),
            agent: Vec::new(),
            unread: None,
            started: false,
        };
        let from = if f.user.is_empty() {
            f.agent = std::mem::take(&mut self.queue).into();
            f.unread = self.unread.take();
            Queue::Agent
        } else {
            Queue::User
        };
        infof!(
            None,
            "[inbox] 건넨다 tool={tool} from={from:?} n={}",
            f.user.len() + f.agent.len() + usize::from(f.unread.is_some())
        );
        let sent = tx.send(Some(Offer {
            id: f.id.clone(),
            text: f.text(),
            as_user: from == Queue::User,
        }));
        self.flight = Some(f);
        self.woken = true;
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
        self.unread = self.unread.or(f.unread);
        self.woken = false;
    }

    fn lose_link(&mut self) {
        self.link = None;
        if self.flight.as_ref().is_some_and(|f| f.started) {
            self.entered();
        } else {
            self.put_back();
        }
    }

    fn end_turn(&mut self, tool: &str) {
        self.turn_open = false;
        self.stopped = Stopped::No;
        self.refused = false;
        self.hand(tool);
        self.flush();
        if let Some(w) = self.waiter.take_if(|w| w.release) {
            let _ = w.tx.send(Batch::new());
        }
    }

    fn interrupt(&mut self, tool: &str, note: &TurnNote<'_>) {
        self.hooked = true;
        self.turn_open = false;
        self.woken = false;
        self.stopped = if note.by_user() {
            Stopped::ByUser
        } else {
            Stopped::Other
        };
        note.prompt_id.clone_into(&mut self.stopped_prompt);
        self.hand(tool);
        self.flush();
    }

    /// 건넬 수 있으면 건넨다. 받는 쪽이 이미 사라졌으면 메시지를 되돌린다.
    fn flush(&mut self) {
        if self.link.is_some() || !self.may_deliver() || self.queue.is_empty() {
            return;
        }
        let Some(w) = self.waiter.take() else {
            return;
        };
        let batch: Batch = self.queue.drain(..).collect();
        match w.tx.send(batch) {
            Ok(()) => self.woken = true,
            Err(back) => self.queue.extend(back),
        }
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
    m: Mutex<(u64, HashMap<String, Slot>)>,
}

impl Inbox {
    fn lock(&self) -> MutexGuard<'_, (u64, HashMap<String, Slot>)> {
        self.m
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    /// 깨움 대상이면 대기열에 넣는다 (FR-AMW-1·2·4). `NoTarget` 이면 부르는 쪽이 붙여넣는다.
    pub(crate) fn enqueue(&self, tool: &str, to: Queue, msg: &str) -> Enqueued {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool).filter(|s| s.hooked) else {
            return Enqueued::NoTarget;
        };
        match to {
            Queue::User => s.user.push_back(UserText {
                text: msg.to_owned(),
                chat: None,
            }),
            Queue::Agent => s.queue.push_back(msg.to_owned()),
        }
        s.hand(tool);
        s.flush();
        if s.waits_for_turn() && !s.is_empty() {
            Enqueued::Held
        } else {
            Enqueued::Queued
        }
    }

    pub(crate) fn enqueue_chat(&self, tool: &str, text: &str, chat: ChatRef) -> Vec<ChatRef> {
        let mut g = self.lock();
        let s = g.1.entry(tool.to_owned()).or_default();
        s.hooked = true;
        s.user.push_back(UserText {
            text: text.to_owned(),
            chat: Some(chat),
        });
        s.hand(tool);
        s.deferred()
    }

    pub(crate) fn set_unread(&self, tool: &str, total: i64, called: i64) {
        let mut g = self.lock();
        let s = g.1.entry(tool.to_owned()).or_default();
        s.hooked = true;
        s.unread = (total > 0).then_some(Unread { total, called });
        s.hand(tool);
    }

    pub(crate) fn attach_link(&self, tool: &str, name: &str) -> Linked {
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
        s.hooked = true;
        s.link = Some(Link {
            name: name.to_owned(),
            n,
            tx: Some(tx),
        });
        s.hand(tool);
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
        if s.ended {
            g.1.remove(tool);
        }
    }

    #[must_use]
    pub(crate) fn settle(&self, tool: &str, offer: &str, entered: bool) -> Vec<ChatRef> {
        let mut g = self.lock();
        let Some(s) = g.1.get_mut(tool) else {
            return Vec::new();
        };
        if s.flight.as_ref().is_none_or(|f| f.id != offer) {
            return Vec::new();
        }
        if entered {
            s.entered();
        } else {
            s.put_back();
            s.refused = true;
        }
        s.hand(tool);
        s.deferred()
    }

    /// 훅 대기를 연다 (FR-AMW-12·25). 앞의 대기는 빈 답으로 끝난다. `Now` 면 기다리지 않는다.
    pub(crate) fn attach(&self, tool: &str, session: &str, mode: WaitMode) -> Attach {
        let mut g = self.lock();
        g.0 += 1;
        let n = g.0;
        let s = g.1.entry(tool.to_owned()).or_default();
        if !session.is_empty() && s.session != session {
            if !s.session.is_empty() {
                s.drop_queue(tool, "새 세션");
            }
            s.session = session.to_owned();
        }
        s.hooked = true;
        s.waiter = None;
        if s.may_deliver() && !s.queue.is_empty() {
            s.woken = true;
            return Attach::Ready(s.queue.drain(..).collect());
        }
        let release = mode == WaitMode::Release;
        if mode == WaitMode::Now || (release && s.may_deliver()) {
            return Attach::Ready(Batch::new());
        }
        let (tx, rx) = oneshot::channel();
        s.waiter = Some(Waiter { n, tx, release });
        Attach::Wait(n, rx)
    }

    /// 끊긴 훅 대기를 거둔다. 그 사이에 새 대기가 섰으면 건드리지 않는다.
    pub(crate) fn detach(&self, tool: &str, n: u64) {
        let mut g = self.lock();
        if let Some(s) = g.1.get_mut(tool)
            && s.waiter.as_ref().is_some_and(|w| w.n == n)
        {
            s.waiter = None;
        }
    }

    /// 활동 보고 하나를 본다 (FR-AMW-12·17). 턴이 끝나면 대기열을 건넨다.
    #[must_use]
    pub(crate) fn on_activity(&self, tool: &str, state: &str, note: &TurnNote<'_>) -> Vec<ChatRef> {
        let mut g = self.lock();
        if note.interrupted() {
            let s = g.1.entry(tool.to_owned()).or_default();
            s.interrupt(tool, note);
            return s.deferred();
        }
        if g.1
            .get(tool)
            .is_some_and(|s| s.stopped != Stopped::No && note.is_late(state, &s.stopped_prompt))
        {
            return Vec::new();
        }
        if matches!(state, activity::WORKING | activity::WAITING) {
            // 훅 대기가 열리기 전의 턴도 기억한다 — 열린 턴에는 건네지 않는다. 깨어난 턴이 시작됐다.
            let s = g.1.entry(tool.to_owned()).or_default();
            s.turn_open = true;
            s.ended = false;
            if let Some(f) = s.flight.as_mut() {
                f.started = true;
            }
            s.woken = false;
            s.stopped = Stopped::No;
            return Vec::new();
        }
        match state {
            activity::DONE | activity::IDLE => {
                if let Some(s) = g.1.get_mut(tool) {
                    s.ended = false;
                    s.end_turn(tool);
                }
            }
            activity::ENDED => {
                if let Some(mut s) = g.1.remove(tool) {
                    s.drop_queue(tool, "세션 끝");
                    if s.link.is_some() {
                        g.1.insert(
                            tool.to_owned(),
                            Slot {
                                hooked: true,
                                link: s.link,
                                retired: s.retired,
                                offers: s.offers,
                                ended: true,
                                ..Slot::default()
                            },
                        );
                    }
                }
            }
            _ => {}
        }
        Vec::new()
    }

    pub(crate) fn link_state(&self, tool: &str) -> (bool, usize) {
        self.lock()
            .1
            .get(tool)
            .map_or((false, 0), |s| (s.link.is_some(), s.left()))
    }

    pub(crate) fn held(&self, tool: &str) -> bool {
        self.lock()
            .1
            .get(tool)
            .is_some_and(|s| s.stopped == Stopped::ByUser)
    }

    /// 이 탭에 건넬 메시지가 남았거나, 건넨 메시지의 깨어난 턴이 아직 시작하지 않았다. 그동안 그 탭은
    /// `done`·`idle` 이 아니라 `working` 으로 보인다 (FR-AMW-17·18 · D-AMW-5). 상태는 데몬이 판정할 수
    /// 있으므로 보고를 바꾸지 않고 보이는 곳에서 덧씌운다.
    pub(crate) fn holds(&self, tool: &str) -> bool {
        self.lock().1.get(tool).is_some_and(|s| {
            let due = !s.queue.is_empty() || (s.link.is_some() && !s.is_empty());
            s.woken || (!s.waits_for_turn() && due)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // 받는 쪽이 사라진 대기에 건네면 메시지를 되돌리고, 다음 대기가 받는다.
    #[test]
    fn flush_to_dropped_waiter_requeues() {
        let ib = Inbox::default();
        let Attach::Wait(_, rx) = ib.attach("t", "s", WaitMode::Hold) else {
            panic!("기다려야 한다");
        };
        drop(rx);
        assert_eq!(ib.enqueue("t", Queue::Agent, "m"), Enqueued::Queued);
        let Attach::Ready(b) = ib.attach("t", "s", WaitMode::Now) else {
            panic!("곧바로 답해야 한다");
        };
        assert_eq!(b, vec!["m".to_owned()]);
    }

    // 끊긴 대기를 거둘 때 그 사이에 선 새 대기는 건드리지 않는다.
    #[test]
    fn detach_keeps_newer_waiter() {
        let ib = Inbox::default();
        let Attach::Wait(old, _rx1) = ib.attach("t", "s", WaitMode::Hold) else {
            panic!();
        };
        let Attach::Wait(_, mut rx2) = ib.attach("t", "s", WaitMode::Hold) else {
            panic!();
        };
        ib.detach("t", old);
        assert_eq!(ib.enqueue("t", Queue::Agent, "m"), Enqueued::Queued);
        assert_eq!(rx2.try_recv().unwrap(), vec!["m".to_owned()]);
    }

    // 모르는 탭의 활동 보고는 그대로 지난다.
    #[test]
    fn unknown_tool_activity_passes() {
        let ib = Inbox::default();
        let _ = ib.on_activity("t", activity::DONE, &TurnNote::default());
        assert!(!ib.holds("t"));
        assert_eq!(ib.enqueue("t", Queue::Agent, "m"), Enqueued::NoTarget);
    }
}
