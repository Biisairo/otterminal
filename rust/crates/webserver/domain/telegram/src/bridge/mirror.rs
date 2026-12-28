//! 채팅 방의 거울 토픽 (ISSUE_TREE_CHAT_SRS FR-TGT-3·4·5). 채팅 상태가 바뀌면 방마다 토픽 하나와 맨 위 고정
//! 안내 글을 맞춘다. 짝은 [`TopicMap`] 에 둔다. 단추 데이터는 방 id(64자) 대신 토픽 thread id 를 싣는다 —
//! callback_data 는 64바이트가 상한이다.

use std::collections::BTreeMap;
use std::sync::Arc;
use std::sync::atomic::Ordering;

use otter_shared_chatwire as chatwire;
use otter_shared_otterlog::infof;
use serde::Deserialize;
use serde_json::{Value, json};

use super::gate::Lane;
use super::{Bridge, CALL_TIMEOUT, HTTP_BAD_REQUEST, HTTP_TOO_MANY, Item, Sent};
use crate::client::{Error, with_deadline};
use crate::config::Config;
use crate::render::{MESSAGE_MAX, cut_units, esc};
use crate::texts::Texts;
use crate::topics::Topic;

/// 토픽 이름의 상한(글자). Bot API createForumTopic 의 name 은 1~128자다.
pub(crate) const TOPIC_NAME_MAX: usize = 128;
/// 고정 글 단추의 데이터 접두. 뒤에 토픽 thread id 가 붙는다 (FR-TGT-6).
pub(crate) const JOIN_PREFIX: &str = "cj:";
pub(crate) const LEAVE_PREFIX: &str = "cl:";
/// 안내 글의 `[참가자]` 단추 (CHAT_TELEGRAM_UX_SRS FR-CTU-70).
pub(crate) const PEOPLE_PREFIX: &str = "cp:";
pub(crate) const NOTIFY_PREFIX: &str = "cn:";
/// 다른 노드 참가자 이름의 나눔 (FR-CUX-9). 웹 카탈로그 `chat.name_remote` 와 같다.
const REMOTE_SEP: &str = " › ";
/// 참가자 하나의 id 와 표시 이름 (FR-CUX-9).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatPerson {
    pub id: String,
    pub name: String,
    /// 사람 참가자인가 (CHAT_TELEGRAM_UX_SRS FR-CTU-73).
    pub human: bool,
}

/// 사람 참가자가 보는 채팅 (FR-TGT-3). 서버가 채팅 상태에서 옮긴다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatView {
    /// 사람 참가자(나).
    pub me: ChatPerson,
    pub rooms: Vec<ChatRoom>,
}

/// 사람 참가자에게 보이는 방 하나 (FR-TGT-3).
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatRoom {
    pub id: String,
    /// 보이는 이름 — 단체채팅은 방 이름, 개인채팅은 상대의 표시 이름이다.
    pub name: String,
    pub purpose: String,
    pub members: i64,
    /// 사람 참가자가 들어가 있는가.
    pub joined: bool,
    /// 이 방에서 내 알림 단계(`all`·`called`·`off`). 비면 called 다 (FR-CAL-5·7).
    pub notify: String,
    /// 방의 참가자. 부른 상대의 이름을 찾는다 (FR-TGT-7).
    pub people: Vec<ChatPerson>,
}

/// 참가자의 표시 이름 (FR-CUX-9). 원래 이름은 `<노드>/<탭>` 이다. 내 노드의 참가자는 탭 이름, 다른 노드는
/// `<노드> › <탭>` 이다. 노드는 id 의 지문(마지막 `-` 앞)으로 가른다. 웹 `chatName` 과 같은 규칙이다.
pub fn display_name(label: &str, id: &str, me: &str) -> String {
    let Some((node, tab)) = label.split_once('/') else {
        return label.to_owned();
    };
    if node_of(id) == node_of(me) {
        return tab.to_owned();
    }
    format!("{node}{REMOTE_SEP}{tab}")
}

pub(crate) fn node_of(id: &str) -> &str {
    id.rfind('-').map_or("", |i| &id[..i])
}

/// 토픽 이름. 비면 `unnamed_topic`, 길면 [`TOPIC_NAME_MAX`] 글자에서 자른다.
pub(crate) fn topic_name(name: &str, tx: &Texts) -> String {
    let n = name.trim();
    if n.is_empty() {
        return tx.unnamed_topic.to_owned();
    }
    n.chars().take(TOPIC_NAME_MAX).collect()
}

