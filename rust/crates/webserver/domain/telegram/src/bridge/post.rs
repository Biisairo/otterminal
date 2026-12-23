//! 채팅 글을 거울 토픽에 올린다 (ISSUE_TREE_CHAT_SRS FR-TGT-7·8). 머리 줄은 굵은 표시 이름 · 시각 · 부른 상대다.
//! 본문은 Telegram HTML 이고, 4,096자를 넘으면 원문을 줄 단위로 나누어 차례로 보낸다. 나뉜 코드 블록은 다음
//! 조각에서 다시 연다. 소리는 사용자의 깨울 글의 첫 조각만 낸다.

use std::sync::Arc;

use otter_gocompat::time::{local, to_zone};
use otter_shared_otterlog::infof;
use serde_json::{Map, Value, json};
use time::OffsetDateTime;

use super::gate::Lane;
use super::image::IMAGE_LOST_TEXT;
use super::mirror::{ChatView, topic_missing};
use super::{Bridge, HTTP_BAD_REQUEST, Item};
use crate::client::Error;
use crate::config::Config;
use crate::render::{MESSAGE_MAX, chat_md_html, clip, esc, plain_text};

/// 부른 상대가 사람 참가자(나)일 때 쓰는 이름 (FR-CUX-7 의 `@나`).
pub(crate) const ME_CALL_NAME: &str = "나";
/// 사람 참가자를 부르는 call 항목 (FR-CAL-1).
const CALL_USER: &str = "user";
const FENCE: &str = "```";
/// 머리 줄과 다시 연 코드 블록 줄을 위해 조각마다 남겨 두는 UTF-16 단위.
const CHUNK_RESERVE: usize = 256;
/// 원문 한 조각의 상한(UTF-16 단위). 옮긴 HTML 의 보이는 글은 원문보다 길지 않다.
pub(crate) const CHUNK_MAX: usize = MESSAGE_MAX - CHUNK_RESERVE;
const MS_PER_SEC: i64 = 1000;
pub(crate) const QUOTE_RESERVE: usize = 256;
pub(crate) const CUT_TEXT: &str = "글이 중간에 끊겼습니다. 나머지는 PC 에서 확인하세요";
const QUOTE_NAME_MAX: usize = 40;
const QUOTE_TEXT_MAX: usize = 80;
const QUOTE_GONE: &str = "원글 없음";
const QUOTE_IMAGE: &str = "(이미지)";
const REPLY_MISSING: &[&str] = &[
    "message to be replied not found",
    "replied message not found",
];
/// 토픽에 올릴 글 하나 (FR-TGT-7). 서버가 채팅 데몬의 글이나 내가 보낸 글에서 옮긴다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatPost {
    pub room: String,
    /// 보낸 참가자 id 와 원래 이름(`<노드>/<탭>`). 내 글이면 비어도 된다.
    pub from: String,
    pub from_label: String,
    pub text: String,
    /// 보낸 시각(유닉스 밀리초).
    pub at_ms: i64,
    /// 부른 상대(참가자 id 또는 `user`).
    pub call: Vec<String>,
    /// 사람 참가자를 부른 글인가 (FR-CAL-4).
    pub called: bool,
    /// 사람 참가자(나)가 보낸 글인가.
    pub mine: bool,
    pub images: Vec<ChatImage>,
    pub id: String,
    pub reply: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ChatImage {
    pub node: String,
    pub id: String,
}

impl Bridge {
    /// 채팅 글을 토픽에 올리게 한다. 채팅 토픽이 꺼져 있으면 넣지 않는다 (NFR-ITH-4).
    pub fn on_chat_post(&self, p: ChatPost) {
        if !self.st.config().topics_active() {
            return;
        }
        self.push(Item::ChatPost(p));
    }

    pub(super) fn pair_post(&self, p: &ChatPost, msg: i64) {
        let from = if p.mine { "" } else { &p.from };
        self.posts.remember(&p.room, msg, &p.id, from);
    }

