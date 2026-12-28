use std::fs;
use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::thread;
use std::time::Instant;

use otter_shared_agentadapter::{Version, parse_version};
use otter_shared_otterenv::AGENT_HOMES_DIR;
use otter_shared_platform::write_file_if_changed;

use crate::budgets::{SHIM_VERSION_BUDGET, SHIM_VERSION_POLL};

const CACHE_SUFFIX: &str = "-version";

pub(super) fn installed(home: &Path, real: &Path) -> Option<Version> {
    let stamp = stamp_of(real)?;
    let name = real.file_stem()?.to_string_lossy().into_owned();
    let cache = home
        .join(AGENT_HOMES_DIR)
        .join(format!("{name}{CACHE_SUFFIX}"));
    let known = fs::read_to_string(&cache).unwrap_or_default();
    if let Some((was, out)) = known.split_once('\n')
        && was == stamp
    {
        return parse_version(out);
    }
    let (a, b, c) = parse_version(&ask(real)?)?;
    let _ = fs::create_dir_all(home.join(AGENT_HOMES_DIR));
    let _ = write_file_if_changed(&cache, format!("{stamp}\n{a}.{b}.{c}\n").as_bytes(), 0o644);
    Some((a, b, c))
}

fn stamp_of(real: &Path) -> Option<String> {
    let file = fs::canonicalize(real).ok()?;
    let meta = fs::metadata(&file).ok()?;
    Some(format!(
        "{} {} {:?} {}",
        file.display(),
        meta.len(),
        meta.modified().ok()?,
        changed(&meta)
    ))
}

#[cfg(unix)]
fn changed(meta: &fs::Metadata) -> String {
    use std::os::unix::fs::MetadataExt;
    format!("{}.{}", meta.ctime(), meta.ctime_nsec())
}

#[cfg(not(unix))]
fn changed(meta: &fs::Metadata) -> String {
    format!("{:?}", meta.created().ok())
}

fn ask(real: &Path) -> Option<String> {
    let mut child = Command::new(real)
        .arg("--version")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let until = Instant::now() + SHIM_VERSION_BUDGET;
    while child.try_wait().ok()?.is_none() {
        if Instant::now() >= until {
            let _ = child.kill();
            let _ = child.wait();
            return None;
        }
        thread::sleep(SHIM_VERSION_POLL);
    }
    let mut out = String::new();
    child.stdout.take()?.read_to_string(&mut out).ok()?;
    Some(out)
}
