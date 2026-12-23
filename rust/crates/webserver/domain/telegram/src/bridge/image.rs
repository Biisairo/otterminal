use std::sync::Arc;
use std::time::Duration;

use otter_shared_chatimage as ci;
use otter_shared_otterlog::infof;
use serde_json::{Value, json};

use super::gate::Lane;
use super::inbox::Outgoing;
use super::post::{QUOTE_RESERVE, reply_missing, units};
use super::{Bridge, CALL_TIMEOUT, ChatImage, ChatPost, HTTP_TOO_MANY, Item};
use crate::client::{Error, FilePart, Message, TgFile, with_deadline};
use crate::config::Config;
use crate::render::chat_md_html;

const CAPTION_MAX: usize = 1024;
const CAPTION_RESERVE: usize = 256;
pub(crate) const CAPTION_TEXT_MAX: usize = CAPTION_MAX - CAPTION_RESERVE;
pub(crate) const IMAGE_LOST_TEXT: &str = "[이미지를 받을 수 없습니다]";
pub(crate) const IMAGE_TYPE_REPLY: &str = "PNG·JPEG·WebP·GIF 이미지만 방에 보낼 수 있습니다.";
pub(crate) const IMAGE_SIZE_REPLY: &str = "이미지는 한 장에 10 MiB 까지 방에 보낼 수 있습니다.";
pub(crate) const IMAGE_FETCH_REPLY: &str = "Telegram 에서 이미지를 받지 못했습니다.";
const ALBUM_WAIT: Duration = Duration::from_millis(1500);
const UPLOAD_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Default)]
pub(crate) struct Album {
    room: String,
    call: Vec<String>,
    reply: String,
    pub(super) msgs: Vec<Message>,
}

pub(crate) fn has_media(m: &Message) -> bool {
    !m.photo.is_empty() || m.document.is_some()
}

pub(crate) fn foreign_file(m: &Message) -> bool {
    m.photo.is_empty()
        && m.media_group_id.is_empty()
        && m.document
            .as_ref()
            .is_some_and(|d| !ci::MIMES.contains(&d.mime_type.as_str()))
}

fn too_big(size: i64) -> bool {
    usize::try_from(size).is_ok_and(|n| n > ci::MAX_BYTES)
}

fn media_of(m: &Message) -> Option<Result<String, &'static str>> {
    if let Some(p) = m.photo.iter().max_by_key(|p| p.width * p.height) {
        if too_big(p.file_size) {
            return Some(Err(IMAGE_SIZE_REPLY));
        }
        return Some(Ok(p.file_id.clone()));
    }
    let d = m.document.as_ref()?;
    if !ci::MIMES.contains(&d.mime_type.as_str()) {
        return Some(Err(IMAGE_TYPE_REPLY));
    }
    if too_big(d.file_size) {
        return Some(Err(IMAGE_SIZE_REPLY));
    }
    Some(Ok(d.file_id.clone()))
}

fn file_part(name: String, mime: &str, data: Vec<u8>) -> FilePart {
    FilePart {
        filename: format!("image.{}", ci::ext(mime)),
        name,
        mime: mime.to_owned(),
        data,
    }
}

fn sent_ids(v: &Value) -> Vec<i64> {
    match v {
        Value::Array(a) => a.iter().filter_map(|m| m["message_id"].as_i64()).collect(),
        _ => v["message_id"].as_i64().into_iter().collect(),
    }
}

impl Bridge {
    async fn form(
        &self,
        c: &Config,
        method: &str,
        fields: &[(&str, String)],
        files: &[FilePart],
    ) -> Result<Value, Error> {
        let res = self.form_once(c, method, fields, files).await;
        match &res {
            Err(e) if e.api().is_some_and(|a| a.code == HTTP_TOO_MANY) => {
                self.form_once(c, method, fields, files).await
            }
            _ => res,
        }
    }

    async fn form_once(
        &self,
        c: &Config,
        method: &str,
        fields: &[(&str, String)],
        files: &[FilePart],
    ) -> Result<Value, Error> {
        self.enter(c, Lane::Chat).await?;
        let cl = self.client(c);
        self.heed_limit(
            with_deadline(method, UPLOAD_TIMEOUT, cl.call_form(method, fields, files)).await,
        )
    }

