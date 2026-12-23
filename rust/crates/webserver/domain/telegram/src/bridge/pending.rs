use std::sync::Arc;
use std::time::Duration;

use serde_json::json;
use time::OffsetDateTime;

use super::inbox::{BUTTON_FAILED, SEND_FAILED_REPLY};
use super::{Bridge, Item, UNSUPPORTED_BUTTON};
use crate::client::{CallbackQuery, Message};
use crate::config::Config;

pub(crate) const SEND_PREFIX: &str = "cs:";
const SEND_TEXT: &str = "들어가서 보내기";
const HOLD_REPLY: &str = "이 방에 들어가 있지 않아 글을 보내지 않았습니다. 10분 안에 아래 단추를 누르면 들어간 뒤 이 글을 보냅니다.";
const SENT_ANSWER: &str = "들어가서 보냈습니다";
const GONE_ANSWER: &str = "보관한 글이 없습니다. 다시 써 주세요";
const HOLD_FOR: Duration = Duration::from_secs(10 * 60);

pub(crate) struct Pending {
    at: OffsetDateTime,
    msgs: Vec<Message>,
}

impl Pending {
    fn id(&self) -> i64 {
        self.msgs.first().map_or(0, |m| m.message_id)
    }

    fn same_album(&self, m: &Message) -> bool {
        !m.media_group_id.is_empty()
            && self
                .msgs
                .first()
                .is_some_and(|f| f.media_group_id == m.media_group_id)
    }
}

impl Bridge {
    pub(super) async fn hold(&self, c: &Config, m: &Message) {
        let (thread, id) = (m.message_thread_id, m.message_id);
        {
            let mut g = self.lock();
            if let Some(p) = g.pending.get_mut(&thread)
                && p.same_album(m)
            {
                p.msgs.push(m.clone());
                return;
            }
            let p = Pending {
                at: (self.now)(),
                msgs: vec![m.clone()],
            };
            g.pending.insert(thread, p);
        }
        let tx = self.chat_tx.clone();
        let sleep = Arc::clone(&self.sleep.lock().unwrap_or_else(|x| x.into_inner()));
        tokio::spawn(async move {
            sleep(HOLD_FOR).await;
            let _ = tx.send(Item::Unhold { thread, id }).await;
        });
        let p = json!({"chat_id": m.chat.id, "message_thread_id": thread, "text": HOLD_REPLY,
            "reply_markup": {"inline_keyboard": [[
                {"text": SEND_TEXT, "callback_data": format!("{SEND_PREFIX}{thread}:{id}")}]]}});
        let _ = self.call(c, "sendMessage", &p).await;
    }

    pub(crate) fn unhold(&self, thread: i64, id: i64) {
        let mut g = self.lock();
        if g.pending.get(&thread).is_some_and(|p| p.id() == id) {
            g.pending.remove(&thread);
        }
    }

    fn held(&self, thread: i64, id: i64) -> Option<Vec<Message>> {
        let g = self.lock();
        let p = g.pending.get(&thread).filter(|p| p.id() == id)?;
        ((self.now)() - p.at < HOLD_FOR).then(|| p.msgs.clone())
    }

    pub(crate) async fn send_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let Some(rest) = q.data.strip_prefix(SEND_PREFIX) else {
            return false;
        };
        let target = rest
            .split_once(':')
            .filter(|_| c.topics_active())
            .and_then(|(t, id)| Some((t.parse::<i64>().ok()?, id.parse::<i64>().ok()?)))
            .and_then(|(t, id)| Some((t, id, self.topics.by_thread(t)?)));
        let Some((thread, id, room)) = target else {
            self.answer(c, &q.id, UNSUPPORTED_BUTTON).await;
            return true;
        };
        let Some(msgs) = self.held(thread, id) else {
            self.unhold(thread, id);
            self.drop_pressed(c, q).await;
            self.answer(c, &q.id, GONE_ANSWER).await;
            return true;
        };
        if !self.join_room(room.clone(), true).await {
            self.answer(c, &q.id, BUTTON_FAILED).await;
            return true;
        }
        let view = self.read_view().await;
        let found = view
            .as_ref()
            .and_then(|v| Some((v.rooms.iter().find(|r| r.id == room)?, &v.me.id)));
        let Some((r, me)) = found else {
            self.answer(c, &q.id, BUTTON_FAILED).await;
            return true;
        };
        let mut sent = true;
        for m in &msgs {
            sent &= self.forward(c, m, r, me).await;
        }
        if !sent {
            self.answer(c, &q.id, SEND_FAILED_REPLY).await;
            return true;
        }
        self.unhold(thread, id);
        self.drop_pressed(c, q).await;
        self.answer(c, &q.id, SENT_ANSWER).await;
        true
    }

    async fn drop_pressed(&self, c: &Config, q: &CallbackQuery) {
        if let Some(m) = &q.message {
            let _ = self.drop_button(c, m.chat.id, m.message_id).await;
        }
    }
}
