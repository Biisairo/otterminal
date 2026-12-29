//! 일반 대화의 메뉴 (CHAT_TELEGRAM_UX_SRS 묶음 T). 안내 글에 붙은 `방 만들기`·`접속자`·`알림 종류` 단추, 방 이름·목적 묻기,
//! 접속자 목록의 개인채팅 단추다. `알림 종류` 밖은 채팅 토픽이 켜져 있을 때만 있다 (FR-CTU-20 · FR-TCN-20). 허용 계정 판정은 부르는 쪽이 한다.

use std::collections::HashMap;
use std::sync::Arc;

use otter_shared_activity as activity;
use otter_shared_chatwire as chatwire;
use otter_shared_otterlog::infof;
use otter_shared_termtext as termtext;
use serde_json::{Value, json};
use time::{Duration as TimeDuration, OffsetDateTime};

use super::Bridge;
use super::home::home_key;
use super::kinds::kinds_key;
use crate::client::{CallbackQuery, Message};
use crate::config::Config;
use crate::render::{PLACE_SEP, esc};
use crate::texts::{Lang, Texts};

pub(crate) const SKIP_DATA: &str = "menu:skip";
const CREATE_DATA: &str = "menu:create";
const WHO_DATA: &str = "menu:who";
const DIRECT_PREFIX: &str = "dc:";
/// 방 만들기의 물음에 답을 기다리는 시간 (FR-CTU-24).
pub(crate) const MENU_PENDING_TTL: TimeDuration = TimeDuration::minutes(10);
/// 접속자 목록에 다는 개인채팅 단추의 상한 (FR-CTU-25).
pub(crate) const MENU_WHO_MAX: usize = 50;

/// 접속한 참가자 하나 (FR-CTU-25). 서버가 채팅 상태에서 옮긴다. name 은 표시 이름(FR-CUX-9), node 는 노드 이름이다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatOnline {
    pub id: String,
    pub name: String,
    pub node: String,
    pub human: bool,
    pub tool: String,
    pub window: String,
    pub state: String,
    pub failed: bool,
}

enum Step {
    Name,
    Purpose(String),
}

/// 진행 중인 입력과 마지막으로 보낸 접속자 목록.
#[derive(Default)]
pub(crate) struct Menu {
    pending: Option<(Step, OffsetDateTime)>,
    who: Vec<ChatOnline>,
    generation: u32,
}

impl Menu {
    /// 진행 중인 입력을 꺼낸다. 시간이 지났으면 버린다 (FR-CTU-24).
    fn take_live(&mut self, now: OffsetDateTime) -> Option<Step> {
        let (step, at) = self.pending.take()?;
        (now - at <= MENU_PENDING_TTL).then_some(step)
    }

    pub(super) fn stop_input(&mut self) {
        self.pending = None;
    }

    #[cfg(test)]
    pub(crate) fn age_pending(&mut self, by: TimeDuration) {
        if let Some((_, at)) = &mut self.pending {
            *at -= by;
        }
    }
}

/// 안내 글에 붙이는 단추 (FR-CTU-21).
pub(crate) fn menu_keyboard(tx: &Texts, homes: bool) -> Value {
    let mut last = vec![kinds_key(tx)];
    if homes {
        last.insert(0, home_key(tx));
    }
    json!({"inline_keyboard": [[
        {"text": tx.menu_create, "callback_data": CREATE_DATA},
        {"text": tx.menu_who, "callback_data": WHO_DATA}], last]})
}

/// 접속자 목록의 차례: 내 노드의 에이전트, 내 노드의 사람, 다른 노드(이름 차례)다. 다른 노드 안에서는 사람 먼저·이름
/// 차례다 (FR-TCN-10). 내 노드의 에이전트는 이름이 겹치면 창 이름을 붙인다 (FR-TCN-11).
fn who_order(list: Vec<ChatOnline>, me: &str) -> Vec<ChatOnline> {
    let my_node = list
        .iter()
        .find(|p| p.id == me)
        .map(|p| p.node.clone())
        .unwrap_or_default();
    let mut people: Vec<ChatOnline> = list.into_iter().filter(|p| p.id != me).collect();
    let is_mine = |p: &ChatOnline| p.node == my_node && !p.human;
    let mut names: HashMap<String, usize> = HashMap::new();
    for p in people.iter().filter(|p| is_mine(p)) {
        *names.entry(p.name.clone()).or_default() += 1;
    }
    for p in people.iter_mut().filter(|p| is_mine(p)) {
        if names[&p.name] > 1 && !p.window.is_empty() {
            p.name = format!("{}{PLACE_SEP}{}", p.window, p.name);
        }
    }
    people.sort_by(|a, b| {
        (a.node != my_node)
            .cmp(&(b.node != my_node))
            .then_with(|| a.node.cmp(&b.node))
            .then_with(|| {
                if a.node == my_node {
                    a.human.cmp(&b.human)
                } else {
                    b.human.cmp(&a.human)
                }
            })
            .then_with(|| a.name.cmp(&b.name))
    });
    people
}

