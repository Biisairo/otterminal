use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};
use std::time::{SystemTime, UNIX_EPOCH};

use otter_gocompat::json;
use otter_shared_otterlog::errorf;
use serde::{Deserialize, Serialize};

use crate::{
    By, Error, FILE_NAME, Item, Op, Overview, State, Todo, delegate, notice, ops, overview,
};

const SCHEMA_VERSION: i64 = 1;
const FILE_PERM: u32 = 0o600;

type Writer = Box<dyn Fn(&Path, &[u8], u32) -> io::Result<()> + Send + Sync>;
type Watcher = Box<dyn Fn() + Send + Sync>;
type Clock = Box<dyn Fn() -> u64 + Send + Sync>;
type Todos = BTreeMap<String, Todo>;

#[derive(Serialize)]
struct FileOut<'a> {
    #[serde(rename = "schemaVersion")]
    schema_version: i64,
    todos: Vec<&'a Todo>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FileIn {
    todos: Vec<Todo>,
}

pub struct Store {
    path: PathBuf,
    write: Writer,
    writing: Mutex<()>,
    todos: Mutex<Todos>,
    watcher: OnceLock<Watcher>,
    now: Clock,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .ok()
        .and_then(|d| u64::try_from(d.as_millis()).ok())
        .unwrap_or_default()
}

fn stamp(old: &Todos, new: &mut Todos, now: u64) {
    let was: BTreeMap<&str, &Item> = old
        .values()
        .flat_map(|t| &t.items)
        .map(|i| (i.id.as_str(), i))
        .collect();
    for i in new.values_mut().flat_map(|t| &mut t.items) {
        match was.get(i.id.as_str()) {
            Some(w) if w.state == i.state => continue,
            Some(w) if w.state == State::Doing && w.since > 0 => {
                i.spent += now.saturating_sub(w.since);
            }
            _ => {}
        }
        i.since = now;
    }
}

fn delegators_in(all: &Todos, worker: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for o in all
        .get(worker)
        .into_iter()
        .flat_map(|t| &t.items)
        .filter_map(|i| i.origin.as_ref())
    {
        if !out.contains(&o.tool) {
            out.push(o.tool.clone());
        }
    }
    out
}

