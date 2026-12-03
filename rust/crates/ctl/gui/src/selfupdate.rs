use std::path::{Path, PathBuf};

use otter_shared_platform::POSIX_SH;
use otter_shared_release::artifact::old_path;
use otter_shared_release::{Release, comparable, newer};

use crate::elevate::{Elevation, elevate};
use crate::entry::Os;
use crate::quote::quote_one;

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

pub fn app_target(os: Os, exe: &Path, appimage: Option<&Path>) -> Option<PathBuf> {
    let text = exe.to_string_lossy();
    if TARGET_DIRS.iter().any(|d| text.contains(d)) {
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
                "$ErrorActionPreference='Stop'; {check}Remove-Item -LiteralPath {o} -Recurse -Force -ErrorAction SilentlyContinue; Move-Item -LiteralPath {a} -Destination {o}; try {{ Move-Item -LiteralPath {n} -Destination {a} }} catch {{ Move-Item -LiteralPath {o} -Destination {a}; exit 1 }}; Remove-Item -LiteralPath {o} -Recurse -Force -ErrorAction SilentlyContinue"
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
                "{check}{chmod}rm -rf -- {o} && mv -- {a} {o} && {{ mv -- {n} {a} || {{ mv -- {o} {a}; exit 1; }}; }} && {{ rm -rf -- {o}; true; }}"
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
        self.busy.is_none()
            && matches!(&self.last, Last::Check(c) if matches!(c.verdict, Verdict::Newer | Verdict::Dev))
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
