use std::path::PathBuf;

use otter_shared_release::artifact::{dir_writable, sha256_file, sums_entry};
use otter_shared_release::install::{
    Installed, fetch_sums, fetch_verified, replace, scratch, unpack,
};
use otter_shared_release::{Release, latest_release};

use crate::elevate::Elevation;
use crate::entry::Os;
use crate::selfupdate::{
    Checked, Finish, Verdict, app_form, mismatch_applies, swap_elevation, verdict,
};

const EXTRACT_DIR: &str = "extract";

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

pub fn check(plan: &Plan) -> Result<Checked, String> {
    let rt = runtime()?;
    let release = rt
        .block_on(latest_release(&plan.endpoint))
        .map_err(|e| e.to_string())?;
    let v = verdict(&plan.current, &release.tag);
    let mismatch = match (&plan.app, plan.asset) {
        (Some(app), Some(asset)) if v == Verdict::Latest && mismatch_applies(plan.os) => {
            let sums = rt.block_on(fetch_sums(&release))?;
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
    let Some(parent) = app.parent() else {
        return failed("앱 파일의 폴더를 알 수 없습니다");
    };
    let r = if dir_writable(parent) {
        let target = Installed {
            form: app_form(plan.os),
            path: app,
        };
        rt.block_on(replace(plan.os.into(), &target, asset, &release))
            .map(|()| Outcome::Done(Finish::Installed(release.tag)))
    } else {
        elevated(&rt, plan.os, app, asset, release)
    };
    r.unwrap_or_else(failed)
}

fn elevated(
    rt: &tokio::runtime::Runtime,
    os: Os,
    app: PathBuf,
    asset: &str,
    release: Release,
) -> Result<Outcome, String> {
    let dir = scratch()?;
    let got = rt.block_on(fetch_verified(&release, asset, dir.path()))?;
    let dst = match os {
        Os::MacOs => dir.path().join(EXTRACT_DIR),
        Os::Linux | Os::Windows => got.clone(),
    };
    let new = unpack(os.into(), app_form(os), &got, &dst)?;
    let hash = match os {
        Os::MacOs => None,
        Os::Linux | Os::Windows => Some(sha256_file(&new).map_err(|e| e.to_string())?),
    };
    Ok(Outcome::Elevate {
        tag: release.tag,
        elevation: swap_elevation(os, &app, &new, hash.as_deref()),
        cleanup: dir,
    })
}
