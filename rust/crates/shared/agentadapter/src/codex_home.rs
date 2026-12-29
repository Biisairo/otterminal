use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_shared_otterenv::agent_hooks_dir_in;

use crate::handoff::{SKILL, SKILLS_DIR};
use crate::homes::{self, ORIGIN_FILE, follow, link};
use crate::launch::{LaunchCtx, OwnLogin};

pub(crate) const HOME_ENV: &str = "CODEX_HOME";
pub(crate) const SQLITE_ENV: &str = "CODEX_SQLITE_HOME";
const DEFAULT_DIR: &str = ".codex";
const SKILLS: &str = "skills";
const STORE_KEY: &str = "cli_auth_credentials_store";
const CONFIG: &str = "config.toml";
pub(crate) const LOGIN: &str = "auth.json";
pub(crate) const OWN_LOGIN: OwnLogin = OwnLogin {
    dir_env: HOME_ENV,
    default_dir: DEFAULT_DIR,
    args: &["login"],
    config: (CONFIG, "cli_auth_credentials_store = \"file\"\n"),
    outside_file: keyring_config,
};
const KEYRING_REFUSAL: &str = "로그인을 키체인에 두는 설정이라 지정한 계정을 쓸 수 없음";
const OWN_ENTRIES: &[&str] = &[ORIGIN_FILE, SKILLS, ".tmp", ".sandbox_migration"];
const FILES: &[&str] = &[
    LOGIN,
    "auth.lock",
    CONFIG,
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

pub(crate) fn chosen_by_user(c: &LaunchCtx<'_>) -> bool {
    homes::chosen_by_user(c, HOME_ENV)
}

pub(crate) fn default_env(c: &LaunchCtx<'_>) -> Vec<(String, String)> {
    if (c.env)(HOME_ENV).is_empty() || chosen_by_user(c) {
        return Vec::new();
    }
    vec![home_var(&origin(c))]
}

pub(crate) fn leave_account(c: &LaunchCtx<'_>, agent: &str) -> Vec<(String, String)> {
    if Path::new(&(c.env)(HOME_ENV)) == homes::dir_for(c, agent, &origin(c)) {
        return Vec::new();
    }
    default_env(c)
}

pub(crate) fn account_env(
    c: &LaunchCtx<'_>,
    agent: &str,
) -> io::Result<Option<Vec<(String, String)>>> {
    let Some(account) = &c.account else {
        return Ok(None);
    };
    let origin = origin(c);
    if keyring_login(c, &origin) {
        if account.pinned {
            return Err(io::Error::new(io::ErrorKind::Unsupported, KEYRING_REFUSAL));
        }
        return Ok(None);
    }
    home_env(c, agent, &origin, account.login).map(Some)
}

pub(crate) fn overlay_env(c: &LaunchCtx<'_>, agent: &str) -> Option<Vec<(String, String)>> {
    let origin = origin(c);
    if keyring_login(c, &origin) {
        return None;
    }
    home_env(c, agent, &origin, &origin.join(LOGIN)).ok()
}

fn home_env(
    c: &LaunchCtx<'_>,
    agent: &str,
    origin: &Path,
    login: &Path,
) -> io::Result<Vec<(String, String)>> {
    let dir = homes::dir_for(c, agent, origin);
    build(origin, &dir, login, &skill_of(c))?;
    let mut env = vec![home_var(&dir)];
    if (c.env)(SQLITE_ENV).trim().is_empty() {
        env.push((SQLITE_ENV.to_owned(), origin.to_string_lossy().into_owned()));
    }
    Ok(env)
}

fn home_var(dir: &Path) -> (String, String) {
    (HOME_ENV.to_owned(), dir.to_string_lossy().into_owned())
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
    keyring_config(origin) || c.args.iter().any(|a| outside_file(a))
}

fn keyring_config(dir: &Path) -> bool {
    fs::read_to_string(dir.join(CONFIG))
        .unwrap_or_default()
        .lines()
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

fn build(origin: &Path, dir: &Path, login: &Path, skill: &Path) -> io::Result<()> {
    fs::create_dir_all(dir.join(SKILLS))?;
    for name in DIRS {
        fs::create_dir_all(origin.join(name))?;
    }
    homes::mark(origin, dir)?;
    for name in FILES {
        let target = if *name == LOGIN {
            login.to_owned()
        } else {
            origin.join(name)
        };
        link(&target, &dir.join(name), false)?;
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
