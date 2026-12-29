use std::fs;
use std::io;
use std::path::Path;

use otter_gocompat::oserr;

use crate::homes::{self, ORIGIN_FILE, follow, link};
use crate::launch::{LaunchAccount, LaunchCtx};

const DIR_ENV: &str = "PI_CODING_AGENT_DIR";
const DIR_FLAG: &str = "--agent-dir";
const DEFAULT_DIR: &str = ".pi/agent";
const ORIGIN_MODE: u32 = 0o700;
pub(crate) const LOGIN: &str = "auth.json";
const LOCK_SUFFIX: &str = ".lock";
const OWN_ENTRIES: &[&str] = &[
    ORIGIN_FILE,
    LOGIN,
    "oauth.json",
    "mcp.log",
    "mcp.log.1",
    "tmp",
];
const FILES: &[&str] = &[
    "settings.json",
    "models.json",
    "models-store.json",
    "keybindings.json",
    "trust.json",
    "mcp.json",
    "mcp-auth.json",
    "crashes.json",
];
const DIRS: &[&str] = &[
    "sessions",
    "extensions",
    "skills",
    "themes",
    "bin",
    "npm",
    "git",
];

pub(crate) fn asks_account(c: &LaunchCtx<'_>) -> bool {
    !homes::chosen_by_user(c, DIR_ENV)
        && !c
            .args
            .iter()
            .take_while(|a| *a != "--")
            .any(|a| a == DIR_FLAG)
}

pub(crate) fn overlay_env(c: &LaunchCtx<'_>, agent: &str) -> io::Result<Vec<(String, String)>> {
    let origin = homes::origin(c, DIR_ENV, DEFAULT_DIR);
    let dir = match &c.account {
        Some(account) => {
            let dir = homes::dir_for(c, agent, &origin);
            build(&origin, &dir, account)?;
            dir
        }
        None if (c.env)(DIR_ENV).is_empty() || !asks_account(c) => return Ok(Vec::new()),
        None => origin,
    };
    Ok(vec![(
        DIR_ENV.to_owned(),
        dir.to_string_lossy().into_owned(),
    )])
}

fn build(origin: &Path, dir: &Path, account: &LaunchAccount<'_>) -> io::Result<()> {
    oserr::mkdir_all(&origin.to_string_lossy(), ORIGIN_MODE)?;
    for name in DIRS {
        fs::create_dir_all(origin.join(name))?;
    }
    fs::create_dir_all(dir)?;
    homes::mark(origin, dir)?;
    link(account.login, &dir.join(LOGIN), false)?;
    for (names, is_dir) in [(FILES, false), (DIRS, true)] {
        for name in names {
            let at = dir.join(name);
            if at.is_symlink() || !at.exists() {
                link(&origin.join(name), &at, is_dir)?;
            }
        }
    }
    follow(origin, dir, &|name| {
        OWN_ENTRIES.contains(&name)
            || FILES.contains(&name)
            || DIRS.contains(&name)
            || name.ends_with(LOCK_SUFFIX)
    })
}
