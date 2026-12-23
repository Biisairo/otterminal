use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use otter_gocompat::json;
use otter_shared_agentadapter::valid_session_id;
use otter_shared_otterlog::errorf;
use serde::{Deserialize, Serialize};

use crate::{FILE_NAME, Session};

const SCHEMA_VERSION: i64 = 1;
const FILE_PERM: u32 = 0o600;

type Writer = Box<dyn Fn(&Path, &[u8], u32) -> io::Result<()> + Send + Sync>;
type Sessions = BTreeMap<String, Session>;

#[derive(Serialize)]
struct FileOut<'a> {
    #[serde(rename = "schemaVersion")]
    schema_version: i64,
    sessions: Vec<&'a Session>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct FileIn {
    sessions: Vec<Session>,
}

pub struct Store {
    path: PathBuf,
    write: Writer,
    writing: Mutex<()>,
    sessions: Mutex<Sessions>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl Store {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        Self {
            path: dir.into().join(FILE_NAME),
            write: Box::new(otter_shared_platform::write_state_file),
            writing: Mutex::new(()),
            sessions: Mutex::new(Sessions::new()),
        }
    }

    pub fn with_writer(
        mut self,
        f: impl Fn(&Path, &[u8], u32) -> io::Result<()> + Send + Sync + 'static,
    ) -> Self {
        self.write = Box::new(f);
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
                "[session] {FILE_NAME} 읽기 실패 — 빈 상태로 시작한다: {e}"
            );
            FileIn::default()
        });
        *lock(&self.sessions) = body
            .sessions
            .into_iter()
            .map(|s| (s.tool_id.clone(), s))
            .collect();
    }

    pub fn get(&self, tool: &str) -> Option<Session> {
        lock(&self.sessions).get(tool).cloned()
    }

    pub fn all(&self) -> Vec<Session> {
        lock(&self.sessions).values().cloned().collect()
    }

    fn change(&self, f: impl FnOnce(&mut Sessions)) -> Result<(), String> {
        let _w = lock(&self.writing);
        let mut next = lock(&self.sessions).clone();
        f(&mut next);
        if *lock(&self.sessions) == next {
            return Ok(());
        }
        let blob = json::marshal(&FileOut {
            schema_version: SCHEMA_VERSION,
            sessions: next.values().collect(),
        })
        .map_err(|e| e.to_string())?;
        (self.write)(&self.path, &blob, FILE_PERM).map_err(|e| e.to_string())?;
        *lock(&self.sessions) = next;
        Ok(())
    }

    pub fn note(&self, tool: &str, agent: &str, session_id: &str) -> Result<(), String> {
        if tool.is_empty() || agent.is_empty() || !valid_session_id(session_id) {
            return Ok(());
        }
        self.change(|all| {
            all.insert(
                tool.to_owned(),
                Session {
                    tool_id: tool.to_owned(),
                    agent: agent.to_owned(),
                    session_id: session_id.to_owned(),
                    closed: false,
                },
            );
        })
    }

    pub fn close(&self, tool: &str, session_id: &str) -> Result<(), String> {
        self.change(|all| {
            if let Some(s) = all.get_mut(tool).filter(|s| s.session_id == session_id) {
                s.closed = true;
            }
        })
    }

    pub fn prune(&self, keep: impl Fn(&str) -> bool) -> Result<(), String> {
        let gone: Vec<String> = self
            .all()
            .into_iter()
            .map(|s| s.tool_id)
            .filter(|t| !keep(t))
            .collect();
        self.change(|all| all.retain(|t, _| !gone.contains(t)))
    }
}
