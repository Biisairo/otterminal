use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_shared_otterenv::{AGENT_HOMES_DIR, agent_hooks_dir_in};
use sha2::{Digest, Sha256};

use crate::handoff::{SKILL, SKILLS_DIR};
use crate::launch::LaunchCtx;

pub(crate) const HOME_ENV: &str = "CODEX_HOME";
pub(crate) const SQLITE_ENV: &str = "CODEX_SQLITE_HOME";
const DEFAULT_DIR: &str = ".codex";
const ORIGIN_FILE: &str = ".otterminal-origin";
const SKILLS: &str = "skills";
const LINK_TRIES: usize = 5;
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
    origin_of(c, &c.home.join(AGENT_HOMES_DIR))
}

pub(crate) fn overlay_env(c: &LaunchCtx<'_>) -> Vec<(String, String)> {
    let root = c.home.join(AGENT_HOMES_DIR);
    let origin = origin_of(c, &root);
    if keyring_login(c, &origin) {
        return Vec::new();
    }
    let dir = root.join(name_of(&origin));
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

fn origin_of(c: &LaunchCtx<'_>, root: &Path) -> PathBuf {
    let set = (c.env)(HOME_ENV);
    if set.is_empty() {
        return c.user_home.join(DEFAULT_DIR);
    }
    let set = PathBuf::from(set);
    if !set.starts_with(root) {
        return std::path::absolute(&set).unwrap_or(set);
    }
    fs::read_to_string(set.join(ORIGIN_FILE))
        .map_or_else(|_| c.user_home.join(DEFAULT_DIR), PathBuf::from)
}

fn name_of(origin: &Path) -> String {
    let sum = Sha256::digest(origin.to_string_lossy().as_bytes());
    let id: String = sum.iter().take(6).map(|b| format!("{b:02x}")).collect();
    format!("codex-{id}")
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
    let marker = dir.join(ORIGIN_FILE);
    otter_shared_platform::write_file_if_changed(
        &marker,
        origin.to_string_lossy().as_bytes(),
        0o644,
    )?;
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

fn follow(from: &Path, to: &Path, skip: &dyn Fn(&str) -> bool) -> io::Result<()> {
    for entry in fs::read_dir(to)? {
        let path = entry?.path();
        let known = path.file_name().is_some_and(|n| skip(&n.to_string_lossy()));
        if !known && path.is_symlink() && !path.exists() {
            unlink(&path)?;
        }
    }
    let entries = match fs::read_dir(from) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
        Err(e) => return Err(e),
    };
    for entry in entries {
        let entry = entry?;
        let name = entry.file_name();
        let target = entry.path();
        let at = to.join(&name);
        if skip(&name.to_string_lossy()) || !target.exists() {
            continue;
        }
        if at.exists() && !at.is_symlink() {
            continue;
        }
        link(&target, &at, target.is_dir())?;
    }
    Ok(())
}

fn link(target: &Path, at: &Path, is_dir: bool) -> io::Result<()> {
    let mut last = Ok(());
    for _ in 0..LINK_TRIES {
        match fs::read_link(at) {
            Ok(to) if to == target => return Ok(()),
            Ok(_) => unlink(at)?,
            Err(_) => {}
        }
        last = symlink(target, at, is_dir);
        if last.is_ok() {
            return last;
        }
    }
    last
}

fn unlink(at: &Path) -> io::Result<()> {
    match fs::remove_file(at).or_else(|_| fs::remove_dir(at)) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

#[cfg(unix)]
fn symlink(target: &Path, at: &Path, _is_dir: bool) -> io::Result<()> {
    std::os::unix::fs::symlink(target, at)
}

#[cfg(windows)]
fn symlink(target: &Path, at: &Path, is_dir: bool) -> io::Result<()> {
    if is_dir {
        std::os::windows::fs::symlink_dir(target, at)
    } else {
        std::os::windows::fs::symlink_file(target, at)
    }
}