    pub(crate) async fn tell_lost(&self, c: &Config) {
        let (lost, cuts) = {
            let mut g = self.lock();
            (std::mem::take(&mut g.lost), std::mem::take(&mut g.cuts))
        };
        if !c.topics_active() {
            return;
        }
        for room in cuts {
            self.tell_cut(c, &room).await;
        }
        for (room, n) in lost {
            let Some(t) = self.topics.get(&room) else {
                continue;
            };
            if let Err(e) = self.tell_topic(c, t.thread_id, &lost_text(n)).await {
                infof!(None, "telegram: 올리지 못한 글의 수를 알리지 못했다: {e}");
                if !topic_missing(&e) {
                    *self.lock().lost.entry(room).or_default() += n;
                }
            }
        }
    }

    async fn tell_topic(&self, c: &Config, thread: i64, text: &str) -> Result<(), Error> {
        let mut m = Map::new();
        m.insert("chat_id".into(), json!(c.user_id));
        m.insert("message_thread_id".into(), json!(thread));
        m.insert("text".into(), json!(text));
        self.send_alarm(c, Lane::Chat, m).await.map(|_| ())
    }

    async fn tell_cut(&self, c: &Config, room: &str) {
        let Some(t) = self.topics.get(room) else {
            return;
        };
        if let Err(e) = self.tell_topic(c, t.thread_id, CUT_TEXT).await {
            infof!(None, "telegram: 끊긴 글을 알리지 못했다: {e}");
            if !topic_missing(&e) {
                self.lock().cuts.insert(room.to_owned());
            }
        }
    }

    /// 글을 그 방의 토픽에 올린다. 짝이 없으면 먼저 거울을 맞춘다 — 방이 생기자마자 온 글이다.
    pub(crate) async fn post_chat(&self, c: &Config, p: ChatPost) {
        if !c.topics_active() {
            return;
        }
        if self.topics.get(&p.room).is_none() {
            self.sync_topics(c).await;
        }
        let Some(t) = self.topics.get(&p.room) else {
            infof!(None, "telegram: 글의 방에 토픽이 없다 — 올리지 않는다");
            return;
        };
        let view = self
            .view
            .lock()
            .unwrap_or_else(|x| x.into_inner())
            .clone()
            .unwrap_or_default();
        let head = post_head(&view, &p);
        let mut tie = self.tie(&view, &p).await;
        let mut sound = wakes(&view, &p);
        let mut started = false;
        let mut text = p.text.clone();
        if !p.images.is_empty() {
            let (got, lost) = self.fetch_images(&p.images).await;
            if lost > 0 {
                text = if text.trim().is_empty() {
                    IMAGE_LOST_TEXT.to_owned()
                } else {
                    format!("{text}\n\n{IMAGE_LOST_TEXT}")
                };
            }
            if !got.is_empty() {
                let mut res = self
                    .post_images(
                        c,
                        &p,
                        t.thread_id,
                        &tie.open(&head),
                        &text,
                        sound,
                        tie.msg,
                        &got,
                    )
                    .await;
                if res.is_none() {
                    tie = self.quote(&view, &p).await;
                    res = self
                        .post_images(
                            c,
                            &p,
                            t.thread_id,
                            &tie.open(&head),
                            &text,
                            sound,
                            None,
                            &got,
                        )
                        .await;
                }
                let (sent, carried) = res.unwrap_or_default();
                if carried {
                    return;
                }
                sound = sound && !sent;
                started = sent;
            }
        }
        let limit = if p.reply.is_empty() {
            CHUNK_MAX
        } else {
            CHUNK_MAX - QUOTE_RESERVE
        };
        let mut thread = t.thread_id;
        let mut reopened = false;
        for (i, chunk) in split_chunks(&text, limit).iter().enumerate() {
            let body = chat_md_html(chunk);
            loop {
                let mut m = Map::new();
                m.insert("chat_id".into(), json!(c.user_id));
                m.insert("message_thread_id".into(), json!(thread));
                m.insert("parse_mode".into(), json!("HTML"));
                m.insert("disable_notification".into(), json!(!(sound && i == 0)));
                let text = if i == 0 {
                    if let Some(id) = tie.msg {
                        m.insert("reply_parameters".into(), json!({"message_id": id}));
                    }
                    format!("{}\n{body}", tie.open(&head))
                } else {
                    body.clone()
                };
                m.insert("text".into(), Value::String(text));
                match self.send_alarm(c, Lane::Chat, m).await {
                    Ok(s) => {
                        self.pair_post(&p, s.message_id);
                        break;
                    }
                    Err(e) if reply_missing(&e) && i == 0 && tie.msg.is_some() => {
                        tie = self.quote(&view, &p).await;
                    }
                    // 토픽이 없어졌다 — 짝을 지우고 다시 맞춘 뒤 한 번만 다시 보낸다 (FR-TGT-11).
                    Err(e) if topic_missing(&e) && !reopened => {
                        reopened = true;
                        infof!(None, "telegram: 토픽이 없어져 다시 만든다: {e}");
                        let _ = self.forget_topic(&p.room);
                        self.sync_topics(c).await;
                        match self.topics.get(&p.room) {
                            Some(t) => thread = t.thread_id,
                            None => return,
                        }
                        if tie.msg.is_some() {
                            tie = self.quote(&view, &p).await;
                        }
                    }
                    Err(e) => {
                        infof!(None, "telegram: 토픽에 글을 올리지 못했다: {e}");
                        if started || i > 0 {
                            self.tell_cut(c, &p.room).await;
                        }
                        return;
                    }
                }
            }
        }
    }

