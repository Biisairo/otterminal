use std::path::Path;
use std::process::Command;

use otter_gocompat::filepath;
use otter_gocompat::oserr::{go_error_string, path_error};
use otter_shared_otterenv as otterenv;

use crate::homelayout::RESTART_LOG_FILE;
use crate::options::{ENV_HOST, ENV_PORT, ENV_RESTART_RUNNER, ENV_TOOL_ID};
use crate::start::open_log;

pub fn restart_log(home: &str) -> String {
    filepath::join(&[home, RESTART_LOG_FILE])
}

pub(crate) fn relaunch_command(exe: &Path, home: &str) -> Command {
    let mut cmd = Command::new(exe);
    cmd.args(["start", "--home", home])
        .env(ENV_RESTART_RUNNER, "1");
    for k in [ENV_TOOL_ID, ENV_PORT, otterenv::ENV_PORT, ENV_HOST] {
        cmd.env_remove(k);
    }
    cmd
}

pub fn relaunch_ready(exe: &Path) -> Result<(), String> {
    let meta = std::fs::metadata(exe)
        .map_err(|e| go_error_string(&path_error("stat", &exe.to_string_lossy(), e)))?;
    if meta.is_file() && executable(&meta) {
        Ok(())
    } else {
        Err(format!("{} 을 실행할 수 없습니다", exe.display()))
    }
}

#[cfg(unix)]
fn executable(meta: &std::fs::Metadata) -> bool {
    use std::os::unix::fs::PermissionsExt;
    meta.permissions().mode() & 0o111 != 0
}

#[cfg(not(unix))]
fn executable(_meta: &std::fs::Metadata) -> bool {
    true
}

pub fn relaunch(exe: &Path, home: &str) -> Result<u32, String> {
    let path = restart_log(home);
    let log = open_log(&path).map_err(|e| go_error_string(&path_error("open", &path, e)))?;
    otter_shared_platform::current()
        .process
        .spawn_detached(&mut relaunch_command(exe, home), Some(&log))
        .map_err(|e| format!("{}: {}", exe.display(), go_error_string(&e)))
}
