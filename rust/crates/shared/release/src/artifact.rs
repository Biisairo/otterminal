use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::REPO;

pub const SUMS_NAME: &str = "SHA256SUMS";
pub const OLD_SUFFIX: &str = ".old";
pub const DOWNLOAD_SUFFIX: &str = ".download";
pub const DOWNLOAD_LIMIT: u64 = 1 << 30;
pub const SUMS_LIMIT: u64 = 1 << 16;

pub fn expected_url(tag: &str, name: &str) -> String {
    format!("https://github.com/{REPO}/releases/download/{tag}/{name}")
}

pub fn allowed_url(url: &str, tag: &str, name: &str) -> bool {
    !tag.is_empty() && url == expected_url(tag, name)
}

pub fn sums_entry(sums: &str, name: &str) -> Option<String> {
    sums.lines().find_map(|line| {
        let (hash, file) = line.trim().split_once(char::is_whitespace)?;
        let file = file.trim_start();
        let file = file.strip_prefix('*').unwrap_or(file);
        (file == name).then(|| hash.to_ascii_lowercase())
    })
}

pub fn sha256_file(path: &Path) -> io::Result<String> {
    let mut f = fs::File::open(path)?;
    let mut h = Sha256::new();
    let mut buf = vec![0u8; 1 << 16];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            break;
        }
        h.update(&buf[..n]);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

pub fn verify(file: &Path, sums: &str, name: &str) -> Result<(), String> {
    let want = sums_entry(sums, name);
    let got = sha256_file(file).map_err(|e| e.to_string());
    match (want, got) {
        (Some(w), Ok(g)) if w == g => Ok(()),
        (None, _) => {
            let _ = fs::remove_file(file);
            Err(format!("{SUMS_NAME} 에 {name} 이 없습니다"))
        }
        (_, Err(e)) => {
            let _ = fs::remove_file(file);
            Err(e)
        }
        (Some(_), Ok(_)) => {
            let _ = fs::remove_file(file);
            Err(format!("{name} 의 해시가 {SUMS_NAME} 와 다릅니다"))
        }
    }
}

fn with_suffix(app: &Path, suffix: &str) -> PathBuf {
    let mut s = app.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

pub fn old_path(app: &Path) -> PathBuf {
    with_suffix(app, OLD_SUFFIX)
}

pub fn staged_path(app: &Path) -> PathBuf {
    with_suffix(app, DOWNLOAD_SUFFIX)
}

fn remove_any(p: &Path) -> io::Result<()> {
    let r = if p.is_dir() {
        fs::remove_dir_all(p)
    } else {
        fs::remove_file(p)
    };
    match r {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

pub fn swap(app: &Path, new: &Path) -> io::Result<()> {
    let old = old_path(app);
    remove_any(&old)?;
    fs::rename(app, &old)?;
    if let Err(e) = fs::rename(new, app) {
        let _ = fs::rename(&old, app);
        return Err(e);
    }
    let _ = remove_any(&old);
    Ok(())
}

pub fn dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".otterminal-update-probe-{}", std::process::id()));
    let ok = fs::File::create(&probe).is_ok();
    let _ = fs::remove_file(&probe);
    ok
}

#[cfg(test)]
#[path = "artifact_tests.rs"]
mod tests;