    pub(crate) async fn fetch_images(&self, list: &[ChatImage]) -> (Vec<(String, Vec<u8>)>, usize) {
        let mut got = Vec::new();
        let mut lost = 0;
        for im in list.iter().take(ci::MAX_IMAGES) {
            let host = Arc::clone(&self.host);
            let (node, id) = (im.node.clone(), im.id.clone());
            let r = tokio::task::spawn_blocking(move || host.chat_image(&node, &id))
                .await
                .ok()
                .flatten();
            match r {
                Some(v) if ci::MIMES.contains(&v.0.as_str()) => got.push(v),
                _ => lost += 1,
            }
        }
        (got, lost)
    }

    #[allow(clippy::too_many_arguments)]
    pub(crate) async fn post_images(
        &self,
        c: &Config,
        p: &ChatPost,
        thread: i64,
        head: &str,
        text: &str,
        sound: bool,
        reply: Option<i64>,
        imgs: &[(String, Vec<u8>)],
    ) -> Option<(bool, bool)> {
        let limit = if p.reply.is_empty() {
            CAPTION_TEXT_MAX
        } else {
            CAPTION_TEXT_MAX - QUOTE_RESERVE
        };
        let caption = (units(text) <= limit).then(|| {
            if text.trim().is_empty() {
                head.to_owned()
            } else {
                format!("{head}\n{}", chat_md_html(text))
            }
        });
        let mut cap = caption.clone();
        let mut sent = false;
        let (photos, mut docs): (Vec<_>, Vec<_>) =
            imgs.iter().partition(|(mime, _)| mime != ci::MIME_GIF);
        let base = |sent: bool| {
            let mut f = vec![
                ("chat_id", c.user_id.to_string()),
                ("message_thread_id", thread.to_string()),
                ("disable_notification", (!sound || sent).to_string()),
            ];
            if let Some(id) = reply.filter(|_| !sent) {
                f.push(("reply_parameters", json!({"message_id": id}).to_string()));
            }
            f
        };
        let gone = |e: &Error| reply.is_some() && reply_missing(e);
        let with_cap = |mut f: Vec<(&'static str, String)>, cap: &Option<String>| {
            if let Some(t) = cap {
                f.push(("caption", t.clone()));
                f.push(("parse_mode", "HTML".to_owned()));
            }
            f
        };
        let res = match photos.len() {
            0 => None,
            1 => {
                let (mime, data) = photos[0];
                let files = [file_part("photo".into(), mime, data.clone())];
                Some(
                    self.form(c, "sendPhoto", &with_cap(base(sent), &cap), &files)
                        .await,
                )
            }
            _ => {
                let media: Vec<Value> = (0..photos.len())
                    .map(|i| {
                        let mut m = json!({"type": "photo", "media": format!("attach://f{i}")});
                        if i == 0
                            && let Some(t) = &cap
                        {
                            m["caption"] = json!(t);
                            m["parse_mode"] = json!("HTML");
                        }
                        m
                    })
                    .collect();
                let files: Vec<FilePart> = photos
                    .iter()
                    .enumerate()
                    .map(|(i, (mime, data))| file_part(format!("f{i}"), mime, data.clone()))
                    .collect();
                let mut f = base(sent);
                f.push(("media", Value::Array(media).to_string()));
                Some(self.form(c, "sendMediaGroup", &f, &files).await)
            }
        };
        match res {
            Some(Ok(v)) => {
                self.remember(p, &v);
                sent = true;
                cap = None;
            }
            Some(Err(e)) if gone(&e) => return None,
            Some(Err(e)) => {
                infof!(None, "telegram: 사진을 보내지 못해 파일로 보낸다: {e}");
                docs.splice(0..0, photos);
            }
            None => {}
        }
        for (mime, data) in docs {
            let files = [file_part("document".into(), mime, data.clone())];
            match self
                .form(c, "sendDocument", &with_cap(base(sent), &cap), &files)
                .await
            {
                Ok(v) => {
                    self.remember(p, &v);
                    sent = true;
                    cap = None;
                }
                Err(e) if !sent && gone(&e) => return None,
                Err(e) => infof!(None, "telegram: 이미지를 보내지 못했다: {e}"),
            }
        }
        Some((sent, caption.is_some() && cap.is_none()))
    }

