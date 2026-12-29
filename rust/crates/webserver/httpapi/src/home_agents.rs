#[cfg(unix)]
use std::fs::File;
use std::io;
#[cfg(unix)]
use std::os::unix::fs::FileExt;
use std::path::Path;
#[cfg(unix)]
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};
#[cfg(unix)]
use std::time::{Duration, Instant};

use otter_shared_agentadapter::{self as agentadapter, Adapter};
use otter_shared_otterenv::HOLT_DIR;
use otter_shared_otterlog::{infof, warnf};
use otter_shared_toolhub::{DEFAULT_COLS, DEFAULT_ROWS, Placement};
use otter_shared_toolipc::{FEATURE_HOME, RECORD_HOME};
use otter_webserver_domain_telegram::{HomeAgent, HomeError};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use crate::tools_api::TOOL_KILL_GRACE;
use crate::usage::{from_unix_milli, lock, unix_milli};
use crate::{Server, ToolError};

const FOLDER_MODE: u32 = 0o700;
#[cfg(unix)]
const SHELL_PATH_WAIT: Duration = Duration::from_secs(3);
#[cfg(unix)]
const SHELL_PATH_POLL: Duration = Duration::from_millis(50);
#[cfg(unix)]
const SHELL_PATH_MARK: &str = "otterminal-path:";
pub(crate) const FIRST_PROMPT: &str =
    "[otterminal] 텔레그램에서 열렸다. 스스로 일을 시작하지 말고 사용자의 글을 기다린다.";

#[derive(Default)]
pub(crate) struct HomeAux {
    gate: Mutex<()>,
    pub(crate) path: OnceLock<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub(crate) struct HomeMark {
    pub(crate) agent: String,
    pub(crate) at: i64,
}

fn ready_folder(dir: &Path) -> io::Result<()> {
    match std::fs::symlink_metadata(dir) {
        Ok(m) if m.is_dir() => Ok(()),
        Ok(_) => Err(io::ErrorKind::NotADirectory.into()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            otter_gocompat::oserr::mkdir_all(&dir.to_string_lossy(), FOLDER_MODE)
        }
        Err(e) => Err(e),
    }
}

fn search_path(bin: &Path) -> String {
    let own = [otter_shared_otterenv::ENV_AGENT_BIN_DIR, "PATH"]
        .into_iter()
        .filter_map(std::env::var_os);
    let dirs: Vec<_> = own
        .chain(shell_path(bin).map(Into::into))
        .flat_map(|p| std::env::split_paths(&p).collect::<Vec<_>>())
        .collect();
    std::env::join_paths(dirs)
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default()
}

#[cfg(unix)]
pub(crate) fn shell_path(bin: &Path) -> Option<String> {
    let host = otter_shared_platform::current();
    let spec = host.shell.shell(bin);
    let out = otter_shared_platform::anon_file(&std::env::temp_dir()).ok()?;
    let mut cmd = Command::new(spec.path);
    cmd.args(spec.args)
        .args(["-i", "-c"])
        .arg(format!("printf '\\n%s%s\\n' '{SHELL_PATH_MARK}' \"$PATH\""))
        .envs(spec.env.iter().filter_map(|kv| kv.split_once('=')))
        .stdin(Stdio::null())
        .stdout(out.try_clone().ok()?)
        .stderr(Stdio::null());
    let group = host.process.new_group(&mut cmd);
    let mut child = cmd.spawn().ok()?;
    let _ = group.bind(&child);
    let found = wait_path(&out);
    let _ = match found {
        Some(_) => child.kill(),
        None => group.kill(),
    };
    let _ = child.wait();
    found
}

#[cfg(unix)]
fn wait_path(out: &File) -> Option<String> {
    let until = Instant::now() + SHELL_PATH_WAIT;
    while Instant::now() < until {
        std::thread::sleep(SHELL_PATH_POLL);
        let size = usize::try_from(out.metadata().ok()?.len()).ok()?;
        let mut text = vec![0; size];
        out.read_exact_at(&mut text, 0).ok()?;
        let text = String::from_utf8_lossy(&text);
        let line = text
            .split_once(SHELL_PATH_MARK)
            .and_then(|(_, rest)| rest.split_once('\n'));
        if let Some((path, _)) = line {
            return Some(path.to_owned());
        }
    }
    None
}

#[cfg(not(unix))]
fn shell_path(_: &Path) -> Option<String> {
    None
}

fn start_line(ad: &Adapter) -> String {
    let start = ad.launch.join(" ");
    if ad.queue.is_none() {
        return start;
    }
    let shell = otter_shared_platform::current().shell;
    format!("{start} {}", shell.quote(FIRST_PROMPT))
}

impl Server {
    pub(crate) fn home_installed(&self, ad: &Adapter) -> bool {
        let bin = self.cfg.data_dir.join(otter_shared_otterenv::BIN_DIR);
        ad.installed_in(self.home.path.get_or_init(|| search_path(&bin)))
    }

