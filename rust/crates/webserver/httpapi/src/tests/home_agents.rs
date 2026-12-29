use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use otter_gocompat::json::RawMessage;
use otter_shared_toolipc::{ChatResult, FEATURE_HOME, RecordsResult, ToolRecords};
use otter_webserver_domain_telegram::{HomeError, Host};
use otter_webserver_hub::{AttnTracker, CommandBroker, CommandHub};
use otter_webserver_seam_toolaccess::{Error, ToolInfo, ToolReader, WorkspaceEntry};

use super::fakes::FakeHub;
use super::peer::FakeChat;
use super::support::{self, call};
use super::toolenv::EnvIndex;
use crate::home_agents::FIRST_PROMPT;
use crate::telegram_api::TelegramHost;
use crate::tools_api::TOOL_KILL_GRACE;
use crate::{ChatDaemon, Config, Deps, RecordSink, Server};

#[derive(Default)]
struct Io {
    typed: Mutex<Vec<(String, String, bool)>>,
    broken: bool,
}

impl ToolReader for Io {
    fn list(&self) -> Vec<ToolInfo> {
        Vec::new()
    }
    fn has(&self, _: &str) -> bool {
        true
    }
    fn snapshot(&self, _: &str) -> Option<(Vec<u8>, i64)> {
        None
    }
    fn screen_text(&self, _: &str, _: usize) -> Option<String> {
        None
    }
    fn send_paste(&self, id: &str, text: &[u8], submit: bool) -> Result<(), Error> {
        if self.broken {
            return Err("끊겼다".into());
        }
        let text = String::from_utf8_lossy(text).into_owned();
        self.typed
            .lock()
            .unwrap()
            .push((id.to_owned(), text, submit));
        Ok(())
    }
    fn size(&self, _: &str) -> String {
        String::new()
    }
}

#[derive(Default)]
struct Sink(Mutex<HashMap<String, String>>);

impl RecordSink for Sink {
    fn put(&self, kind: &str, tool: &str, v: Option<Vec<u8>>) {
        let v = v.map_or("null".to_owned(), |b| String::from_utf8(b).unwrap());
        self.0.lock().unwrap().insert(format!("{kind}/{tool}"), v);
    }
}

struct Env {
    dir: tempfile::TempDir,
    bin: tempfile::TempDir,
    srv: Arc<Server>,
    hub: Arc<FakeHub>,
    io: Arc<Io>,
    idx: Arc<EnvIndex>,
    sink: Arc<Sink>,
    tr: Arc<AttnTracker>,
}

impl Env {
    fn holt(&self) -> PathBuf {
        self.dir.path().join("holt")
    }
    fn host(&self) -> TelegramHost {
        TelegramHost(Arc::downgrade(&self.srv))
    }
    fn lines(&self) -> Vec<String> {
        let typed = self.io.typed.lock().unwrap();
        assert!(typed.iter().all(|(_, _, submit)| *submit));
        typed.iter().map(|(_, text, _)| text.clone()).collect()
    }
}

fn install(bin: &std::path::Path, name: &str) {
    let exe = bin.join(format!("{name}{}", std::env::consts::EXE_SUFFIX));
    std::fs::write(&exe, "#!/bin/sh\n").unwrap();
    #[cfg(unix)]
    std::fs::set_permissions(&exe, std::os::unix::fs::PermissionsExt::from_mode(0o755)).unwrap();
}

fn hub() -> FakeHub {
    FakeHub {
        tracks_bg: true,
        features: Mutex::new(HashSet::from([FEATURE_HOME.to_owned()])),
        ..FakeHub::default()
    }
}

const ONLINE: &str = r#"{"me":{"id":"fpA-u1"},"rooms":[],"online":{"nodes":[],"participants":[
 {"id":"fpA-h1","label":"mac/holt","kind":"agent","node":"fpA","online":true,"tool":"fake1"}]}}"#;

fn env_with(hub: FakeHub, io: Io) -> Env {
    let dir = tempfile::tempdir().unwrap();
    let bin = tempfile::tempdir().unwrap();
    for name in ["claude", "codex"] {
        install(bin.path(), name);
    }
    let (hub, io) = (Arc::new(hub), Arc::new(io));
    let (idx, sink) = (Arc::new(EnvIndex::default()), Arc::new(Sink::default()));
    let tr = AttnTracker::new(CommandHub::new() as Arc<dyn CommandBroker>, 0);
    let chat = Arc::new(FakeChat {
        ready: true,
        res: ChatResult {
            result: RawMessage(ONLINE.as_bytes().to_vec()),
            ..ChatResult::default()
        },
        ..FakeChat::default()
    });
    let srv = Server::new(
        Config {
            data_dir: dir.path().to_path_buf(),
            ..Config::default()
        },
        Deps {
            tools: Some(hub.clone()),
            tool_io: Some(io.clone()),
            work_index: Some(idx.clone()),
            records: Some(sink.clone()),
            attn_tracker: Some(tr.clone()),
            chat_daemon: Some(chat as Arc<dyn ChatDaemon>),
            ..Deps::default()
        },
    );
    srv.home
        .path
        .set(bin.path().to_str().unwrap().to_owned())
        .unwrap();
    Env {
        dir,
        bin,
        srv,
        hub,
        io,
        idx,
        sink,
        tr,
    }
}

