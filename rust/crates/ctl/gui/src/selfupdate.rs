use std::fs;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use otter_shared_platform::POSIX_SH;
use otter_shared_release::{REPO, Release, comparable, newer};
use sha2::{Digest, Sha256};

use crate::elevate::{Elevation, elevate};
use crate::entry::Os;
use crate::quote::quote_one;

pub const SUMS_NAME: &str = "SHA256SUMS";
pub const OLD_SUFFIX: &str = ".old";
pub const DOWNLOAD_SUFFIX: &str = ".download";
pub const DOWNLOAD_LIMIT: u64 = 1 << 30;
pub const SUMS_LIMIT: u64 = 1 << 16;
const KILL_ON: &str = "1";
const MAC_ASSET: &str = "Otterminal-darwin-universal.app.zip";
const LINUX_X64_ASSET: &str = "Otterminal-linux-x86_64.AppImage";
const LINUX_ARM_ASSET: &str = "Otterminal-linux-aarch64.AppImage";
const WINDOWS_ASSET: &str = "Otterminal-windows-amd64.exe";
const ARCH_X64: &str = "x86_64";
const ARCH_ARM: &str = "aarch64";
const MAC_EXE_DIR: &str = "MacOS";
const MAC_CONTENTS: &str = "Contents";
const MAC_APP_EXT: &str = "app";
const WINDOWS_EXE_EXT: &str = ".exe";
const TARGET_DIRS: [&str; 2] = ["/target/", "\\target\\"];
const POWERSHELL: &str = "powershell.exe";

pub fn auto_check(update_check: bool, kill: &str) -> bool {
    update_check && kill != KILL_ON
}

pub fn app_target(os: Os, exe: &Path, version: &str, appimage: Option<&Path>) -> Option<PathBuf> {
    let text = exe.to_string_lossy();
    if !comparable(version) || TARGET_DIRS.iter().any(|d| text.contains(d)) {
        return None;
    }
    match os {
        Os::MacOs => {
            let macos = exe.parent()?;
            let contents = macos.parent()?;
            let app = contents.parent()?;
            let ok = macos.file_name()? == MAC_EXE_DIR
                && contents.file_name()? == MAC_CONTENTS
                && app.extension()? == MAC_APP_EXT;
            ok.then(|| app.to_path_buf())
        }
        Os::Linux => appimage.map(Path::to_path_buf),
        Os::Windows => text
            .to_ascii_lowercase()
            .ends_with(WINDOWS_EXE_EXT)
            .then(|| exe.to_path_buf()),
    }
}

pub fn asset_name(os: Os, arch: &str) -> Option<&'static str> {
    match (os, arch) {
        (Os::MacOs, _) => Some(MAC_ASSET),
        (Os::Linux, ARCH_X64) => Some(LINUX_X64_ASSET),
        (Os::Linux, ARCH_ARM) => Some(LINUX_ARM_ASSET),
        (Os::Windows, ARCH_X64) => Some(WINDOWS_ASSET),
        _ => None,
    }
}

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
    Ok(())
}

pub fn dir_writable(dir: &Path) -> bool {
    let probe = dir.join(format!(".otterminal-update-probe-{}", std::process::id()));
    let ok = fs::File::create(&probe).is_ok();
    let _ = fs::remove_file(&probe);
    ok
}

fn ps_quote(p: &Path) -> String {
    format!("'{}'", p.to_string_lossy().replace('\'', "''"))
}

