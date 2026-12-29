use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_shared_otterenv::agent_hooks_dir_in;

use crate::handoff::{SKILL, SKILLS_DIR};
use crate::homes::{self, ORIGIN_FILE, follow, link};
use crate::launch::LaunchCtx;

pub(crate) const HOME_ENV: &str = "CODEX_HOME";
pub(crate) const SQLITE_ENV: &str = "CODEX_SQLITE_HOME";
const DEFAULT_DIR: &str = ".codex";
const SKILLS: &str = "skills";
const STORE_KEY: &str = "cli_auth_credentials_store";
const OWN_ENTRIES: &[&str] = &[ORIGIN_FILE, SKILLS, ".tmp", ".sandbox_migration"];
const FILES: &[&str] = &[
    "auth.json",
    "auth.lock",
    "config.toml",
    "history.jsonl",
    "installation_id",
    "session_index.jsonl",
    "session_index.jsonl.lock",
    "AGENTS.md",
    ".credentials.json",
];
const DIRS: &[&str] = &[
    "sessions",
    "archived_sessions",
    "thread-writer-locks",
    "log",
    "shell_snapshots",
    "tui-thread-reference-capabilities",
];

pub(crate) fn origin(c: &LaunchCtx<'_>) -> PathBuf {
    homes::origin(c, HOME_ENV, DEFAULT_DIR)
}

pub(crate) fn overlay_env(c: &LaunchCtx<'_>, agent: &str) -> Vec<(String, String)> {
    let origin = origin(c);
    if keyring_login(c, &origin) {
        return Vec::new();
    }
    let dir = homes::dir_for(c, agent, &origin);
    if build(&origin, &dir, &skill_of(c)).is_err() {
        return Vec::new();
    }
    let mut env = vec![(HOME_ENV.to_owned(), dir.to_string_lossy().into_owned())];
    if (c.env)(SQLITE_ENV).trim().is_empty() {
        env.push((SQLITE_ENV.to_owned(), origin.to_string_lossy().into_owned()));
    }
    env
}

pub(crate) fn has_skill(c: &LaunchCtx<'_>, tab_env: &[(String, String)]) -> bool {
    tab_env
        .iter()
        .find(|(k, _)| k == HOME_ENV)
        .and_then(|(_, home)| fs::read_link(Path::new(home).join(SKILLS).join(SKILL)).ok())
        .is_some_and(|to| to == skill_of(c))
}

fn skill_of(c: &LaunchCtx<'_>) -> PathBuf {
    agent_hooks_dir_in(&c.bin()).join(SKILLS_DIR).join(SKILL)
}

fn keyring_login(c: &LaunchCtx<'_>, origin: &Path) -> bool {
    let config = fs::read_to_string(origin.join("config.toml")).unwrap_or_default();
    config
        .lines()
        .chain(c.args.iter().map(String::as_str))
        .any(outside_file)
}

fn outside_file(line: &str) -> bool {
    let Some((key, value)) = line.split_once('=') else {
        return false;
    };
    let key = key.rsplit('.').next().unwrap_or(key);
    let key = key.trim_start_matches("--config").trim_start_matches("-c");
    if key.trim().trim_matches(['"', '\'']) != STORE_KEY {
        return false;
    }
    let value = value.split('#').next().unwrap_or_default();
    value.trim().trim_matches(['"', '\'']) != "file"
}

fn build(origin: &Path, dir: &Path, skill: &Path) -> io::Result<()> {
    fs::create_dir_all(dir.join(SKILLS))?;
    for name in DIRS {
        fs::create_dir_all(origin.join(name))?;
    }
    homes::mark(origin, dir)?;
    for name in FILES {
        link(&origin.join(name), &dir.join(name), false)?;
    }
    for name in DIRS {
        link(&origin.join(name), &dir.join(name), true)?;
    }
    follow(origin, dir, &|name| {
        OWN_ENTRIES.contains(&name) || FILES.contains(&name) || DIRS.contains(&name)
    })?;
    follow(&origin.join(SKILLS), &dir.join(SKILLS), &|_| false)?;
    if skill.is_dir() && !origin.join(SKILLS).join(SKILL).exists() {
        link(skill, &dir.join(SKILLS).join(SKILL), true)?;
    }
    Ok(())
}