    async fn tie(&self, view: &ChatView, p: &ChatPost) -> Tie {
        if p.reply.is_empty() {
            return Tie::default();
        }
        match self.posts.message(&p.room, &p.reply) {
            Some(id) => Tie {
                msg: Some(id),
                quote: String::new(),
            },
            None => self.quote(view, p).await,
        }
    }

    async fn quote(&self, view: &ChatView, p: &ChatPost) -> Tie {
        let host = Arc::clone(&self.host);
        let (room, id) = (p.room.clone(), p.reply.clone());
        let original = tokio::task::spawn_blocking(move || host.chat_original(&room, &id))
            .await
            .ok()
            .flatten();
        let line = original.map_or_else(|| QUOTE_GONE.to_owned(), |o| quote_line(view, &o));
        Tie {
            msg: None,
            quote: format!("<blockquote>{}</blockquote>", esc(&line)),
        }
    }
}

#[derive(Default)]
struct Tie {
    msg: Option<i64>,
    quote: String,
}

impl Tie {
    fn open(&self, head: &str) -> String {
        if self.quote.is_empty() {
            head.to_owned()
        } else {
            format!("{head}\n{}", self.quote)
        }
    }
}

pub(super) fn reply_missing(e: &Error) -> bool {
    e.api().is_some_and(|a| {
        a.code == HTTP_BAD_REQUEST && REPLY_MISSING.iter().any(|s| a.description.contains(s))
    })
}

fn quote_line(view: &ChatView, o: &ChatPost) -> String {
    let who = if o.mine || o.from == view.me.id {
        view.me.name.clone()
    } else {
        super::display_name(&o.from_label, &o.from, &view.me.id)
    };
    let text = clip(&plain_text(&chat_md_html(&o.text)), QUOTE_TEXT_MAX);
    let text = if text.is_empty() {
        QUOTE_IMAGE.to_owned()
    } else {
        text
    };
    format!("{}: {text}", clip(&who, QUOTE_NAME_MAX))
}

fn lost_text(n: usize) -> String {
    format!("글 {n}건을 올리지 못했습니다. PC 에서 확인하세요")
}