pub fn swap_elevation(os: Os, app: &Path, new: &Path, hash: Option<&str>) -> Elevation {
    let old = old_path(app);
    match os {
        Os::Windows => {
            let (a, n, o) = (ps_quote(app), ps_quote(new), ps_quote(&old));
            let check = hash
                .map(|h| format!("if ((Get-FileHash -LiteralPath {n} -Algorithm SHA256).Hash.ToLower() -ne '{h}') {{ exit 1 }}; "))
                .unwrap_or_default();
            let script = format!(
                "$ErrorActionPreference='Stop'; {check}Remove-Item -LiteralPath {o} -Recurse -Force -ErrorAction SilentlyContinue; Move-Item -LiteralPath {a} -Destination {o}; try {{ Move-Item -LiteralPath {n} -Destination {a} }} catch {{ Move-Item -LiteralPath {o} -Destination {a}; exit 1 }}"
            );
            let args = ["-NoProfile", "-Command", script.as_str()].map(str::to_owned);
            elevate(os, POWERSHELL, &args)
        }
        _ => {
            let q = |s: &str| quote_one(Os::Linux, s);
            let (a, n, o) = (
                q(&app.to_string_lossy()),
                q(&new.to_string_lossy()),
                q(&old.to_string_lossy()),
            );
            let check = match (os, hash) {
                (Os::Linux, Some(h)) => format!(
                    "printf '%s\\n' {} | sha256sum -c --status - && ",
                    q(&format!("{h}  {}", new.to_string_lossy()))
                ),
                _ => String::new(),
            };
            let chmod = if os == Os::Linux {
                format!("chmod 755 -- {n} && ")
            } else {
                String::new()
            };
            let script = format!(
                "{check}{chmod}rm -rf -- {o} && mv -- {a} {o} && {{ mv -- {n} {a} || {{ mv -- {o} {a}; exit 1; }}; }}"
            );
            elevate(os, POSIX_SH, &["-c".to_owned(), script])
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Verdict {
    Latest,
    Newer,
    Dev,
}

pub fn verdict(current: &str, latest: &str) -> Verdict {
    if !comparable(current) {
        Verdict::Dev
    } else if newer(latest, current) {
        Verdict::Newer
    } else {
        Verdict::Latest
    }
}

pub fn mismatch_applies(os: Os) -> bool {
    matches!(os, Os::Linux | Os::Windows)
}

pub fn banner_action_key(running: bool) -> &'static str {
    if running {
        "launcher.restart"
    } else {
        "launcher.start"
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Checked {
    pub release: Release,
    pub verdict: Verdict,
    pub mismatch: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Finish {
    Installed(String),
    Cancelled,
    Failed(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Busy {
    Checking,
    Installing,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
enum Last {
    #[default]
    Nothing,
    Check(Checked),
    CheckFailed(String),
    Cancelled,
    Failed(String),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Status {
    pub key: &'static str,
    pub version: String,
    pub detail: String,
}

impl Status {
    fn of(key: &'static str) -> Self {
        Self {
            key,
            version: String::new(),
            detail: String::new(),
        }
    }
}

#[derive(Clone, Debug, Default)]
pub struct UpdateView {
    busy: Option<Busy>,
    last: Last,
    pub installed: Option<String>,
}

impl UpdateView {
    pub fn begin(&mut self, b: Busy) {
        self.busy = Some(b);
    }

    pub fn busy(&self) -> bool {
        self.busy.is_some()
    }

    pub fn checked(&mut self, r: Result<Checked, String>) {
        self.busy = None;
        self.last = match r {
            Ok(c) => Last::Check(c),
            Err(e) => Last::CheckFailed(e),
        };
    }

    pub fn finished(&mut self, f: Finish) {
        self.busy = None;
        self.last = match f {
            Finish::Installed(tag) => {
                self.installed = Some(tag);
                Last::Nothing
            }
            Finish::Cancelled => Last::Cancelled,
            Finish::Failed(e) => Last::Failed(e),
        };
    }

    pub fn release(&self) -> Option<&Release> {
        match &self.last {
            Last::Check(c) => Some(&c.release),
            _ => None,
        }
    }

    pub fn can_check(&self) -> bool {
        self.busy.is_none()
    }

    pub fn can_reinstall(&self) -> bool {
        self.busy.is_none()
    }

    pub fn can_install(&self) -> bool {
        self.busy.is_none() && matches!(&self.last, Last::Check(c) if c.verdict == Verdict::Newer)
    }

    pub fn status(&self) -> Option<Status> {
        match self.busy {
            Some(Busy::Checking) => return Some(Status::of("update.checking")),
            Some(Busy::Installing) => return Some(Status::of("update.installing")),
            None => {}
        }
        match &self.last {
            Last::Nothing => None,
            Last::Check(c) => {
                let key = match c.verdict {
                    Verdict::Newer => "update.newer",
                    Verdict::Dev => "update.dev",
                    Verdict::Latest if c.mismatch => "update.mismatch",
                    Verdict::Latest => "update.latest",
                };
                Some(Status {
                    version: c.release.tag.clone(),
                    ..Status::of(key)
                })
            }
            Last::CheckFailed(e) => Some(Status {
                detail: e.clone(),
                ..Status::of("update.check_failed")
            }),
            Last::Cancelled => Some(Status::of("update.cancelled")),
            Last::Failed(e) => Some(Status {
                detail: e.clone(),
                ..Status::of("update.failed")
            }),
        }
    }
}

#[cfg(test)]
#[path = "tests/selfupdate.rs"]
mod tests;
