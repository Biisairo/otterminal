use std::sync::Arc;

use otter_shared_chatwire as chatwire;
use otter_shared_otterlog::infof;
use serde_json::{Map, Value, json};

use super::gate::Lane;
use super::menu::ChatOnline;
use super::mirror::{ChatRoom, topic_missing};
use super::{Bridge, REASON_DONE, REASON_FAILED, REASON_WAITING};
use crate::client::{CallbackQuery, Error, Message};
use crate::config::Config;
use crate::render::{READ_PREFIX, TALK_PREFIX};

const REASON_INTERRUPTED: &str = "interrupted";
const REASON_IDLE: &str = "idle";
const REASON_TODO_STALLED: &str = "todo_stalled";
const CODE_NO_SUCH_PARTICIPANT: &str = "no_such_participant";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct Posted {
    pub(crate) id: i64,
    pub(crate) has_talk: bool,
}

pub(super) fn is_agent_reason(reason: &str) -> bool {
    matches!(
        reason,
        REASON_DONE
            | REASON_FAILED
            | REASON_WAITING
            | REASON_INTERRUPTED
            | REASON_IDLE
            | REASON_TODO_STALLED
    )
}

fn has_button(m: &Message, prefix: &str) -> bool {
    m.reply_markup.as_ref().is_some_and(|k| {
        k.inline_keyboard
            .iter()
            .flatten()
            .any(|b| b.callback_data.starts_with(prefix))
    })
}

pub(super) fn has_talk(m: &Message) -> bool {
    has_button(m, TALK_PREFIX)
}

impl Bridge {
    pub(crate) async fn talk_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let Some(tool) = q.data.strip_prefix(TALK_PREFIX).filter(|t| !t.is_empty()) else {
            return false;
        };
        if let Err(why) = self.talk(c, tool).await {
            self.answer(c, &q.id, why).await;
            return true;
        }
        self.host.attend(tool, false);
        self.answer(c, &q.id, self.tx().direct_opened).await;
        if let Some(m) = &q.message
            && has_button(m, READ_PREFIX)
        {
            self.drop_read(c, tool, m).await;
        }
        true
    }

    async fn talk(&self, c: &Config, tool: &str) -> Result<(), &'static str> {
        let tx = self.tx();
        if !c.topics_active() {
            return Err(tx.talk_topics_off);
        }
        let host = Arc::clone(&self.host);
        let online = tokio::task::spawn_blocking(move || host.chat_online()).await;
        let Ok(Some(online)) = online else {
            return Err(tx.direct_failed);
        };
        let Some(agent) = online.iter().find(|p| p.tool == tool) else {
            return Err(tx.talk_gone);
        };
        self.open_direct(agent).await.map_err(|e| match e.as_str() {
            chatwire::CODE_BAD_REQUEST => tx.talk_full,
            CODE_NO_SUCH_PARTICIPANT => tx.talk_gone,
            _ => tx.direct_failed,
        })
    }

    pub(super) async fn open_direct(&self, peer: &ChatOnline) -> Result<(), String> {
        let host = Arc::clone(&self.host);
        let id = peer.id.clone();
        let res = tokio::task::spawn_blocking(move || host.chat_direct(&id)).await;
        let room = match res.map_err(|e| e.to_string()).flatten() {
            Ok(room) => room,
            Err(e) => {
                infof!(None, "telegram: 개인채팅을 열지 못했다: {e}");
                return Err(e);
            }
        };
        let tx = self.tx();
        let say = if peer.tool.is_empty() {
            tx.greet_person
        } else {
            tx.greet_agent
        };
        self.lock().greetings.insert(room, say(&peer.name));
        self.on_chat_changed();
        Ok(())
    }

    pub(super) fn due_greetings(&self) -> Vec<(String, String)> {
        let g = self.lock();
        g.greetings
            .iter()
            .map(|(room, text)| (room.clone(), text.clone()))
            .collect()
    }

    pub(super) async fn greet(&self, c: &Config, rooms: &[ChatRoom], due: Vec<(String, String)>) {
        for (id, text) in due {
            let Some(room) = rooms.iter().find(|r| r.id == id) else {
                self.lock().greetings.remove(&id);
                continue;
            };
            let mut sent = self.greet_once(c, &id, &text).await;
            if let Some(Err(e)) = &sent
                && topic_missing(e)
            {
                self.reopen_topic(c, room, e).await;
                sent = self.greet_once(c, &id, &text).await;
            }
            let Some(res) = sent else {
                continue;
            };
            if let Err(e) = res {
                infof!(None, "telegram: 개인채팅 안내를 올리지 못했다: {e}");
            }
            self.lock().greetings.remove(&id);
        }
    }

    async fn greet_once(&self, c: &Config, room: &str, text: &str) -> Option<Result<(), Error>> {
        let topic = self.topics.get(room)?;
        let mut p: Map<String, Value> = Map::new();
        p.insert("chat_id".into(), json!(c.user_id));
        p.insert("message_thread_id".into(), json!(topic.thread_id));
        p.insert("text".into(), json!(text));
        Some(self.send_alarm(c, Lane::Chat, p).await.map(|_| ()))
    }
}

#[cfg(test)]
mod tests;
