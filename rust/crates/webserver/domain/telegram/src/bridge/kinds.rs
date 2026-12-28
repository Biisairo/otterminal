use serde_json::{Value, json};

use super::Bridge;
use super::menu::pressed;
use crate::client::{CallbackQuery, Message};
use crate::config::Config;
use crate::render::Kind;
use crate::texts::Texts;

pub(super) const KINDS_DATA: &str = "menu:kinds";
const SET_PREFIX: &str = "ak:";
const ALL_KEY: &str = "all";
const ON: &str = "on";
const OFF: &str = "off";

#[derive(Clone, Copy)]
enum Target {
    All,
    One(Kind),
}

impl Target {
    fn parse(key: &str) -> Option<Target> {
        if key == ALL_KEY {
            return Some(Target::All);
        }
        Kind::CHOICES
            .into_iter()
            .find(|k| k.key() == Some(key))
            .map(Target::One)
    }

    fn list() -> impl Iterator<Item = Target> {
        std::iter::once(Target::All).chain(Kind::CHOICES.into_iter().map(Target::One))
    }

    fn key(self) -> &'static str {
        match self {
            Target::All => ALL_KEY,
            Target::One(k) => k.key().unwrap_or_default(),
        }
    }

    fn label(self, tx: &Texts) -> &'static str {
        match self {
            Target::All => tx.kinds_all,
            Target::One(k) => k.label(tx),
        }
    }

    fn is_on(self, c: &Config) -> bool {
        match self {
            Target::All => !c.alarms_off,
            Target::One(k) => !c
                .alarm_kinds_off
                .iter()
                .any(|off| Some(off.as_str()) == k.key()),
        }
    }

    fn line(self, on: bool, tx: &Texts) -> String {
        let value = if on { tx.switch_on } else { tx.switch_off };
        format!("{}: {value}", self.label(tx))
    }
}

fn parse_set(data: &str) -> Option<(Target, bool)> {
    let (key, value) = data.strip_prefix(SET_PREFIX)?.split_once(':')?;
    let on = match value {
        ON => true,
        OFF => false,
        _ => return None,
    };
    Some((Target::parse(key)?, on))
}

pub(super) fn kinds_key(tx: &Texts) -> Value {
    json!({"text": tx.menu_kinds, "callback_data": KINDS_DATA})
}

pub(super) fn kinds_only(tx: &Texts) -> Value {
    json!({"inline_keyboard": [[kinds_key(tx)]]})
}

fn kinds_text(c: &Config, tx: &Texts) -> String {
    if c.alarms_off {
        format!("{}\n\n{}", tx.kinds_text, tx.kinds_all_off)
    } else {
        tx.kinds_text.to_owned()
    }
}

fn kinds_keyboard(c: &Config, tx: &Texts) -> Value {
    let rows: Vec<Value> = Target::list()
        .map(|t| {
            let on = t.is_on(c);
            let next = if on { OFF } else { ON };
            json!([{"text": t.line(on, tx),
                "callback_data": format!("{SET_PREFIX}{}:{next}", t.key())}])
        })
        .collect();
    json!({"inline_keyboard": rows})
}

impl Bridge {
    pub(super) async fn kinds_message(&self, c: &Config, m: &Message) -> bool {
        if m.message_thread_id != 0 || !pressed(m.text.trim(), |tx| tx.menu_kinds) {
            return false;
        }
        self.send_kinds(c).await;
        true
    }

    pub(super) async fn kinds_button(&self, c: &Config, q: &CallbackQuery) -> bool {
        let tx = self.tx();
        if q.data == KINDS_DATA {
            self.answer(c, &q.id, tx.menu_kinds).await;
            self.send_kinds(c).await;
            return true;
        }
        let Some((target, on)) = parse_set(&q.data) else {
            return false;
        };
        let saved = match target {
            Target::All => self.st.set_alarms_off(!on),
            Target::One(_) => self.st.set_alarm_kind(target.key(), !on),
        };
        if saved.is_err() {
            self.answer(c, &q.id, tx.kinds_failed).await;
            return true;
        }
        self.host.alarms_changed();
        self.answer(c, &q.id, &target.line(on, tx)).await;
        if let Some(m) = &q.message {
            let now = self.st.config();
            let p = json!({"chat_id": m.chat.id, "message_id": m.message_id,
                "text": kinds_text(&now, tx), "reply_markup": kinds_keyboard(&now, tx)});
            let _ = self.call(c, "editMessageText", &p).await;
        }
        true
    }

    async fn send_kinds(&self, c: &Config) {
        self.lock().menu.stop_input();
        let (now, tx) = (self.st.config(), self.tx());
        self.menu_send(c, &kinds_text(&now, tx), kinds_keyboard(&now, tx), false)
            .await;
    }
}

#[cfg(test)]
mod tests;
