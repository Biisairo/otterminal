use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};

const LOCK_POLL: Duration = Duration::from_millis(10);
const LOCK_EXTENSION: &str = "json.lock";
const ORIGIN_LOCK: &str = "auth.lock";
const STAGED_EXTENSION: &str = "json.otterminal";

pub(crate) type LinkFile = fn(&Path, &Path) -> io::Result<()>;

pub(crate) fn staged(at: &Path) -> PathBuf {
    at.with_extension(STAGED_EXTENSION)
}

pub(crate) fn link(target: &Path, at: &Path) -> io::Result<()> {
    if fs::read_link(at).is_ok_and(|to| to == target) {
        return Ok(());
    }
    stage_link(target, at)?;
    link_staged(at)
}

pub(crate) fn stage_link(target: &Path, at: &Path) -> io::Result<()> {
    let staged = staged(at);
    unlink(&staged)?;
    symlink(target, &staged)
}

pub(crate) fn link_staged(at: &Path) -> io::Result<()> {
    fs::rename(staged(at), at)
}

pub(crate) fn stand_in(from: &Path, at: &Path, link_file: LinkFile) -> io::Result<()> {
    let staged = staged(at);
    unlink(&staged)?;
    if link_file(from, &staged).is_err() {
        otter_shared_platform::write_file_atomic(&staged, &fs::read(from)?, crate::FILE_MODE)?;
    }
    make_private(&staged)?;
    fs::rename(&staged, at)
}

#[cfg(unix)]
pub(crate) fn make_private(path: &Path) -> io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(crate::FILE_MODE))
}

#[cfg(not(unix))]
pub(crate) fn make_private(_path: &Path) -> io::Result<()> {
    Ok(())
}

pub(crate) fn unlink(at: &Path) -> io::Result<()> {
    match fs::remove_file(at) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

pub(crate) fn resolved(path: &Path) -> PathBuf {
    fs::canonicalize(path).unwrap_or_else(|_| path.to_owned())
}

pub(crate) fn lock_origin(origin: &Path, wait: Duration) -> io::Result<File> {
    lock(&origin.join(ORIGIN_LOCK), wait)
}

pub(crate) fn lock_login(file: &Path, wait: Duration) -> io::Result<File> {
    lock(&file.with_extension(LOCK_EXTENSION), wait)
}

fn lock(path: &Path, wait: Duration) -> io::Result<File> {
    let mut options = OpenOptions::new();
    options.read(true).write(true).create(true).truncate(false);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, crate::FILE_MODE);
    let file = options.open(path)?;
    let deadline = Instant::now() + wait;
    loop {
        match file.try_lock() {
            Ok(()) => return Ok(file),
            Err(TryLockError::WouldBlock) if Instant::now() < deadline => {
                thread::sleep(LOCK_POLL);
            }
            Err(TryLockError::WouldBlock) => return Err(io::ErrorKind::TimedOut.into()),
            Err(TryLockError::Error(e)) => return Err(e),
        }
    }
}

#[cfg(unix)]
fn symlink(target: &Path, at: &Path) -> io::Result<()> {
    std::os::unix::fs::symlink(target, at)
}

#[cfg(windows)]
fn symlink(target: &Path, at: &Path) -> io::Result<()> {
    std::os::windows::fs::symlink_file(target, at)
}
