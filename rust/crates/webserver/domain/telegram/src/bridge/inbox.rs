//! 거울 토픽에서 받기 (ISSUE_TREE_CHAT_SRS FR-TGT-6·9·10). 고정 글의 단추는 사람 참가자의 join·leave 이고, 토픽에
//! 쓴 글은 그 방에 사람 글로 오른다. 허용 계정의 것만 받는다 — 판정은 부르는 쪽(on_message·on_callback)이 한다.

use std::sync::Arc;

use otter_shared_otterlog::infof;
use serde_json::json;

use super::image::{IMAGE_TYPE_REPLY, foreign_file, has_media};
use super::mirror::{
    ChatPerson, ChatRoom, ChatView, JOIN_PREFIX, LEAVE_PREFIX, PEOPLE_PREFIX, PEOPLE_TEXT, node_of,
};
use super::{Bridge, UNSUPPORTED_BUTTON};
use crate::client::{CallbackQuery, Message};
use crate::config::Config;
use crate::posts::POSTS_MAX;
use crate::render::esc;

pub(crate) const JOINED_ANSWER: &str = "들어갔습니다";
pub(crate) const LEFT_ANSWER: &str = "나갔습니다";
pub(crate) const BUTTON_FAILED: &str = "처리하지 못했습니다";
pub(crate) const UNSUPPORTED_REPLY: &str = "글과 이미지만 보낼 수 있습니다.";
pub(crate) const TEXT_ONLY_REPLY: &str =
    "첨부는 빠지고 글만 방에 보냈습니다. 글과 이미지만 보낼 수 있습니다.";
pub(crate) const SEND_FAILED_REPLY: &str = "방에 보내지 못했습니다.";
const EDITED_REPLY: &str = "고친 내용은 방에 반영되지 않습니다. 새 글로 보내세요";
const PEOPLE_ME: &str = " (나)";
const PEOPLE_HUMAN: &str = "사람";
const PEOPLE_AGENT: &str = "에이전트";

pub(super) struct Outgoing {
    pub(super) room: String,
    pub(super) text: String,
    pub(super) call: Vec<String>,
    pub(super) reply: String,
    pub(super) images: Vec<Vec<u8>>,
    pub(super) msgs: Vec<i64>,
}

/// 본문에서 부른 참가자 (FR-TGT-9). 낱말 처음(글 처음이나 공백 뒤)의 `@` 에 이어진 표시 이름이고, 긴 이름을 먼저
/// 맞춘다. 나는 뺀다. 웹 `chatCallsIn` 과 같은 규칙이다.
pub(crate) fn calls_in(text: &str, people: &[ChatPerson], me: &str) -> Vec<String> {
    let mut cand: Vec<&ChatPerson> = people
        .iter()
        .filter(|p| p.id != me && !p.name.is_empty())
        .collect();
    cand.sort_by_key(|p| std::cmp::Reverse(p.name.chars().count()));
    let mut out: Vec<String> = Vec::new();
    let mut prev: Option<char> = None;
    for (i, ch) in text.char_indices() {
        if ch == '@' && prev.is_none_or(char::is_whitespace) {
            let rest = &text[i + ch.len_utf8()..];
            if let Some(p) = cand.iter().find(|p| rest.starts_with(p.name.as_str()))
                && !out.contains(&p.id)
            {
                out.push(p.id.clone());
            }
        }
        prev = Some(ch);
    }
    out
}

