use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_shared_otterenv::AGENT_HOMES_DIR;
use sha2::{Digest, Sha256};

use crate::launch::LaunchCtx;

pub(crate) const ORIGIN_FILE: &str = ".otterminal-origin";
const LINK_TRIES: usize = 5;
const NAME_BYTES: usize = 6;

pub(crate) fn root(c: &LaunchCtx<'_>) -> PathBuf {
    c.home.join(AGENT_HOMES_DIR)
}

pub(crate) fn chosen_by_user(c: &LaunchCtx<'_>, dir_env: &str) -> bool {
    let set = (c.env)(dir_env);
    !set.is_empty() && !Path::new(&set).starts_with(root(c))
}

pub(crate) fn origin(c: &LaunchCtx<'_>, dir_env: &str, default: &str) -> PathBuf {
    let set = (c.env)(dir_env);
    if set.is_empty() {
        return c.user_home.join(default);
    }
    if chosen_by_user(c, dir_env) {
        let set = PathBuf::from(set);
        return std::path::absolute(&set).unwrap_or(set);
    }
    fs::read_to_string(Path::new(&set).join(ORIGIN_FILE))
        .map_or_else(|_| c.user_home.join(default), PathBuf::from)
}

pub(crate) fn dir_for(c: &LaunchCtx<'_>, agent: &str, origin: &Path) -> PathBuf {
    let mut sum = Sha256::new_with_prefix(origin.to_string_lossy().as_bytes());
    if let Some(account) = &c.account {
        sum.update([0]);
        sum.update(account.id.as_bytes());
    }
    let id: String = sum
        .finalize()
        .iter()
        .take(NAME_BYTES)
        .map(|b| format!("{b:02x}"))
        .collect();
    root(c).join(format!("{agent}-{id}"))
}

pub(crate) fn mark(origin: &Path, dir: &Path) -> io::Result<()> {
    otter_shared_platform::write_file_if_changed(
        &dir.join(ORIGIN_FILE),
        origin.to_string_lossy().as_bytes(),
        0o644,
    )
}

pub(crate) fn follow(from: &Path, to: &Path, skip: &dyn Fn(&str) -> bool) -> io::Result<()> {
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

pub(crate) fn link(target: &Path, at: &Path, is_dir: bool) -> io::Result<()> {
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