fn env() -> Env {
    env_with(hub(), Io::default())
}

#[tokio::test]
async fn opens_a_login_shell_in_holt_and_types_only_the_command() {
    let e = env();
    let tool = e.host().home_open("claude").unwrap();
    let holt = e.holt();
    let (cwd, _, _, place) = e.hub.last.lock().unwrap().clone().unwrap();
    assert_eq!(cwd, holt.to_str().unwrap());
    assert_eq!(place, otter_shared_toolhub::Placement::default());
    let shell = otter_shared_platform::current().shell;
    assert_eq!(
        e.lines(),
        [
            format!("cd {}", shell.quote(holt.to_str().unwrap())),
            "claude".to_owned()
        ]
    );
    assert_eq!(e.hub.bg.lock().unwrap()[0].tool_id, tool);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(&holt).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o700);
    }
}

#[tokio::test]
async fn codex_gets_a_first_prompt() {
    let e = env();
    e.host().home_open("codex").unwrap();
    let shell = otter_shared_platform::current().shell;
    assert!(!FIRST_PROMPT.is_empty());
    assert_eq!(e.lines()[1], format!("codex {}", shell.quote(FIRST_PROMPT)));
}

#[tokio::test]
async fn only_installed_registered_agents_open() {
    let e = env();
    assert_eq!(e.host().home_choices(), ["claude", "codex"]);
    for id in ["omp", "sh", "", "claude --dangerously-skip-permissions"] {
        assert_eq!(e.host().home_open(id), Err(HomeError::Failed), "{id}");
    }
    assert!(e.hub.last.lock().unwrap().is_none());
    std::fs::remove_dir_all(e.bin.path()).unwrap();
    assert!(e.host().home_choices().is_empty());
}

#[tokio::test]
async fn a_folder_that_is_not_ours_is_refused() {
    let e = env();
    std::fs::write(e.holt(), "x").unwrap();
    assert_eq!(e.host().home_open("claude"), Err(HomeError::Folder));
    #[cfg(unix)]
    {
        std::fs::remove_file(e.holt()).unwrap();
        std::os::unix::fs::symlink(e.bin.path(), e.holt()).unwrap();
        assert_eq!(e.host().home_open("claude"), Err(HomeError::Folder));
    }
    assert!(e.hub.last.lock().unwrap().is_none(), "거절하고도 만들었다");
}

#[tokio::test]
async fn only_one_opens_even_when_pressed_together() {
    let e = env();
    let got: Vec<_> = std::thread::scope(|s| {
        let all: Vec<_> = (0..8)
            .map(|_| s.spawn(|| e.host().home_open("claude")))
            .collect();
        all.into_iter().map(|t| t.join().unwrap()).collect()
    });
    assert_eq!(got.iter().filter(|r| r.is_ok()).count(), 1, "{got:?}");
    assert_eq!(
        got.iter().filter(|r| **r == Err(HomeError::Taken)).count(),
        7
    );
}

#[tokio::test]
async fn failures_are_told_apart_and_leave_nothing() {
    let old = env_with(
        FakeHub {
            features: Mutex::default(),
            ..hub()
        },
        Io::default(),
    );
    assert_eq!(old.host().home_open("claude"), Err(HomeError::NotReady));
    let full = env_with(FakeHub { cap: true, ..hub() }, Io::default());
    assert_eq!(full.host().home_open("claude"), Err(HomeError::Full));
    let bad = env_with(
        FakeHub {
            create_err: Some("x".into()),
            ..hub()
        },
        Io::default(),
    );
    assert_eq!(bad.host().home_open("claude"), Err(HomeError::Failed));
    let cut = env_with(
        hub(),
        Io {
            broken: true,
            ..Io::default()
        },
    );
    assert_eq!(cut.host().home_open("claude"), Err(HomeError::Failed));
    assert_eq!(*cut.hub.deleted.lock().unwrap(), ["fake1"]);
    assert!(cut.host().homes().is_empty());
    assert_eq!(cut.sink.0.lock().unwrap()["home/fake1"], "null");
}

#[tokio::test]
async fn the_list_tells_state_and_link() {
    let e = env();
    let tool = e.host().home_open("claude").unwrap();
    let a = e.host().homes().remove(0);
    assert_eq!(
        (a.tool.as_str(), a.agent.as_str(), a.name.as_str()),
        (tool.as_str(), "claude", "holt · claude")
    );
    assert_eq!((a.state.as_str(), a.linked), ("", true));
    let age = time::OffsetDateTime::now_utc() - a.since;
    assert!(age.whole_seconds() < 60, "{age}");
    e.tr.set_activity(&tool, "working", "", "");
    assert_eq!(e.host().homes()[0].state, "working");
}