    pub(crate) fn home_choices(&self) -> Vec<String> {
        agentadapter::ids()
            .into_iter()
            .filter(|id| agentadapter::get(id).is_ok_and(|ad| self.home_installed(ad)))
            .map(str::to_owned)
            .collect()
    }

    pub(crate) fn home_name(&self, tool: &str) -> Option<String> {
        lock(&self.agents.homes)
            .get(tool)
            .map(|m| format!("{HOLT_DIR} · {}", m.agent))
    }

    pub(crate) fn home_agents(&self) -> Vec<HomeAgent> {
        let marks = lock(&self.agents.homes).clone();
        if marks.is_empty() {
            return Vec::new();
        }
        let Some(hub) = self.tools(None) else {
            return Vec::new();
        };
        hub.background_list()
            .into_iter()
            .filter_map(|row| {
                let mark = marks.get(&row.tool_id)?;
                let act = self.attention().activity(&row.tool_id).unwrap_or_default();
                Some(HomeAgent {
                    name: format!("{HOLT_DIR} · {}", mark.agent),
                    agent: mark.agent.clone(),
                    since: from_unix_milli(mark.at),
                    state: act.state,
                    failed: act.failed,
                    linked: false,
                    tool: row.tool_id,
                })
            })
            .collect()
    }

    pub(crate) fn open_home(&self, id: &str) -> Result<String, HomeError> {
        let _gate = lock(&self.home.gate);
        let ad = agentadapter::get(id)
            .ok()
            .filter(|ad| self.home_installed(ad))
            .ok_or(HomeError::Failed)?;
        let hub = self
            .tools(None)
            .filter(|h| h.connected() && h.has_feature(FEATURE_HOME))
            .ok_or(HomeError::NotReady)?;
        if !self.home_agents().is_empty() {
            return Err(HomeError::Taken);
        }
        let dir = self.cfg.data_dir.join(HOLT_DIR);
        ready_folder(&dir).map_err(|e| {
            warnf!(None, "[home] 에이전트 홈을 쓸 수 없다: {e}");
            HomeError::Folder
        })?;
        let cwd = dir.to_str().ok_or(HomeError::Folder)?;
        let tool = hub
            .create(cwd, DEFAULT_COLS, DEFAULT_ROWS, &Placement::default())
            .map_err(|e| {
                warnf!(None, "[home] agent={id} 를 열지 못했다: {e}");
                match e {
                    ToolError::ToolCap(_) => HomeError::Full,
                    _ => HomeError::Failed,
                }
            })?
            .id;
        self.mark_home(
            &tool,
            Some(HomeMark {
                agent: ad.id.to_owned(),
                at: unix_milli(OffsetDateTime::now_utc()),
            }),
        );
        let shell = otter_shared_platform::current().shell;
        let is_started = hub.set_background(&tool, true)
            && [format!("cd {}", shell.quote(cwd)), start_line(ad)]
                .iter()
                .all(|line| self.deliver_to_tool(&tool, line, true).is_ok());
        if !is_started {
            warnf!(None, "[home] agent={id} tool={tool} 를 시작하지 못했다");
            let _ = hub.delete(&tool);
            self.mark_home(&tool, None);
            return Err(HomeError::Failed);
        }
        infof!(None, "[home] 열었다 agent={id} tool={tool}");
        self.broadcast_layout("tools_background_changed", None);
        Ok(tool)
    }

    pub(crate) fn close_home(&self, tool: &str) -> Result<(), HomeError> {
        let _gate = lock(&self.home.gate);
        let agent = self
            .home_agents()
            .into_iter()
            .find(|a| a.tool == tool)
            .ok_or(HomeError::Gone)?
            .agent;
        let hub = self.tools(None).ok_or(HomeError::NotReady)?;
        match hub.terminate(tool, TOOL_KILL_GRACE) {
            Ok(()) => {}
            Err(ToolError::NotFound(_)) => return Err(HomeError::Gone),
            Err(e) => {
                warnf!(None, "[home] agent={agent} tool={tool} 를 닫지 못했다: {e}");
                return Err(HomeError::Failed);
            }
        }
        infof!(None, "[home] 닫았다 agent={agent} tool={tool}");
        self.mark_home(tool, None);
        self.broadcast_layout("tools_background_changed", None);
        Ok(())
    }

    fn mark_home(&self, tool: &str, mark: Option<HomeMark>) {
        self.put_record(RECORD_HOME, tool, mark.as_ref());
        let mut homes = lock(&self.agents.homes);
        match mark {
            Some(m) => homes.insert(tool.to_owned(), m),
            None => homes.remove(tool),
        };
    }
}