impl Store {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self {
            path: dir.into().join(FILE_NAME),
            write: Box::new(otter_shared_platform::write_state_file),
            writing: Mutex::new(()),
            todos: Mutex::new(Todos::new()),
            watcher: OnceLock::new(),
            now: Box::new(now_ms),
        }
    }

    pub fn on_change(&self, f: impl Fn() + Send + Sync + 'static) {
        let _ = self.watcher.set(Box::new(f));
    }

    fn tell_watcher(&self) {
        if let Some(f) = self.watcher.get() {
            f();
        }
    }

    pub fn with_writer(
        mut self,
        f: impl Fn(&Path, &[u8], u32) -> io::Result<()> + Send + Sync + 'static,
    ) -> Self {
        self.write = Box::new(f);
        self
    }

    #[cfg(test)]
    pub(crate) fn with_clock(mut self, f: impl Fn() -> u64 + Send + Sync + 'static) -> Self {
        self.now = Box::new(f);
        self
    }

    pub fn load(&self) {
        let _w = lock(&self.writing);
        let read = match fs::read(&self.path) {
            Ok(b) => json::unmarshal::<FileIn>(&b).map_err(|e| e.to_string()),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(FileIn::default()),
            Err(e) => Err(e.to_string()),
        };
        let body = read.unwrap_or_else(|e| {
            errorf!(
                None,
                "[todo] {FILE_NAME} 읽기 실패 — 빈 상태로 시작한다: {e}"
            );
            FileIn::default()
        });
        *lock(&self.todos) = body
            .todos
            .into_iter()
            .map(|mut t| {
                ops::restore_sent(&mut t);
                (t.tool_id.clone(), t)
            })
            .collect();
    }

    pub fn get(&self, tool: &str) -> Option<Todo> {
        lock(&self.todos).get(tool).cloned()
    }

    fn change<T>(&self, f: impl FnOnce(&mut Todos) -> Result<T, Error>) -> Result<T, Error> {
        let _w = lock(&self.writing);
        let mut next = lock(&self.todos).clone();
        let out = f(&mut next)?;
        {
            let cur = lock(&self.todos);
            if *cur == next {
                return Ok(out);
            }
            stamp(&cur, &mut next, (self.now)());
        }
        let blob = json::marshal(&FileOut {
            schema_version: SCHEMA_VERSION,
            todos: next.values().collect(),
        })
        .map_err(|e| Error::Write(e.to_string()))?;
        (self.write)(&self.path, &blob, FILE_PERM).map_err(|e| Error::Write(e.to_string()))?;
        *lock(&self.todos) = next;
        self.tell_watcher();
        Ok(out)
    }

    pub fn apply(&self, tool: &str, by: &By, op: Op) -> Result<Todo, Error> {
        let id = otter_shared_uuid::new_string();
        self.change(|all| {
            if !all.contains_key(tool) && !matches!(op, Op::Add { .. }) {
                return Err(Error::UnknownItem);
            }
            let t = all.entry(tool.to_owned()).or_insert_with(|| Todo {
                tool_id: tool.to_owned(),
                ..Todo::default()
            });
            let before = t.items.clone();
            ops::apply(t, by, op, &id)?;
            let now = t.clone();
            delegate::report(all, tool, &before);
            Ok(now)
        })
    }

    pub fn delegate(&self, from: &str, item: &str, rev: u64, to: &str) -> Result<(), Error> {
        let id = otter_shared_uuid::new_string();
        self.change(|all| delegate::delegate(all, from, item, rev, to, &id))
    }

    pub fn delegators(&self, worker: &str) -> Vec<String> {
        delegators_in(&lock(&self.todos), worker)
    }

    pub fn lose(&self, worker: &str, why: &str) -> Result<Vec<String>, Error> {
        self.change(|all| {
            let before = all.clone();
            delegate::lose(all, worker, why);
            Ok(delegators_in(all, worker)
                .into_iter()
                .filter(|t| before.get(t) != all.get(t))
                .collect())
        })
    }

    pub fn take_notice(&self, tool: &str) -> Result<Option<String>, Error> {
        self.change(|all| {
            let Some(t) = all.get_mut(tool) else {
                return Ok(None);
            };
            if t.pending.is_empty() || !t.sent.is_empty() {
                return Ok(None);
            }
            let text = notice::text(t);
            t.sent = std::mem::take(&mut t.pending);
            Ok(Some(text))
        })
    }

    pub fn untold(&self, tool: &str) -> bool {
        lock(&self.todos)
            .get(tool)
            .is_some_and(|t| !t.pending.is_empty() && t.sent.is_empty())
    }

    pub fn to_go_on(&self, tool: &str) -> Option<Vec<Item>> {
        lock(&self.todos)
            .get(tool)
            .filter(|t| !t.auto_off && ops::can_go_on(t))
            .map(|t| t.items.clone())
    }

    pub fn set_auto(&self, tool: &str, on: bool) -> Result<(), Error> {
        self.change(|all| {
            if on {
                if let Some(t) = all.get_mut(tool) {
                    t.auto_off = false;
                }
                return Ok(());
            }
            all.entry(tool.to_owned())
                .or_insert_with(|| Todo {
                    tool_id: tool.to_owned(),
                    ..Todo::default()
                })
                .auto_off = true;
            Ok(())
        })
    }

    pub fn settle_notice(&self, tool: &str, entered: bool) -> Result<(), Error> {
        let settle = |all: &mut Todos| {
            if let Some(t) = all.get_mut(tool) {
                if entered {
                    t.sent.clear();
                } else {
                    ops::restore_sent(t);
                }
            }
            Ok(())
        };
        let saved = self.change(settle);
        if saved.is_err() {
            let _w = lock(&self.writing);
            let _ = settle(&mut lock(&self.todos));
            self.tell_watcher();
        }
        saved
    }

    pub fn hand_over(&self, from: &str, to: &str) -> Result<(), Error> {
        self.change(|all| {
            if from == to {
                return Ok(());
            }
            delegate::relink(all, from, to);
            let Some(mut old) = all.remove(from) else {
                return Ok(());
            };
            ops::restore_sent(&mut old);
            ops::mark_moved(&mut old, from);
            if let Some(new) = all.remove(to) {
                old.items.extend(new.items);
                old.pending.extend(new.pending);
                old.sent.extend(new.sent);
                old.auto_off |= new.auto_off;
            }
            to.clone_into(&mut old.tool_id);
            all.insert(to.to_owned(), old);
            Ok(())
        })
    }

    pub fn overview(&self) -> Vec<Overview> {
        overview::of(&lock(&self.todos))
    }

    pub fn tools(&self) -> Vec<String> {
        lock(&self.todos).keys().cloned().collect()
    }

    pub fn prune(&self, keep: impl Fn(&str) -> bool) -> Result<(), Error> {
        let gone: Vec<String> = self.tools().into_iter().filter(|t| !keep(t)).collect();
        if gone.is_empty() {
            return Ok(());
        }
        self.change(|all| {
            all.retain(|t, _| !gone.contains(t));
            Ok(())
        })
    }
}