#[tokio::test]
async fn closes_only_what_it_opened_and_only_in_the_background() {
    let e = env();
    let tool = e.host().home_open("claude").unwrap();
    e.hub.seed("other", "other");
    crate::ToolHub::set_background(e.hub.as_ref(), "other", true);
    for id in ["other", "none"] {
        assert_eq!(e.host().home_close(id), Err(HomeError::Gone), "{id}");
    }
    crate::ToolHub::set_background(e.hub.as_ref(), &tool, false);
    assert!(e.host().homes().is_empty(), "창으로 꺼냈다");
    assert_eq!(e.host().home_close(&tool), Err(HomeError::Gone));
    assert!(e.hub.terminated.lock().unwrap().is_empty());
    let second = e.host().home_open("codex").unwrap();
    crate::ToolHub::set_background(e.hub.as_ref(), &tool, true);
    assert_eq!(e.host().homes().len(), 2);
    assert_eq!(e.host().home_open("claude"), Err(HomeError::Taken));
    for id in [&tool, &second] {
        assert_eq!(e.host().home_close(id), Ok(()));
    }
    assert_eq!(
        *e.hub.terminated.lock().unwrap(),
        [(tool, TOOL_KILL_GRACE), (second, TOOL_KILL_GRACE)]
    );
    assert!(e.host().homes().is_empty());
    assert!(e.holt().is_dir(), "폴더를 지웠다");
}

#[tokio::test]
async fn the_mark_survives_a_server_restart_with_the_tool() {
    let first = env();
    let tool = first.host().home_open("claude").unwrap();
    let raw = first.sink.0.lock().unwrap()[&format!("home/{tool}")].clone();
    let next = env();
    next.hub.seed(&tool, &tool);
    crate::ToolHub::set_background(next.hub.as_ref(), &tool, true);
    assert!(next.host().homes().is_empty());
    let snapshot = |tools| RecordsResult {
        tools: Some(tools),
        ..RecordsResult::default()
    };
    next.srv.apply_records(&snapshot(vec![ToolRecords {
        tool: tool.clone(),
        records: BTreeMap::from([("home".to_owned(), RawMessage(raw.into_bytes()))]),
        ..ToolRecords::default()
    }]));
    assert_eq!(next.host().homes()[0].tool, tool);
    next.srv.apply_records(&snapshot(Vec::new()));
    assert!(next.host().homes().is_empty(), "사라진 도구가 남았다");
}

#[tokio::test]
async fn it_is_named_holt_until_it_has_a_tab() {
    let e = env();
    let tool = e.host().home_open("claude").unwrap();
    let path = format!("/api/whoami?toolId={tool}");
    let r = call(&e.srv, "GET", &path, &[], "", support::LOCAL).await;
    assert_eq!(r.json()["tab"], "holt · claude", "{}", r.body);
    let loc = e.host().location(&tool);
    assert_eq!(
        (loc.tab.as_str(), loc.window.as_str()),
        ("holt · claude", "")
    );
    e.idx.entries.lock().unwrap().push(WorkspaceEntry {
        tool_id: tool.clone(),
        tab_name: "내 탭".into(),
        window_name: "창".into(),
        ..WorkspaceEntry::default()
    });
    assert_eq!(e.host().location(&tool).tab, "내 탭");
}

#[cfg(unix)]
fn tab_shell(rc: impl Fn(&std::path::Path) -> String) -> tempfile::TempDir {
    let bin = tempfile::tempdir().unwrap();
    let zsh = bin.path().join("zdotdir");
    std::fs::create_dir(&zsh).unwrap();
    for file in [zsh.join(".zshrc"), bin.path().join("bash-hook.sh")] {
        std::fs::write(file, rc(bin.path())).unwrap();
    }
    bin
}

#[cfg(unix)]
#[test]
fn installed_agents_are_looked_up_with_the_shell_of_a_tab() {
    let bin = tab_shell(|_| "export PATH=\"/only/in/a/tab:$PATH\"\n".to_owned());
    let path = crate::home_agents::shell_path(bin.path()).unwrap();
    assert!(
        std::env::split_paths(&path).any(|p| p == std::path::Path::new("/only/in/a/tab")),
        "{path}"
    );
}

#[cfg(unix)]
#[test]
fn a_shell_that_never_answers_is_ended_with_its_children() {
    let bin = tab_shell(|dir| {
        format!(
            "sleep 60 &\necho $! > '{}'\nwait\n",
            dir.join("child").display()
        )
    });
    assert_eq!(crate::home_agents::shell_path(bin.path()), None);
    let child = std::fs::read_to_string(bin.path().join("child")).unwrap();
    let pid = child.trim().parse().unwrap();
    let is_gone = (0..50).any(|_| {
        std::thread::sleep(std::time::Duration::from_millis(20));
        !otter_shared_platform::current().process.alive(pid)
    });
    assert!(is_gone, "rc 가 띄운 자식이 남았다: {child}");
}
