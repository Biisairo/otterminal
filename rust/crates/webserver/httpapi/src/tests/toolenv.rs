use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use otter_shared_pollwait::Signal;
use otter_webserver_hub::{AttnTracker, CommandBroker, CommandHub};
use otter_webserver_seam_toolaccess::{
    Error, ToolInfo, ToolReader, WorkspaceEntry, WorkspaceReader,
};

use super::fakes::{FakeBroker, FakeHub, FakeWork};
use crate::{Deps, Server};

const WS: &str = r#"{"windows":[{"id":"win-1","layout":{"tabs":[{"id":"tab-a"},{"id":"tab-b"},{"id":"tab-c"},{"id":"tab-x"}]}}]}"#;

#[derive(Default)]
pub(crate) struct EnvIo {
    pub(crate) has: Mutex<HashMap<String, bool>>,
    pub(crate) pastes: Mutex<Vec<(String, bool, String)>>,
}

impl EnvIo {
    pub(crate) fn set_has(&self, id: &str, v: bool) {
        self.has.lock().unwrap().insert(id.to_owned(), v);
    }
}

impl ToolReader for EnvIo {
    fn list(&self) -> Vec<ToolInfo> {
        Vec::new()
    }
    fn has(&self, id: &str) -> bool {
        self.has.lock().unwrap().get(id).copied().unwrap_or(false)
    }
    fn snapshot(&self, _: &str) -> Option<(Vec<u8>, i64)> {
        None
    }
    fn screen_text(&self, _: &str, _: usize) -> Option<String> {
        None
    }
    fn send_paste(&self, id: &str, text: &[u8], submit: bool) -> Result<(), Error> {
        self.pastes.lock().unwrap().push((
            id.to_owned(),
            submit,
            String::from_utf8_lossy(text).into_owned(),
        ));
        Ok(())
    }
    fn size(&self, _: &str) -> String {
        "80x24".to_owned()
    }
}

#[derive(Default)]
pub(crate) struct EnvIndex {
    pub(crate) resolve: HashMap<String, String>,
    pub(crate) labels: HashMap<String, String>,
    pub(crate) entries: Mutex<Vec<WorkspaceEntry>>,
    pub(crate) sig: Signal,
}

impl WorkspaceReader for EnvIndex {
    fn resolve(&self, id: &str) -> Result<String, Error> {
        self.resolve_strict(id)
    }
    fn resolve_strict(&self, id: &str) -> Result<String, Error> {
        if let Some(v) = self.resolve.get(id) {
            return Ok(v.clone());
        }
        if self.labels.contains_key(&id.to_uppercase()) {
            return Err(Box::new(otter_shared_workspace::Error::LabelRejected(
                id.to_owned(),
            )));
        }
        Err(format!("not found: {id}").into())
    }
    fn entries(&self) -> Vec<WorkspaceEntry> {
        self.entries.lock().unwrap().clone()
    }
    fn coordinate_of(&self, id: &str) -> Result<String, Error> {
        Ok(id.to_owned())
    }
    fn is_known_tab_id(&self, _: &str) -> bool {
        false
    }
    fn changes(&self) -> otter_shared_pollwait::Changed {
        self.sig.c()
    }
}

pub(crate) struct ToolEnv {
    pub(crate) _dir: tempfile::TempDir,
    pub(crate) srv: Arc<Server>,
    pub(crate) hub: Arc<FakeHub>,
    pub(crate) io: Arc<EnvIo>,
    pub(crate) cmds: Arc<FakeBroker>,
}

fn entry(tool: &str, tab: &str, win: &str) -> WorkspaceEntry {
    WorkspaceEntry {
        tool_id: tool.to_owned(),
        tab_uuid: tab.to_owned(),
        window_uuid: win.to_owned(),
        ..WorkspaceEntry::default()
    }
}

pub(crate) fn tool_env(f: impl FnOnce(&mut Deps)) -> ToolEnv {
    tool_env_with(f, |_| {})
}

/// `tool_env` 에 서버 하나의 값(복구 판정기 같은 시험 자리)을 바꾸는 손을 더한다.
pub(crate) fn tool_env_with(f: impl FnOnce(&mut Deps), tweak: impl FnOnce(&mut Server)) -> ToolEnv {
    let dir = tempfile::tempdir().unwrap();
    let hub = Arc::new(FakeHub::default());
    let io = Arc::new(EnvIo::default());
    let mut idx = EnvIndex::default();
    idx.labels
        .insert("W1.P1.T1".to_owned(), "tool-a".to_owned());
    for id in ["tool-a", "tool-b", "tool-c", "tool-d", "tool-e", "tool-f"] {
        hub.seed(id, id);
        idx.resolve.insert(id.to_owned(), id.to_owned());
        if id != "tool-d" {
            io.set_has(id, true);
        }
    }
    for x in ["a", "b", "c", "e", "f"] {
        idx.resolve.insert(format!("tab-{x}"), format!("tool-{x}"));
    }
    *idx.entries.lock().unwrap() = vec![
        entry("tool-a", "tab-a", "win-1"),
        entry("tool-b", "tab-b", "win-1"),
        entry("tool-c", "tab-c", "win-1"),
        entry("tool-x", "tab-x", "win-1"),
        entry("tool-e", "tab-e", "win-2"),
        entry("tool-f", "tab-f", "win-2"),
    ];
    let idx = Arc::new(idx);
    let cmds = Arc::new(FakeBroker::default());
    let ws = Arc::new(FakeWork::with(WS, 1));
    let tracker_hub: Arc<dyn CommandBroker> = CommandHub::new();
    let mut deps = Deps {
        tools: Some(hub.clone()),
        tool_io: Some(io.clone()),
        work_index: Some(idx.clone()),
        commands: Some(cmds.clone()),
        work: Some(ws.clone()),
        attn_tracker: Some(AttnTracker::new(tracker_hub, 0)),
        ..Deps::default()
    };
    f(&mut deps);
    let cfg = crate::Config {
        data_dir: dir.path().join("data"),
        ..crate::Config::default()
    };
    let srv = Server::new_with(cfg, deps, tweak);
    ToolEnv {
        _dir: dir,
        srv,
        hub,
        io,
        cmds,
    }
}
