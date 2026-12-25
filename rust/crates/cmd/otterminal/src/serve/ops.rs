use std::path::{Path, PathBuf};
use std::sync::{Arc, OnceLock};

use otter_ctl_cli::{Supervision, relaunch, relaunch_ready, restart_log, supervision};
use otter_shared_platform::OsKind;
use otter_shared_release::artifact::dir_writable;
use otter_shared_release::install::{Installed, Refusal, asset_name, installed, replace};
use otter_shared_release::latest_release;
use otter_webserver_httpapi::ServerOps;
use tokio_util::sync::CancellationToken;

pub(crate) type StopCell = Arc<OnceLock<CancellationToken>>;

pub(crate) struct Host {
    pub(crate) os: OsKind,
    pub(crate) arch: &'static str,
    pub(crate) exe: PathBuf,
    pub(crate) appimage: Option<PathBuf>,
}

struct Target {
    found: Installed,
    asset: &'static str,
}

pub(crate) struct Ops {
    os: OsKind,
    home: String,
    exe: PathBuf,
    target: Result<Target, &'static str>,
    writable: OnceLock<bool>,
    supervision: OnceLock<Supervision>,
    stop: StopCell,
}

impl Ops {
    pub(crate) fn new(home: &str, host: Host, stop: StopCell) -> Ops {
        let target = installed(host.os, &host.exe, host.appimage.as_deref())
            .map_err(|r| match r {
                Refusal::BuildDir => "build_dir",
                Refusal::AppImageUnknown => "appimage_unknown",
            })
            .and_then(|found| {
                asset_name(host.os, host.arch, found.form)
                    .map(|asset| Target { found, asset })
                    .ok_or("no_asset")
            });
        Ops {
            os: host.os,
            home: home.to_owned(),
            exe: host.exe,
            target,
            writable: OnceLock::new(),
            supervision: OnceLock::new(),
            stop,
        }
    }

    fn program(&self) -> PathBuf {
        match &self.target {
            Ok(t) => t.found.launch_path(&self.exe),
            Err(_) => self.exe.clone(),
        }
    }

    fn supervision(&self) -> Supervision {
        *self.supervision.get_or_init(supervision)
    }

    #[cfg(test)]
    pub(crate) fn supervised(self, s: Supervision) -> Ops {
        let _ = self.supervision.set(s);
        self
    }
}

impl ServerOps for Ops {
    fn install_refusal(&self) -> Option<&'static str> {
        match &self.target {
            Err(reason) => Some(reason),
            Ok(t) => {
                let writable = *self
                    .writable
                    .get_or_init(|| t.found.path.parent().is_some_and(dir_writable));
                (!writable).then_some("not_writable")
            }
        }
    }

    fn install(&self) -> Result<String, String> {
        let t = self.target.as_ref().map_err(|r| (*r).to_owned())?;
        let rt = tokio::runtime::Handle::current();
        rt.block_on(async {
            let rel = latest_release("").await.map_err(|e| e.to_string())?;
            replace(self.os, &t.found, t.asset, &rel).await?;
            Ok(rel.tag)
        })
    }

    fn restart_refusal(&self) -> Option<&'static str> {
        match self.supervision() {
            Supervision::KillsDaemon => Some("kills_daemon"),
            Supervision::Unknown => Some("supervisor_unknown"),
            Supervision::None | Supervision::Restarts => None,
        }
    }

    fn restart_log(&self) -> String {
        restart_log(&self.home)
    }

    fn restart_ready(&self) -> Result<(), String> {
        relaunch_ready(&self.program())
    }

    fn restart(&self) -> Result<(), String> {
        if self.supervision() != Supervision::Restarts {
            return relaunch(&self.program(), &self.home).map(|_| ());
        }
        match self.stop.get() {
            Some(stop) => {
                stop.cancel();
                Ok(())
            }
            None => Err("서버가 아직 시작하는 중입니다".to_owned()),
        }
    }
}

pub(crate) fn this_host(exe: &Path) -> Host {
    Host {
        os: otter_shared_platform::current().os,
        arch: std::env::consts::ARCH,
        exe: exe.to_path_buf(),
        appimage: std::env::var_os(otter_shared_release::install::APPIMAGE_ENV)
            .map(PathBuf::from)
            .filter(|p| p.is_file()),
    }
}

#[cfg(test)]
#[path = "ops_tests.rs"]
mod tests;