fn line_problem(text: &str, max: usize, tx: &Texts) -> Option<String> {
    if text.chars().any(termtext::hidden) {
        return Some(tx.line_hidden.to_owned());
    }
    (text.len() > max).then(|| (tx.line_long)(max))
}

fn name_problem(name: &str, tx: &Texts) -> Option<String> {
    if name.is_empty() {
        return Some(tx.name_empty.to_owned());
    }
    line_problem(name, chatwire::MAX_NAME, tx)
}

fn create_problem(code: &str, tx: &Texts) -> &'static str {
    match code {
        chatwire::CODE_BAD_REQUEST => tx.create_full,
        chatwire::CODE_DAEMON_UNAVAILABLE => tx.create_not_ready,
        _ => tx.create_retry,
    }
}

fn skip_keyboard(tx: &Texts) -> Value {
    json!({"inline_keyboard": [[{"text": tx.skip, "callback_data": SKIP_DATA}]]})
}

pub(super) fn pressed(text: &str, label: fn(&Texts) -> &'static str) -> bool {
    [Lang::Ko, Lang::En]
        .iter()
        .any(|l| label(l.texts()) == text)
}

pub(super) fn state_word(state: &str, failed: bool, tx: &Texts) -> Option<&'static str> {
    if failed {
        return Some(tx.state_failed);
    }
    match state {
        activity::WORKING => Some(tx.state_working),
        activity::WAITING => Some(tx.state_waiting),
        activity::DONE => Some(tx.state_done),
        activity::IDLE => Some(tx.state_idle),
        _ => None,
    }
}

fn with_state(text: String, p: &ChatOnline, tx: &Texts) -> String {
    match state_word(&p.state, p.failed, tx) {
        Some(state) => format!("{text} · {state}"),
        None => text,
    }
}

fn who_text(people: &[ChatOnline], tx: &Texts) -> String {
    let mut out = format!("<b>{}</b>\n{}", esc(tx.menu_who), esc(tx.who_hint));
    let mut node: Option<&str> = None;
    for p in people {
        if node != Some(p.node.as_str()) {
            out.push_str(&format!("\n\n<b>{}</b>", esc(&p.node)));
            node = Some(p.node.as_str());
        }
        let kind = if p.human { tx.human } else { tx.agent };
        let row = format!("\n• {} · {kind}", esc(&p.name));
        out.push_str(&with_state(row, p, tx));
    }
    out
}

impl Bridge {
    /// 일반 대화의 글 (FR-CTU-21~25). 이 묶음의 글이 아니면(토픽이 꺼졌거나 토픽 안의 글) false 다.
    pub(crate) async fn menu_message(&self, c: &Config, m: &Message) -> bool {
        if !c.topics_active() || m.message_thread_id != 0 {
            return false;
        }
        let text = m.text.trim();
        let now = (self.now)();
        if pressed(text, |tx| tx.menu_create) {
            self.ask_room_name(c).await;
            return true;
        }
        if pressed(text, |tx| tx.menu_who) {
            self.who(c).await;
            return true;
        }
        let step = self.lock().menu.take_live(now);
        match step {
            Some(Step::Name) => {
                let tx = self.tx();
                if let Some(why) = name_problem(text, tx) {
                    self.lock().menu.pending = Some((Step::Name, now));
                    let ask = format!("{why}\n{}", tx.ask_name);
                    self.menu_send(c, &ask, json!({"force_reply": true}), false)
                        .await;
                    return true;
                }
                self.lock().menu.pending = Some((Step::Purpose(text.to_owned()), now));
                self.menu_send(c, tx.ask_purpose, skip_keyboard(tx), false)
                    .await;
            }
            Some(Step::Purpose(name)) => {
                let tx = self.tx();
                if let Some(why) = line_problem(text, chatwire::MAX_PURPOSE, tx) {
                    self.lock().menu.pending = Some((Step::Purpose(name), now));
                    let ask = format!("{why}\n{}", tx.ask_purpose);
                    self.menu_send(c, &ask, skip_keyboard(tx), false).await;
                    return true;
                }
                self.create_room(c, &name, text).await;
            }
            None => {
                let keys = menu_keyboard(self.tx(), c.homes_active());
                self.menu_send(c, self.tx().menu_text, keys, false).await
            }
        }
        true
    }