/// 사용자의 깨울 글인가 (FR-TGT-8 · FR-CAL-5·7). 내 글은 깨우지 않는다. 방의 알림 단계가 all 이면 모든 글,
/// off 면 없음, 그 밖(called·빈 값)이면 나를 부른 글과 아무도 부르지 않은 글이다(CHAT_COLLAB_SRS FR-CCB-43).
pub(crate) fn wakes(view: &ChatView, p: &ChatPost) -> bool {
    if p.mine {
        return false;
    }
    let level = view
        .rooms
        .iter()
        .find(|r| r.id == p.room)
        .map_or("", |r| r.notify.as_str());
    otter_shared_chatwire::notify_wakes(level, p.called, &p.call, &p.reply)
}

/// 머리 줄: `<b>보낸 이</b> HH:MM` 에 부른 상대가 있으면 ` · @이름 …` 을 붙인다 (FR-TGT-7).
pub(crate) fn post_head(view: &ChatView, p: &ChatPost) -> String {
    let from = if p.mine {
        view.me.name.clone()
    } else {
        super::display_name(&p.from_label, &p.from, &view.me.id)
    };
    let mut head = format!("<b>{}</b> {}", esc(&from), clock(p.at_ms));
    let names: Vec<String> = p
        .call
        .iter()
        .map(|id| call_name(view, &p.room, id))
        .collect();
    if !names.is_empty() {
        let tags: Vec<String> = names.iter().map(|n| format!("@{}", esc(n))).collect();
        head.push_str(" · ");
        head.push_str(&tags.join(" "));
    }
    head
}

fn call_name(view: &ChatView, room: &str, id: &str) -> String {
    if id == CALL_USER || id == view.me.id {
        return ME_CALL_NAME.to_owned();
    }
    view.rooms
        .iter()
        .find(|r| r.id == room)
        .and_then(|r| r.people.iter().find(|q| q.id == id))
        .map_or_else(|| id.to_owned(), |q| q.name.clone())
}

/// 이 PC 의 시간대로 본 `HH:MM`.
fn clock(at_ms: i64) -> String {
    let t = OffsetDateTime::from_unix_timestamp(at_ms.div_euclid(MS_PER_SEC))
        .unwrap_or(OffsetDateTime::UNIX_EPOCH);
    hh_mm(to_zone(t, local()))
}

pub(crate) fn hh_mm(t: OffsetDateTime) -> String {
    format!("{:02}:{:02}", t.hour(), t.minute())
}

pub(crate) fn units(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}

/// 원문을 limit UTF-16 단위 안의 조각으로 나눈다. 줄 단위로 채우고, 한 줄이 넘치면 글자 단위로 자른다. 조각 끝에서
/// 열려 있던 코드 블록은 다음 조각 앞에서 같은 여는 줄로 다시 연다.
pub(crate) fn split_chunks(text: &str, limit: usize) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut cur = String::new();
    let mut open: Option<String> = None;
    for line in text.split('\n') {
        for seg in split_line(line, limit) {
            let need = units(&seg) + usize::from(!cur.is_empty());
            if !cur.is_empty() && units(&cur) + need > limit {
                out.push(std::mem::take(&mut cur));
                if let Some(o) = &open {
                    cur.push_str(o);
                }
            }
            if !cur.is_empty() {
                cur.push('\n');
            }
            cur.push_str(&seg);
        }
        if line.trim().starts_with(FENCE) {
            open = match open {
                Some(_) => None,
                None => Some(line.trim().to_owned()),
            };
        }
    }
    if !cur.is_empty() || out.is_empty() {
        out.push(cur);
    }
    out
}

fn split_line(line: &str, limit: usize) -> Vec<String> {
    if units(line) <= limit {
        return vec![line.to_owned()];
    }
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut n = 0;
    for ch in line.chars() {
        let w = ch.len_utf16();
        if n + w > limit {
            out.push(std::mem::take(&mut cur));
            n = 0;
        }
        cur.push(ch);
        n += w;
    }
    out.push(cur);
    out
}

#[cfg(test)]
mod tests;
