use std::sync::Arc;
use std::time::Duration;

use otter_shared_activity as activity;
use serde_json::{Value, json};
use time::OffsetDateTime;

use super::Bridge;
use super::menu::{ChatOnline, pressed};
use crate::client::{CallbackQuery, Message};
use crate::config::Config;
use crate::texts::Texts;

pub(super) const HOME_DATA: &str = "hm:menu";
const OPEN_PREFIX: &str = "hm:o:";
const TALK_PREFIX: &str = "hm:t:";
const CLOSE_PREFIX: &str = "hm:c:";
const FORCE_PREFIX: &str = "hm:f:";
const CANCEL_DATA: &str = "hm:x";
const LINK_WAIT: Duration = if cfg!(test) {
    Duration::from_millis(400)
} else {
    Duration::from_secs(60)
};
const LINK_POLL: Duration = if cfg!(test) {
    Duration::from_millis(20)
} else {
    Duration::from_secs(1)
};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HomeAgent {
    pub tool: String,
    pub agent: String,
    pub name: String,
    pub since: OffsetDateTime,
    pub state: String,
    pub failed: bool,
    pub linked: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HomeError {
    Taken,
    Folder,
    NotReady,
    Full,
    Gone,
    Failed,
}

enum Act<'a> {
    Menu,
    Open(&'a str),
    Talk(&'a str),
    Close(&'a str),
    Force(&'a str),
    Cancel,
}

impl Act<'_> {
    fn parse(data: &str) -> Option<Act<'_>> {
        if data == HOME_DATA {
            Some(Act::Menu)
        } else if data == CANCEL_DATA {
            Some(Act::Cancel)
        } else if let Some(agent) = data.strip_prefix(OPEN_PREFIX) {
            Some(Act::Open(agent))
        } else if let Some(tool) = data.strip_prefix(TALK_PREFIX) {
            Some(Act::Talk(tool))
        } else if let Some(tool) = data.strip_prefix(CLOSE_PREFIX) {
            Some(Act::Close(tool))
        } else {
            data.strip_prefix(FORCE_PREFIX).map(Act::Force)
        }
    }
}

pub(super) fn home_key(tx: &Texts) -> Value {
    json!({"text": tx.menu_home, "callback_data": HOME_DATA})
}

fn is_quiet(a: &HomeAgent) -> bool {
    matches!(a.state.as_str(), activity::DONE | activity::IDLE)
}

fn problem(e: HomeError, tx: &Texts) -> &'static str {
    match e {
        HomeError::Taken => tx.home_taken,
        HomeError::Folder => tx.home_folder,
        HomeError::NotReady => tx.home_not_ready,
        HomeError::Full => tx.home_full,
        HomeError::Gone => tx.home_gone,
        HomeError::Failed => tx.home_failed,
    }
}

fn home_line(a: &HomeAgent, now: OffsetDateTime, tx: &Texts) -> String {
    let state = if a.linked {
        super::menu::state_word(&a.state, a.failed, tx)
    } else {
        Some(tx.home_unlinked)
    };
    let took = (tx.took)((now - a.since).whole_seconds().max(0).unsigned_abs());
    [Some(a.name.as_str()), state, Some(&(tx.home_since)(&took))]
        .into_iter()
        .flatten()
        .collect::<Vec<_>>()
        .join(" · ")
}

fn home_view(
    homes: &[HomeAgent],
    choices: &[String],
    now: OffsetDateTime,
    tx: &Texts,
) -> (String, Value) {
    if homes.is_empty() {
        let text = if choices.is_empty() {
            tx.home_none
        } else {
            tx.home_pick
        };
        let rows: Vec<Value> = choices
            .iter()
            .map(|id| json!([{"text": id, "callback_data": format!("{OPEN_PREFIX}{id}")}]))
            .collect();
        return (text.to_owned(), json!({"inline_keyboard": rows}));
    }
    let lines: Vec<String> = homes.iter().map(|a| home_line(a, now, tx)).collect();
    let label = |word: &str, a: &HomeAgent| match homes.len() {
        1 => word.to_owned(),
        _ => format!("{word} ({})", a.agent),
    };
    let rows: Vec<Value> = homes
        .iter()
        .map(|a| {
            json!([
                {"text": label(tx.home_talk, a), "callback_data": format!("{TALK_PREFIX}{}", a.tool)},
                {"text": label(tx.home_close, a), "callback_data": format!("{CLOSE_PREFIX}{}", a.tool)}
            ])
        })
        .collect();
    (lines.join("\n"), json!({"inline_keyboard": rows}))
}

impl Bridge {
    pub(super) async fn home_message(&self, c: &Config, m: &Message) -> bool {
        if !c.homes_active()
            || m.message_thread_id != 0
            || !pressed(m.text.trim(), |tx| tx.menu_home)
        {
            return false;
        }
        self.send_home(c).await;
        true
    }

    pub(super) async fn home_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let Some(act) = Act::parse(&q.data) else {
            return false;
        };
        let tx = self.tx();
        if !c.homes_active() {
            self.answer(c, &q.id, tx.home_off).await;
            return true;
        }
        match act {
            Act::Menu => {
                self.answer(c, &q.id, tx.menu_home).await;
                self.send_home(c).await;
            }
            Act::Open(agent) => self.open_home(c, q, agent).await,
            Act::Talk(tool) => self.talk_home(c, q, tool).await,
            Act::Close(tool) => self.close_home(c, q, tool, false).await,
            Act::Force(tool) => self.close_home(c, q, tool, true).await,
            Act::Cancel => {
                self.answer(c, &q.id, tx.home_cancel).await;
                let (text, keys) = self.read_home().await;
                self.edit_home(c, q, &text, keys).await;
            }
        }
        true
    }

    async fn homes(&self) -> Vec<HomeAgent> {
        let host = Arc::clone(&self.host);
        tokio::task::spawn_blocking(move || host.homes())
            .await
            .unwrap_or_default()
    }

    async fn read_home(&self) -> (String, Value) {
        let host = Arc::clone(&self.host);
        let (homes, choices) = tokio::task::spawn_blocking(move || {
            let homes = host.homes();
            let choices = if homes.is_empty() {
                host.home_choices()
            } else {
                Vec::new()
            };
            (homes, choices)
        })
        .await
        .unwrap_or_default();
        home_view(&homes, &choices, (self.now)(), self.tx())
    }

    async fn send_home(&self, c: &Config) {
        self.lock().menu.stop_input();
        let (text, keys) = self.read_home().await;
        self.menu_send(c, &text, keys, false).await;
    }

    async fn edit_home(&self, c: &Config, q: &CallbackQuery, text: &str, keys: Value) {
        if let Some(m) = &q.message {
            let p = json!({"chat_id": m.chat.id, "message_id": m.message_id,
                "text": text, "reply_markup": keys});
            let _ = self.call(c, "editMessageText", &p).await;
        }
    }

    async fn open_home(&self, c: &Config, q: &CallbackQuery, agent: &str) {
        let tx = self.tx();
        if !self.homes().await.is_empty() {
            self.answer(c, &q.id, tx.home_taken).await;
            return;
        }
        self.answer(c, &q.id, &(tx.home_opening)(agent)).await;
        let host = Arc::clone(&self.host);
        let id = agent.to_owned();
        let opened = tokio::task::spawn_blocking(move || host.home_open(&id))
            .await
            .unwrap_or(Err(HomeError::Failed));
        let tool = match opened {
            Ok(tool) => tool,
            Err(e) => {
                self.menu_send(c, problem(e, tx), Value::Null, false).await;
                return;
            }
        };
        if let Some(me) = self.me.upgrade() {
            let (c, agent) = (c.clone(), agent.to_owned());
            tokio::spawn(async move { me.wait_home(&c, &tool, &agent).await });
        }
    }

    async fn linked(&self, tool: &str) -> Option<ChatOnline> {
        let host = Arc::clone(&self.host);
        let online = tokio::task::spawn_blocking(move || host.chat_online()).await;
        online.ok()??.into_iter().find(|p| p.tool == tool)
    }

    async fn wait_home(&self, c: &Config, tool: &str, agent: &str) {
        let tx = self.tx();
        let until = tokio::time::Instant::now() + LINK_WAIT;
        while tokio::time::Instant::now() < until {
            tokio::time::sleep(LINK_POLL).await;
            if let Some(peer) = self.linked(tool).await {
                if self.open_direct(&peer).await.is_err() {
                    self.menu_send(c, tx.direct_failed, Value::Null, false)
                        .await;
                }
                return;
            }
        }
        if self.homes().await.iter().any(|a| a.tool == tool) {
            self.menu_send(c, &(tx.home_late)(agent), Value::Null, false)
                .await;
        }
    }

    async fn talk_home(&self, c: &Config, q: &CallbackQuery, tool: &str) {
        let tx = self.tx();
        let text = if !self.homes().await.iter().any(|a| a.tool == tool) {
            tx.home_gone
        } else if let Some(peer) = self.linked(tool).await {
            match self.open_direct(&peer).await {
                Ok(()) => tx.direct_opened,
                Err(_) => tx.direct_failed,
            }
        } else {
            tx.home_unlinked
        };
        self.answer(c, &q.id, text).await;
    }

    async fn close_home(&self, c: &Config, q: &CallbackQuery, tool: &str, force: bool) {
        let tx = self.tx();
        let none = json!({"inline_keyboard": []});
        let Some(agent) = self.homes().await.into_iter().find(|a| a.tool == tool) else {
            self.answer(c, &q.id, tx.home_gone).await;
            self.edit_home(c, q, tx.home_gone, none).await;
            return;
        };
        if !force && !is_quiet(&agent) {
            self.answer(c, &q.id, tx.home_close).await;
            let keys = json!({"inline_keyboard": [[
                {"text": tx.home_force, "callback_data": format!("{FORCE_PREFIX}{tool}")},
                {"text": tx.home_cancel, "callback_data": CANCEL_DATA}]]});
            self.edit_home(c, q, tx.home_confirm, keys).await;
            return;
        }
        let host = Arc::clone(&self.host);
        let id = tool.to_owned();
        let closed = tokio::task::spawn_blocking(move || host.home_close(&id))
            .await
            .unwrap_or(Err(HomeError::Failed));
        let text = match closed {
            Ok(()) => tx.home_closed,
            Err(HomeError::Gone) => tx.home_gone,
            Err(_) => {
                self.answer(c, &q.id, tx.home_close_failed).await;
                return;
            }
        };
        self.answer(c, &q.id, text).await;
        self.edit_home(c, q, &format!("{} · {text}", agent.name), none)
            .await;
    }
}

#[cfg(test)]
mod tests;