    /// 메뉴와 `[건너뛰기]`, 개인채팅 단추 (FR-CTU-21·22·26). 이 묶음의 단추가 아니면 false 다.
    pub(crate) async fn menu_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        if !c.topics_active() {
            return false;
        }
        if q.data == CREATE_DATA {
            self.answer(c, &q.id, self.tx().menu_create).await;
            self.ask_room_name(c).await;
            return true;
        }
        if q.data == WHO_DATA {
            self.answer(c, &q.id, self.tx().menu_who).await;
            self.who(c).await;
            return true;
        }
        if q.data == SKIP_DATA {
            let step = self.lock().menu.take_live((self.now)());
            match step {
                Some(Step::Purpose(name)) => {
                    self.answer(c, &q.id, self.tx().skip).await;
                    self.create_room(c, &name, "").await;
                }
                other => {
                    if let Some(s @ Step::Name) = other {
                        self.lock().menu.pending = Some((s, (self.now)()));
                    }
                    self.answer(c, &q.id, self.tx().menu_expired).await;
                }
            }
            return true;
        }
        let Some(rest) = q.data.strip_prefix(DIRECT_PREFIX) else {
            return false;
        };
        let target = rest
            .split_once(':')
            .and_then(|(g, i)| Some((g.parse::<u32>().ok()?, i.parse::<usize>().ok()?)))
            .and_then(|(g, i)| {
                let st = self.lock();
                if st.menu.generation == g {
                    st.menu.who.get(i).cloned()
                } else {
                    None
                }
            });
        let Some(peer) = target else {
            self.answer(c, &q.id, self.tx().who_stale).await;
            return true;
        };
        let text = match self.open_direct(&peer).await {
            Ok(()) => self.tx().direct_opened,
            Err(_) => self.tx().direct_failed,
        };
        self.answer(c, &q.id, text).await;
        true
    }

    async fn ask_room_name(&self, c: &Config) {
        self.lock().menu.pending = Some((Step::Name, (self.now)()));
        self.menu_send(c, self.tx().ask_name, json!({"force_reply": true}), false)
            .await;
    }

    async fn who(&self, c: &Config) {
        self.lock().menu.stop_input();
        let host = Arc::clone(&self.host);
        let read =
            tokio::task::spawn_blocking(move || (host.chat_online(), host.chat_view())).await;
        let Ok((Some(list), view)) = read else {
            self.menu_send(c, self.tx().who_failed, Value::Null, false)
                .await;
            return;
        };
        let me = view.map(|v| v.me.id).unwrap_or_default();
        let people = who_order(list, &me);
        if people.is_empty() {
            self.menu_send(c, self.tx().who_empty, Value::Null, false)
                .await;
            return;
        }
        let shown: Vec<&ChatOnline> = people.iter().take(MENU_WHO_MAX).collect();
        let generation = {
            let mut st = self.lock();
            st.menu.generation = st.menu.generation.wrapping_add(1);
            st.menu.who = shown.iter().map(|p| (*p).clone()).collect();
            st.menu.generation
        };
        let rows: Vec<Value> = shown
            .iter()
            .enumerate()
            .map(|(i, p)| {
                json!([{"text": with_state(p.name.clone(), p, self.tx()),
                    "callback_data": format!("{DIRECT_PREFIX}{generation}:{i}")}])
            })
            .collect();
        self.menu_send(
            c,
            &who_text(&people, self.tx()),
            json!({"inline_keyboard": rows}),
            true,
        )
        .await;
    }

    async fn create_room(&self, c: &Config, name: &str, purpose: &str) {
        let host = Arc::clone(&self.host);
        let (n, p) = (name.to_owned(), purpose.to_owned());
        let res = tokio::task::spawn_blocking(move || host.chat_create(&n, &p)).await;
        let text = match res {
            Ok(Ok(())) => {
                self.on_chat_changed();
                (self.tx().room_created)(name)
            }
            Ok(Err(e)) => {
                infof!(None, "telegram: 방을 만들지 못했다: {e}");
                let tx = self.tx();
                format!("{} {}", tx.create_failed, create_problem(&e, tx))
            }
            Err(_) => self.tx().create_failed.to_owned(),
        };
        self.menu_send(c, &text, Value::Null, false).await;
    }

    /// 일반 대화로 보낸다. markup 이 Null 이면 달지 않는다.
    pub(crate) async fn menu_send(&self, c: &Config, text: &str, markup: Value, html: bool) {
        let mut p = json!({"chat_id": c.user_id, "text": text});
        if !markup.is_null() {
            p["reply_markup"] = markup;
        }
        if html {
            p["parse_mode"] = json!("HTML");
        }
        let _ = self.call(c, "sendMessage", &p).await;
    }
}

#[cfg(test)]
mod tests;