/// 토픽 안내 글 (FR-TGT-5): 이름 · 목적 · 참가자 수 · 들어가 있는지. Telegram HTML 이다.
pub(crate) fn pin_text(r: &ChatRoom, tx: &Texts) -> String {
    let mut s = format!("<b>{}</b>\n", esc(&topic_name(&r.name, tx)));
    if !r.purpose.trim().is_empty() {
        s.push_str(&esc(r.purpose.trim()));
        s.push('\n');
    }
    let state = if r.joined { tx.joined } else { tx.not_joined };
    s.push_str(&format!("{} · {state}", (tx.people_count)(r.members)));
    s
}

/// Telegram 이 토픽이 없다고 할 때의 설명 조각 (FR-TGT-11).
const TOPIC_MISSING: &[&str] = &[
    "message thread not found",
    "TOPIC_ID_INVALID",
    "TOPIC_DELETED",
];

/// 토픽이 없어졌다는 오류인가 (FR-TGT-11). 사용자가 토픽을 지웠거나 Telegram 이 치웠다.
pub(crate) fn topic_missing(e: &Error) -> bool {
    e.api().is_some_and(|a| {
        a.code == HTTP_BAD_REQUEST && TOPIC_MISSING.iter().any(|s| a.description.contains(s))
    })
}

fn pin_notify(r: &ChatRoom) -> &'static str {
    if r.joined { notify_level(r) } else { "" }
}

pub(crate) fn notify_level(r: &ChatRoom) -> &'static str {
    match r.notify.as_str() {
        chatwire::NOTIFY_ALL => chatwire::NOTIFY_ALL,
        chatwire::NOTIFY_OFF => chatwire::NOTIFY_OFF,
        _ => chatwire::NOTIFY_CALLED,
    }
}

pub(crate) fn next_notify(level: &str) -> &'static str {
    match level {
        chatwire::NOTIFY_ALL => chatwire::NOTIFY_CALLED,
        chatwire::NOTIFY_OFF => chatwire::NOTIFY_ALL,
        _ => chatwire::NOTIFY_OFF,
    }
}

pub(crate) fn notify_text(level: &str, tx: &Texts) -> String {
    (tx.notify_is)(match level {
        chatwire::NOTIFY_ALL => tx.notify_all,
        chatwire::NOTIFY_OFF => tx.notify_off,
        _ => tx.notify_called,
    })
}

/// 안내 글의 단추. 들어가 있으면 `[나가기]`, 아니면 `[들어가기]` 이고, 옆에 `[참가자]` 가 있다 (FR-TGT-5·6, FR-CTU-70). 들어가 있으면 다음 줄에 `[알림: <단계>]` 가 있다 (FR-URT-63).
pub(crate) fn pin_keyboard(thread: i64, notify: &str, tx: &Texts) -> Value {
    let joined = !notify.is_empty();
    let (text, prefix) = if joined {
        (tx.leave, LEAVE_PREFIX)
    } else {
        (tx.join, JOIN_PREFIX)
    };
    let mut rows = vec![
        json!([{"text": text, "callback_data": format!("{prefix}{thread}")},
        {"text": tx.people, "callback_data": format!("{PEOPLE_PREFIX}{thread}")}]),
    ];
    if joined {
        rows.push(
            json!([{"text": notify_text(notify, tx), "callback_data": format!("{NOTIFY_PREFIX}{thread}")}]),
        );
    }
    json!({"inline_keyboard": rows})
}

pub(crate) struct TopicFail {
    name: String,
    reason: String,
    told: bool,
}

