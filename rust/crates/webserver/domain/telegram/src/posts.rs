use std::collections::{BTreeMap, VecDeque};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use otter_gocompat::oserr::go_error_string;
use otter_shared_otterenv::TELEGRAM_POSTS_FILE;
use otter_shared_otterlog::infof;

const FILE_MODE: u32 = 0o600;
pub(crate) const POSTS_MAX: usize = 1024;

pub(crate) fn posts_path(settings: &Path) -> PathBuf {
    settings.with_file_name(TELEGRAM_POSTS_FILE)
}

struct Pair {
    msg: i64,
    post: String,
    from: String,
}

#[derive(Default)]
struct Inner {
    path: PathBuf,
    rooms: BTreeMap<String, VecDeque<Pair>>,
    lines: Option<usize>,
}

pub(crate) struct PostMap {
    inner: Mutex<Inner>,
}

fn line(room: &str, p: &Pair) -> String {
    let mut s = serde_json::json!([room, p.msg, p.post, p.from]).to_string();
    s.push('\n');
    s
}

impl Inner {
    fn insert(&mut self, room: &str, p: Pair) {
        let list = self.rooms.entry(room.to_owned()).or_default();
        list.push_back(p);
        if list.len() > POSTS_MAX {
            list.pop_front();
        }
    }

    fn live(&self) -> usize {
        self.rooms.values().map(VecDeque::len).sum()
    }

    fn rewrite(&mut self) -> std::io::Result<()> {
        let mut data = String::new();
        for (room, list) in &self.rooms {
            for p in list {
                data.push_str(&line(room, p));
            }
        }
        otter_shared_platform::write_file_atomic(&self.path, data.as_bytes(), FILE_MODE)?;
        self.lines = Some(self.live());
        Ok(())
    }

    fn append(&mut self, row: &str) -> std::io::Result<()> {
        match self.lines {
            Some(n) if n < self.live() + POSTS_MAX => {
                let mut f = std::fs::OpenOptions::new().append(true).open(&self.path)?;
                f.write_all(row.as_bytes())?;
                self.lines = Some(n + 1);
                Ok(())
            }
            _ => self.rewrite(),
        }
    }

    fn settle(&mut self, res: std::io::Result<()>) {
        if let Err(e) = res {
            self.lines = None;
            infof!(
                None,
                "telegram: 글 짝을 쓰지 못했다: {}",
                go_error_string(&e)
            );
        }
    }
}

impl PostMap {
    pub(crate) fn open(path: &Path) -> PostMap {
        let mut g = Inner {
            path: path.to_path_buf(),
            ..Inner::default()
        };
        if let Ok(data) = std::fs::read(path) {
            let text = String::from_utf8_lossy(&data);
            let mut whole = text.is_empty() || text.ends_with('\n');
            let mut n = 0;
            for l in text.lines() {
                match serde_json::from_str::<(String, i64, String, String)>(l) {
                    Ok((room, msg, post, from)) => {
                        g.insert(&room, Pair { msg, post, from });
                        n += 1;
                    }
                    Err(_) => whole = false,
                }
            }
            g.lines = whole.then_some(n);
        }
        PostMap {
            inner: Mutex::new(g),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub(crate) fn remember(&self, room: &str, msg: i64, post: &str, from: &str) {
        if msg == 0 || (post.is_empty() && from.is_empty()) {
            return;
        }
        let p = Pair {
            msg,
            post: post.to_owned(),
            from: from.to_owned(),
        };
        let row = line(room, &p);
        let mut g = self.lock();
        g.insert(room, p);
        let res = g.append(&row);
        g.settle(res);
    }

    pub(crate) fn post(&self, room: &str, msg: i64) -> Option<(String, String)> {
        self.lock()
            .rooms
            .get(room)?
            .iter()
            .rev()
            .find(|p| p.msg == msg)
            .map(|p| (p.post.clone(), p.from.clone()))
    }

    pub(crate) fn message(&self, room: &str, post: &str) -> Option<i64> {
        if post.is_empty() {
            return None;
        }
        self.lock()
            .rooms
            .get(room)?
            .iter()
            .find(|p| p.post == post)
            .map(|p| p.msg)
    }

    pub(crate) fn forget(&self, room: &str) {
        let mut g = self.lock();
        if g.rooms.remove(room).is_some() {
            let res = g.rewrite();
            g.settle(res);
        }
    }
}

#[cfg(test)]
mod tests;