/// 토픽의 참가자 목록 (CHAT_TELEGRAM_UX_SRS FR-CTU-71). 내 노드 먼저, 사람 먼저, 이름 차례다. Telegram HTML 이다.
pub(crate) fn people_text(r: &ChatRoom, me: &str) -> String {
    let mut people: Vec<&ChatPerson> = r.people.iter().collect();
    people.sort_by(|a, b| {
        (node_of(&a.id) != node_of(me))
            .cmp(&(node_of(&b.id) != node_of(me)))
            .then_with(|| b.human.cmp(&a.human))
            .then_with(|| a.name.cmp(&b.name))
    });
    let mut s = format!("<b>{PEOPLE_TEXT} {}명</b>", people.len());
    for p in people {
        let mine = if p.id == me { PEOPLE_ME } else { "" };
        let kind = if p.human { PEOPLE_HUMAN } else { PEOPLE_AGENT };
        s.push_str(&format!("\n• {}{mine} · {kind}", esc(&p.name)));
    }
    s
}

impl Bridge {
    /// FR-CTU-71·72: 안내 글의 `[참가자]`. 그 토픽에 방의 참가자 목록을 보낸다. 이 단추가 아니면 false 다.
    pub(crate) async fn people_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let Some(rest) = q.data.strip_prefix(PEOPLE_PREFIX) else {
            return false;
        };
        let target = match rest.parse::<i64>() {
            Ok(t) if c.topics_active() => self.topics.by_thread(t).map(|room| (t, room)),
            _ => None,
        };
        let Some((thread, room)) = target else {
            self.answer(c, &q.id, UNSUPPORTED_BUTTON).await;
            return true;
        };
        let host = Arc::clone(&self.host);
        let view = tokio::task::spawn_blocking(move || host.chat_view())
            .await
            .ok()
            .flatten();
        let text = view.and_then(|v| {
            v.rooms
                .iter()
                .find(|r| r.id == room)
                .map(|r| people_text(r, &v.me.id))
        });
        let Some(text) = text else {
            self.answer(c, &q.id, BUTTON_FAILED).await;
            return true;
        };
        let p = json!({"chat_id": c.user_id, "message_thread_id": thread, "text": text,
            "parse_mode": "HTML", "disable_notification": true});
        let _ = self.call(c, "sendMessage", &p).await;
        self.answer(c, &q.id, PEOPLE_TEXT).await;
        true
    }

    /// 고정 글의 `[들어가기]`·`[나가기]` (FR-TGT-6). 방 단추가 아니면 false 다.
    pub(crate) async fn room_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let (join, rest) = if let Some(r) = q.data.strip_prefix(JOIN_PREFIX) {
            (true, r)
        } else if let Some(r) = q.data.strip_prefix(LEAVE_PREFIX) {
            (false, r)
        } else {
            return false;
        };
        let room = match rest.parse::<i64>() {
            Ok(t) if c.topics_active() => self.topics.by_thread(t),
            _ => None,
        };
        let Some(room) = room else {
            self.answer(c, &q.id, UNSUPPORTED_BUTTON).await;
            return true;
        };
        let text = match (self.join_room(room, join).await, join) {
            (false, _) => BUTTON_FAILED,
            (true, true) => JOINED_ANSWER,
            (true, false) => LEFT_ANSWER,
        };
        self.answer(c, &q.id, text).await;
        true
    }

    pub(super) async fn join_room(&self, room: String, join: bool) -> bool {
        let host = Arc::clone(&self.host);
        match tokio::task::spawn_blocking(move || host.chat_join(&room, join)).await {
            Ok(Ok(())) => {
                self.on_chat_changed();
                true
            }
            Ok(Err(e)) => {
                infof!(None, "telegram: 토픽 단추를 처리하지 못했다: {e}");
                false
            }
            Err(_) => false,
        }
    }

    pub(super) async fn read_view(&self) -> Option<ChatView> {
        let host = Arc::clone(&self.host);
        tokio::task::spawn_blocking(move || host.chat_view())
            .await
            .ok()
            .flatten()
    }

    /// 거울 토픽에 쓴 글 (FR-TGT-9). 거울 토픽의 글이 아니면 false 다.
    pub(crate) async fn topic_message(&self, c: &Config, m: &Message) -> bool {
        if !c.topics_active() || m.message_thread_id == 0 {
            return false;
        }
        let Some(room) = self.topics.by_thread(m.message_thread_id) else {
            return false;
        };
        if m.text.trim().is_empty() && m.caption.trim().is_empty() {
            if m.unsupported_kind() {
                self.thread_reply(c, m, UNSUPPORTED_REPLY).await;
                return true;
            }
            if foreign_file(m) {
                self.thread_reply(c, m, IMAGE_TYPE_REPLY).await;
                return true;
            }
            if !has_media(m) {
                return true;
            }
        }
        let Some(view) = self.read_view().await else {
            self.thread_reply(c, m, SEND_FAILED_REPLY).await;
            return true;
        };
        let Some(r) = view.rooms.iter().find(|r| r.id == room && r.joined) else {
            self.hold(c, m).await;
            return true;
        };
        self.forward(c, m, r, &view.me.id).await;
        true
    }

    pub(crate) async fn on_edited(&self, c: &Config, m: &Message) {
        let mine = c.user_id != 0 && m.from.as_ref().is_some_and(|f| f.id == c.user_id);
        if !mine
            || !c.topics_active()
            || m.message_thread_id == 0
            || self.topics.by_thread(m.message_thread_id).is_none()
        {
            return;
        }
        {
            let mut g = self.lock();
            if g.edited.contains(&m.message_id) {
                return;
            }
            g.edited.push_back(m.message_id);
            if g.edited.len() > POSTS_MAX {
                g.edited.pop_front();
            }
        }
        let p = json!({"chat_id": m.chat.id, "message_thread_id": m.message_thread_id,
            "text": EDITED_REPLY, "reply_parameters": {"message_id": m.message_id}});
        let _ = self.call(c, "sendMessage", &p).await;
    }

    pub(super) async fn forward(&self, c: &Config, m: &Message, r: &ChatRoom, me: &str) -> bool {
        let text_only = m.unsupported_kind() || foreign_file(m);
        let media = has_media(m);
        let text = if text_only || media {
            &m.caption
        } else {
            &m.text
        };
        let room = r.id.clone();
        let mut call: Vec<String> = Vec::new();
        let mut reply = String::new();
        if let Some(to) = &m.reply_to_message
            && let Some((id, from)) = self.posts.post(&room, to.message_id)
            && !from.is_empty()
        {
            call.push(from);
            reply = id;
        }
        for id in calls_in(text, &r.people, me) {
            if !call.contains(&id) {
                call.push(id);
            }
        }
        if media && !text_only {
            return self.topic_media(c, m, room, call, reply).await;
        }
        let out = Outgoing {
            room,
            text: text.clone(),
            call,
            reply,
            images: Vec::new(),
            msgs: vec![m.message_id],
        };
        let sent = self.send_room(c, m, out).await;
        if sent && text_only {
            self.thread_reply(c, m, TEXT_ONLY_REPLY).await;
        }
        sent
    }

    pub(super) async fn send_room(&self, c: &Config, m: &Message, out: Outgoing) -> bool {
        let host = Arc::clone(&self.host);
        let (room, msgs) = (out.room.clone(), out.msgs.clone());
        let res = tokio::task::spawn_blocking(move || {
            host.chat_send(&out.room, &out.text, &out.call, &out.reply, &out.images)
        })
        .await;
        let Ok(Ok(id)) = res else {
            infof!(None, "telegram: 토픽 글을 방에 보내지 못했다");
            self.thread_reply(c, m, SEND_FAILED_REPLY).await;
            return false;
        };
        for msg in msgs {
            self.posts.remember(&room, msg, &id, "");
        }
        true
    }

    pub(super) async fn thread_reply(&self, c: &Config, m: &Message, text: &str) {
        let p =
            json!({"chat_id": m.chat.id, "message_thread_id": m.message_thread_id, "text": text});
        let _ = self.call(c, "sendMessage", &p).await;
    }
}

#[cfg(test)]
mod tests;