fn fail_reason(e: &Error, tx: &Texts) -> String {
    match e.api() {
        Some(a) if a.code == HTTP_TOO_MANY => tx.reason_limit.to_owned(),
        Some(a) => a.description.clone(),
        None => tx.reason_unreached.to_owned(),
    }
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ForumTopic {
    message_thread_id: i64,
}

impl Bridge {
    /// 채팅 상태가 바뀌었다 — 거울을 맞춘다. 채팅 토픽이 꺼져 있으면 아무것도 넣지 않는다 (NFR-ITH-4).
    /// 아직 처리하지 않은 맞추기가 큐에 있으면 하나로 합친다.
    pub fn on_chat_changed(&self) {
        if !self.st.config().topics_active() {
            return;
        }
        if self.sync_queued.swap(true, Ordering::AcqRel) {
            return;
        }
        if self.chat_tx.try_send(Item::ChatSync).is_err() {
            self.sync_queued.store(false, Ordering::Release);
            infof!(None, "telegram: 사건 큐가 가득 찼다 — 토픽 맞추기를 버린다");
        }
    }

    /// 방 목록과 짝을 맞춘다 (FR-TGT-3·4·5). 방 목록을 읽지 못하면 아무것도 지우지 않는다. 읽은 보기는 글 올리기
    /// (FR-TGT-7·8)가 쓰도록 기억한다.
    pub(crate) async fn sync_topics(&self, c: &Config) {
        if !c.topics_active() {
            return;
        }
        let due = self.due_greetings();
        let host = Arc::clone(&self.host);
        let Ok(Some(view)) = tokio::task::spawn_blocking(move || host.chat_view()).await else {
            return;
        };
        let rooms = view.rooms.clone();
        *self.view.lock().unwrap_or_else(|p| p.into_inner()) = Some(view);
        for r in &rooms {
            self.sync_room(c, r).await;
        }
        for id in self.topics.rooms() {
            if rooms.iter().all(|r| r.id != id) {
                self.drop_topic(c, &id).await;
            }
        }
        self.lock()
            .topic_fails
            .retain(|id, _| rooms.iter().any(|r| r.id == *id));
        self.tell_topic_fails(c).await;
        self.greet(c, &rooms, due).await;
    }

    fn topic_failed(&self, r: &ChatRoom, e: &Error) {
        let tx = self.tx();
        let reason = fail_reason(e, tx);
        let mut g = self.lock();
        if g.topic_fails.get(&r.id).is_none_or(|f| f.reason != reason) {
            let name = topic_name(&r.name, tx);
            let fail = TopicFail {
                name,
                reason,
                told: false,
            };
            g.topic_fails.insert(r.id.clone(), fail);
        }
    }

    async fn tell_topic_fails(&self, c: &Config) {
        let tx = self.tx();
        let mut groups: BTreeMap<String, Vec<(String, String)>> = BTreeMap::new();
        for (id, f) in self.lock().topic_fails.iter().filter(|(_, f)| !f.told) {
            let names = groups.entry(f.reason.clone()).or_default();
            names.push((id.clone(), f.name.clone()));
        }
        for (reason, rooms) in groups {
            let names: Vec<&str> = rooms.iter().map(|(_, n)| n.as_str()).collect();
            let text = cut_units(
                &(tx.topic_failed)(&names.join(", "), &reason),
                MESSAGE_MAX / 2,
                tx,
            );
            let p = json!({"chat_id": c.user_id, "text": text});
            if let Err(e) = self.call_in(c, Lane::Chat, "sendMessage", &p).await {
                infof!(None, "telegram: 토픽 실패를 알리지 못했다: {e}");
                continue;
            }
            let mut g = self.lock();
            for (id, _) in &rooms {
                if let Some(f) = g.topic_fails.get_mut(id) {
                    f.told = true;
                }
            }
        }
    }

    async fn sync_room(&self, c: &Config, r: &ChatRoom) {
        let tx = self.tx();
        let name = topic_name(&r.name, tx);
        let text = pin_text(r, tx);
        let notify = pin_notify(r);
        let Some(mut t) = self.topics.get(&r.id) else {
            self.open_topic(c, r, name, text).await;
            return;
        };
        let mut dirty = false;
        if t.name != name {
            let p = json!({"chat_id": c.user_id, "message_thread_id": t.thread_id, "name": name});
            match self.call_in(c, Lane::Chat, "editForumTopic", &p).await {
                Ok(()) => {
                    t.name = name;
                    dirty = true;
                }
                Err(e) if topic_missing(&e) => return self.reopen_topic(c, r, &e).await,
                Err(e) => infof!(None, "telegram: editForumTopic 실패: {e}"),
            }
        }
        if t.pin_id == 0 {
            if let Some(id) = self.post_pin(c, t.thread_id, notify, &text).await {
                t.pin_id = id;
                t.pin_text = text;
                t.pin_notify = notify.to_owned();
                dirty = true;
            }
        } else if t.pin_text != text || t.pin_notify != notify {
            let p = json!({"chat_id": c.user_id, "message_id": t.pin_id, "text": text,
                "parse_mode": "HTML", "reply_markup": pin_keyboard(t.thread_id, notify, tx)});
            match self.call_in(c, Lane::Chat, "editMessageText", &p).await {
                Ok(()) => {
                    t.pin_text = text;
                    t.pin_notify = notify.to_owned();
                    dirty = true;
                }
                Err(e) if topic_missing(&e) => return self.reopen_topic(c, r, &e).await,
                Err(e) => infof!(None, "telegram: editMessageText 실패: {e}"),
            }
        }
        if dirty {
            let _ = self.topics.set(&r.id, t);
        }
    }

    /// 토픽이 없어졌다 — 짝을 지우고 다시 만든다 (FR-TGT-11). 방에는 아무 영향이 없다.
    pub(super) async fn reopen_topic(&self, c: &Config, r: &ChatRoom, e: &Error) {
        infof!(None, "telegram: 토픽이 없어져 다시 만든다: {e}");
        let tx = self.tx();
        if self.forget_topic(&r.id).is_ok() {
            self.open_topic(c, r, topic_name(&r.name, tx), pin_text(r, tx))
                .await;
        }
    }

    /// 짝이 없는 방의 토픽과 고정 글을 만든다. 고정 글을 못 올리면 다음 맞추기에서 다시 올린다.
    async fn open_topic(&self, c: &Config, r: &ChatRoom, name: String, text: String) {
        let notify = pin_notify(r);
        let p = json!({"chat_id": c.user_id, "name": name});
        if self.enter(c, Lane::Chat).await.is_err() {
            return;
        }
        let cl = self.client(c);
        let res = with_deadline(
            "createForumTopic",
            CALL_TIMEOUT,
            cl.call::<Option<ForumTopic>>("createForumTopic", Some(&p)),
        )
        .await;
        let thread = match self.heed_limit(res) {
            Ok(Some(t)) if t.message_thread_id != 0 => t.message_thread_id,
            Ok(_) => return,
            Err(e) => {
                infof!(None, "telegram: 토픽을 만들지 못했다: {e}");
                self.topic_failed(r, &e);
                return;
            }
        };
        self.lock().topic_fails.remove(&r.id);
        let mut t = Topic {
            thread_id: thread,
            name,
            ..Topic::default()
        };
        if let Some(id) = self.post_pin(c, thread, notify, &text).await {
            t.pin_id = id;
            t.pin_text = text;
            t.pin_notify = notify.to_owned();
        }
        let _ = self.topics.set(&r.id, t);
    }

    /// 안내 글을 올린다. 고정하지 않는다 (CHAT_TELEGRAM_UX_SRS FR-CTU-40). 올린 글의 id 를 돌려준다.
    async fn post_pin(&self, c: &Config, thread: i64, notify: &str, text: &str) -> Option<i64> {
        let p = json!({"chat_id": c.user_id, "message_thread_id": thread, "text": text,
            "parse_mode": "HTML", "reply_markup": pin_keyboard(thread, notify, self.tx()),
            "disable_notification": true});
        self.enter(c, Lane::Chat).await.ok()?;
        let cl = self.client(c);
        let res = with_deadline(
            "sendMessage",
            CALL_TIMEOUT,
            cl.call::<Option<Sent>>("sendMessage", Some(&p)),
        )
        .await;
        let id = match self.heed_limit(res) {
            Ok(Some(s)) if s.message_id != 0 => s.message_id,
            Ok(_) => return None,
            Err(e) => {
                infof!(None, "telegram: 토픽 안내 글을 올리지 못했다: {e}");
                return None;
            }
        };
        Some(id)
    }

    pub(super) fn forget_topic(&self, room: &str) -> std::io::Result<()> {
        self.posts.forget(room);
        self.topics.remove(room)
    }

    /// 방이 사라진 토픽을 지운다 (FR-TGT-3·4). Telegram 이 거절하면(이미 없음 등) 짝도 지운다. 닿지 못하면 짝을
    /// 남겨 다음 맞추기에서 다시 지운다.
    async fn drop_topic(&self, c: &Config, room: &str) {
        let Some(t) = self.topics.get(room) else {
            return;
        };
        let p = json!({"chat_id": c.user_id, "message_thread_id": t.thread_id});
        match self.call_in(c, Lane::Chat, "deleteForumTopic", &p).await {
            Ok(()) => {}
            Err(e) if e.api().is_some() => {
                infof!(
                    None,
                    "telegram: 토픽 지우기를 거절당했다 — 짝만 지운다: {e}"
                );
            }
            Err(e) => {
                infof!(None, "telegram: 토픽을 지우지 못했다: {e}");
                return;
            }
        }
        let _ = self.forget_topic(room);
    }
}

#[cfg(test)]
mod tests;