    fn remember(&self, p: &ChatPost, v: &Value) {
        for id in sent_ids(v) {
            self.pair_post(p, id);
        }
    }

    async fn fetch_tg(&self, c: &Config, file_id: &str) -> Result<Vec<u8>, &'static str> {
        let cl = self.client(c);
        let p = json!({"file_id": file_id});
        let f: TgFile = with_deadline("getFile", CALL_TIMEOUT, cl.call("getFile", Some(&p)))
            .await
            .map_err(|_| IMAGE_FETCH_REPLY)?;
        if too_big(f.file_size) {
            return Err(IMAGE_SIZE_REPLY);
        }
        let b = with_deadline(
            "file",
            UPLOAD_TIMEOUT,
            cl.download(&f.file_path, ci::MAX_BYTES + 1),
        )
        .await
        .map_err(|_| IMAGE_FETCH_REPLY)?;
        match ci::probe(&b) {
            Ok(_) => Ok(b),
            Err(ci::ImageError::TooLarge) => Err(IMAGE_SIZE_REPLY),
            Err(ci::ImageError::Unsupported) => Err(IMAGE_TYPE_REPLY),
        }
    }

    pub(super) async fn topic_media(
        &self,
        c: &Config,
        m: &Message,
        room: String,
        call: Vec<String>,
        reply: String,
    ) -> bool {
        let fid = match media_of(m) {
            Some(Ok(f)) => f,
            Some(Err(why)) => {
                self.thread_reply(c, m, why).await;
                return false;
            }
            None => return false,
        };
        if !m.media_group_id.is_empty() {
            let first = {
                let mut g = self.lock();
                let a = g.albums.entry(m.media_group_id.clone()).or_default();
                let first = a.msgs.is_empty();
                a.room = room;
                if a.reply.is_empty() {
                    a.reply = reply;
                }
                for id in call {
                    if !a.call.contains(&id) {
                        a.call.push(id);
                    }
                }
                a.msgs.push(m.clone());
                first
            };
            if first {
                let tx = self.chat_tx.clone();
                let sleep = Arc::clone(&self.sleep.lock().unwrap_or_else(|x| x.into_inner()));
                let gid = m.media_group_id.clone();
                tokio::spawn(async move {
                    sleep(ALBUM_WAIT).await;
                    let _ = tx.send(Item::Album(gid)).await;
                });
            }
            return true;
        }
        match self.fetch_tg(c, &fid).await {
            Ok(b) => {
                let out = Outgoing {
                    room,
                    text: m.caption.clone(),
                    call,
                    reply,
                    images: vec![b],
                    msgs: vec![m.message_id],
                };
                self.send_room(c, m, out).await
            }
            Err(why) => {
                self.thread_reply(c, m, why).await;
                false
            }
        }
    }

    pub(crate) async fn flush_album(&self, c: &Config, gid: &str) {
        let Some(a) = self.lock().albums.remove(gid) else {
            return;
        };
        let mut call = a.call;
        let mut reply = a.reply;
        for chunk in a.msgs.chunks(ci::MAX_IMAGES) {
            let mut images = Vec::new();
            let mut text = String::new();
            for m in chunk {
                if text.trim().is_empty() && !m.caption.trim().is_empty() {
                    text = m.caption.clone();
                }
                let got = match media_of(m) {
                    Some(Ok(fid)) => self.fetch_tg(c, &fid).await,
                    Some(Err(why)) => Err(why),
                    None => continue,
                };
                match got {
                    Ok(b) => images.push(b),
                    Err(why) => self.thread_reply(c, m, why).await,
                }
            }
            if images.is_empty() && text.trim().is_empty() {
                continue;
            }
            let call_now = if text.trim().is_empty() {
                Vec::new()
            } else {
                std::mem::take(&mut call)
            };
            let reply_now = std::mem::take(&mut reply);
            let out = Outgoing {
                room: a.room.clone(),
                text,
                call: call_now,
                reply: reply_now,
                images,
                msgs: chunk.iter().map(|m| m.message_id).collect(),
            };
            self.send_room(c, &chunk[0], out).await;
        }
    }
}

#[cfg(test)]
mod tests;
