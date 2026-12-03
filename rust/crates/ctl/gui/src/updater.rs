use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use otter_shared_release::{Release, download, latest_release};

use crate::elevate::Elevation;
use crate::entry::Os;
use crate::selfupdate::{Checked, Finish, Verdict, mismatch_applies, swap_elevation, verdict};
use otter_shared_release::artifact::{
    DOWNLOAD_LIMIT, DOWNLOAD_SUFFIX, SUMS_LIMIT, SUMS_NAME, allowed_url, dir_writable, sha256_file,
    staged_path, sums_entry, swap, verify,
};

const DITTO: &str = "ditto";
const SCRATCH_PREFIX: &str = "otterminal-update-";
const APP_EXT: &str = "app";
#[cfg(unix)]
const EXEC_MODE: u32 = 0o755;

#[derive(Clone, Debug)]
pub struct Plan {
    pub os: Os,
    pub app: Option<PathBuf>,
    pub asset: Option<&'static str>,
    pub current: String,
    pub endpoint: String,
}

impl Plan {
    pub fn replaceable(&self) -> bool {
        self.app.is_some() && self.asset.is_some()
    }
}

pub enum Outcome {
    Checked(Result<Checked, String>),
    Done(Finish),
    Elevate {
        tag: String,
        elevation: Elevation,
        cleanup: tempfile::TempDir,
    },
}

fn runtime() -> Result<tokio::runtime::Runtime, String> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| e.to_string())
}

fn scratch() -> Result<tempfile::TempDir, String> {
    tempfile::Builder::new()
        .prefix(SCRATCH_PREFIX)
        .tempdir()
        .map_err(|e| e.to_string())
}

fn fetch_sums(rt: &tokio::runtime::Runtime, rel: &Release) -> Result<String, String> {
    let a = rel
        .asset(SUMS_NAME)
        .filter(|a| allowed_url(&a.url, &rel.tag, SUMS_NAME))
        .ok_or_else(|| format!("릴리스에 {SUMS_NAME} 가 없습니다"))?;
    let dir = scratch()?;
    let path = dir.path().join(SUMS_NAME);
    rt.block_on(download(&a.url, &path, SUMS_LIMIT))
        .map_err(|e| e.to_string())?;
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

pub fn check(plan: &Plan) -> Result<Checked, String> {
    let rt = runtime()?;
    let release = rt
        .block_on(latest_release(&plan.endpoint))
        .map_err(|e| e.to_string())?;
    let v = verdict(&plan.current, &release.tag);
    let mismatch = match (&plan.app, plan.asset) {
        (Some(app), Some(asset)) if v == Verdict::Latest && mismatch_applies(plan.os) => {
            let sums = fetch_sums(&rt, &release)?;
            let want = sums_entry(&sums, asset);
            let got = sha256_file(app).ok();
            want.is_some() && got.is_some() && want != got
        }
        _ => false,
    };
    Ok(Checked {
        release,
        verdict: v,
        mismatch,
    })
}

fn failed(e: impl Into<String>) -> Outcome {
    Outcome::Done(Finish::Failed(e.into()))
}

pub fn install(plan: &Plan, release: Option<Release>) -> Outcome {
    let (Some(app), Some(asset)) = (plan.app.clone(), plan.asset) else {
        return failed("이 설치 형태는 스스로 바꿀 수 없습니다");
    };
    let Ok(rt) = runtime() else {
        return failed("작업을 시작하지 못했습니다");
    };
    let release = match release {
        Some(r) => r,
        None => match rt.block_on(latest_release(&plan.endpoint)) {
            Ok(r) => r,
            Err(e) => return failed(e.to_string()),
        },
    };
    let Some(file) = release
        .asset(asset)
        .filter(|a| allowed_url(&a.url, &release.tag, asset))
    else {
        return failed(format!("릴리스에 {asset} 가 없습니다"));
    };
    let sums = match fetch_sums(&rt, &release) {
        Ok(s) => s,
        Err(e) => return failed(e),
    };
    let Some(parent) = app.parent().map(Path::to_path_buf) else {
        return failed("앱 파일의 폴더를 알 수 없습니다");
    };
    let writable = dir_writable(&parent);
    let private = if writable {
        None
    } else {
        match scratch() {
            Ok(d) => Some(d),
            Err(e) => return failed(e),
        }
    };
    let stage = private.as_ref().map_or(parent, |d| d.path().to_path_buf());
    let got = stage.join(format!("{asset}{DOWNLOAD_SUFFIX}"));
    if let Err(e) = rt.block_on(download(&file.url, &got, DOWNLOAD_LIMIT)) {
        return failed(e.to_string());
    }
    if let Err(e) = verify(&got, &sums, asset) {
        return failed(e);
    }
    let new = match prepare(plan.os, &app, &stage, &got, writable) {
        Ok(p) => p,
        Err(e) => {
            let _ = fs::remove_file(&got);
            return failed(e);
        }
    };
    if let Some(dir) = private {
        let hash = match plan.os {
            Os::MacOs => None,
            _ => match sha256_file(&new) {
                Ok(h) => Some(h),
                Err(e) => return failed(e.to_string()),
            },
        };
        return Outcome::Elevate {
            tag: release.tag,
            elevation: swap_elevation(plan.os, &app, &new, hash.as_deref()),
            cleanup: dir,
        };
    }
    let r = swap(&app, &new);
    if plan.os == Os::MacOs {
        let _ = fs::remove_dir_all(staged_path(&app));
    }
    match r {
        Ok(()) => Outcome::Done(Finish::Installed(release.tag)),
        Err(e) => {
            let _ = fs::remove_file(&new);
            failed(e.to_string())
        }
    }
}

fn prepare(
    os: Os,
    app: &Path,
    stage: &Path,
    got: &Path,
    writable: bool,
) -> Result<PathBuf, String> {
    match os {
        Os::MacOs => {
            let dir = if writable {
                staged_path(app)
            } else {
                stage.join("extract")
            };
            let _ = fs::remove_dir_all(&dir);
            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let out = Command::new(DITTO)
                .arg("-x")
                .arg("-k")
                .arg(got)
                .arg(&dir)
                .output()
                .map_err(|e| e.to_string())?;
            let _ = fs::remove_file(got);
            if !out.status.success() {
                return Err(String::from_utf8_lossy(&out.stderr).into_owned());
            }
            let apps: Vec<PathBuf> = fs::read_dir(&dir)
                .map_err(|e| e.to_string())?
                .filter_map(|e| e.ok().map(|e| e.path()))
                .filter(|p| p.extension().is_some_and(|x| x == APP_EXT))
                .collect();
            match apps.as_slice() {
                [one] => Ok(one.clone()),
                _ => Err("zip 에 .app 이 하나가 아닙니다".to_owned()),
            }
        }
        _ => {
            let dst = if writable {
                staged_path(app)
            } else {
                got.to_path_buf()
            };
            if dst != got {
                fs::rename(got, &dst).map_err(|e| e.to_string())?;
            }
            set_exec(&dst)?;
            Ok(dst)
        }
    }
}

#[cfg(unix)]
fn set_exec(p: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(p, fs::Permissions::from_mode(EXEC_MODE)).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn set_exec(_p: &Path) -> Result<(), String> {
    Ok(())
}
