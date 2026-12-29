use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};

use otter_webserver_domain_claudeacct::AliveFn;

const FILE: &str = "running.json";

pub(crate) struct Running {
    path: PathBuf,
    alive: AliveFn,
    pids: Mutex<BTreeMap<i32, String>>,
}

impl Running {
    pub(crate) fn open(dir: &Path, alive: AliveFn) -> Self {
        let path = dir.join(FILE);
        let pids = fs::read(&path)
            .ok()
            .and_then(|raw| serde_json::from_slice(&raw).ok())
            .unwrap_or_default();
        Self {
            path,
            alive,
            pids: Mutex::new(pids),
        }
    }

    pub(crate) fn note(&self, pid: i32, id: &str) -> std::io::Result<()> {
        let mut pids = self.pids.lock().unwrap_or_else(PoisonError::into_inner);
        pids.retain(|pid, _| (self.alive)(*pid));
        pids.insert(pid, id.to_owned());
        let raw = serde_json::to_vec(&*pids)?;
        otter_shared_platform::write_file_atomic(&self.path, &raw, crate::FILE_MODE)
    }

    pub(crate) fn has(&self, id: &str) -> bool {
        let pids = self.pids.lock().unwrap_or_else(PoisonError::into_inner);
        pids.iter().any(|(pid, a)| a == id && (self.alive)(*pid))
    }
}
