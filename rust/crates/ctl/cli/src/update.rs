//! `otterminal update` — 최신 판이 있는지 확인한다 (G3-3).
//!
//! 자동 확인은 서버가 한다 (UPDATE_NOTICE_SRS). 이 명령은 사람이 직접 묻는 자리라, 자동 확인을 꺼
//! 두었어도 즉시 확인한다 (FR-UPD-17). `--install` 을 칠 때만 받아 바꾼다 (DEV_UPDATE_SRS).

use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;

use otter_shared_release::artifact::{
    DOWNLOAD_LIMIT, SUMS_LIMIT, SUMS_NAME, allowed_url, dir_writable, staged_path, swap, verify,
};
use otter_shared_release::{self as release, Release};

use crate::http::block_on;
use crate::options::{ParseError, unknown_flag};
use crate::version::VERSION;

const OS_MAC: &str = "macos";
const OS_LINUX: &str = "linux";
const OS_WINDOWS: &str = "windows";
const HOST_OS: &str = if cfg!(target_os = "macos") {
    OS_MAC
} else if cfg!(windows) {
    OS_WINDOWS
} else {
    OS_LINUX
};
const ARCH_X64: &str = "x86_64";
const ARCH_ARM: &str = "aarch64";
const MAC_ASSET: &str = "Otterminal-darwin-universal.app.zip";
const LINUX_X64_ASSET: &str = "otterminal-linux-amd64";
const LINUX_ARM_ASSET: &str = "otterminal-linux-arm64";
const WINDOWS_ASSET: &str = "Otterminal-windows-amd64.exe";
const TARGET_DIRS: [&str; 2] = ["/target/", "\\target\\"];
const MAC_EXE_DIR: &str = "MacOS";
const MAC_CONTENTS: &str = "Contents";
const APP_EXT: &str = "app";
const APP_BINARY: &str = "otterminal";
const APPIMAGE_ENV: &str = "APPIMAGE";
const DITTO: &str = "ditto";
const SCRATCH_PREFIX: &str = "otterminal-update-";
const EXTRACT_DIR: &str = "extract";
#[cfg(unix)]
const EXEC_MODE: u32 = 0o755;

/// `otterminal update` 의 옵션이다. 공통 옵션을 받지 않는다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UpdateOpts {
    pub check: bool,
    pub install: bool,
    /// 검사가 바꿔 끼우는 자리다. 비면 기본값이다.
    pub(crate) endpoint: String,
}

pub(crate) struct Host {
    pub(crate) os: String,
    pub(crate) arch: String,
    pub(crate) exe: PathBuf,
    pub(crate) appimage: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Refusal {
    BuildDir,
    AppBundle,
    AppImage,
}

impl Refusal {
    fn message(self) -> &'static str {
        match self {
            Refusal::BuildDir => "빌드 폴더(target) 안의 파일은 바꾸지 않습니다 — 직접 빌드하세요.",
            Refusal::AppBundle => "앱 묶음(.app) 안의 파일은 GUI 의 업데이트로 바꾸세요.",
            Refusal::AppImage => "AppImage 는 GUI 의 업데이트로 바꾸세요.",
        }
    }
}

pub fn parse_update(args: &[String]) -> Result<UpdateOpts, ParseError> {
    let mut o = UpdateOpts::default();
    for a in args {
        match a.as_str() {
            "-h" | "--help" => return Err(ParseError::Help),
            "--check" => o.check = true,
            "--install" => o.install = true,
            _ => return Err(unknown_flag("update", a)),
        }
    }
    Ok(o)
}

pub fn run_update(o: &UpdateOpts, stdout: &mut dyn Write, stderr: &mut dyn Write) -> i32 {
    let exe = std::env::current_exe()
        .and_then(fs::canonicalize)
        .unwrap_or_default();
    let host = Host {
        os: HOST_OS.to_owned(),
        arch: std::env::consts::ARCH.to_owned(),
        exe,
        appimage: std::env::var_os(APPIMAGE_ENV).is_some(),
    };
    run_update_with(o, VERSION, &host, stdout, stderr)
}

pub(crate) fn wants_install(cur: &str, latest: &str) -> bool {
    !release::comparable(cur) || release::newer(latest, cur)
}

pub(crate) fn cli_target(os: &str, exe: &Path, appimage: bool) -> Result<PathBuf, Refusal> {
    let text = exe.to_string_lossy();
    if TARGET_DIRS.iter().any(|d| text.contains(d)) {
        return Err(Refusal::BuildDir);
    }
    if os == OS_MAC && in_app_bundle(exe) {
        return Err(Refusal::AppBundle);
    }
    if os == OS_LINUX && appimage {
        return Err(Refusal::AppImage);
    }
    Ok(exe.to_path_buf())
}

fn in_app_bundle(exe: &Path) -> bool {
    let macos = exe.parent();
    let contents = macos.and_then(Path::parent);
    let app = contents.and_then(Path::parent);
    macos
        .and_then(Path::file_name)
        .is_some_and(|n| n == MAC_EXE_DIR)
        && contents
            .and_then(Path::file_name)
            .is_some_and(|n| n == MAC_CONTENTS)
        && app.and_then(Path::extension).is_some_and(|x| x == APP_EXT)
}

pub(crate) fn cli_asset(os: &str, arch: &str) -> Option<&'static str> {
    match (os, arch) {
        (OS_MAC, _) => Some(MAC_ASSET),
        (OS_LINUX, ARCH_X64) => Some(LINUX_X64_ASSET),
        (OS_LINUX, ARCH_ARM) => Some(LINUX_ARM_ASSET),
        (OS_WINDOWS, ARCH_X64) => Some(WINDOWS_ASSET),
        _ => None,
    }
}

pub(crate) fn extract_zip(zip: &Path, dir: &Path) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let out = Command::new(DITTO)
        .arg("-x")
        .arg("-k")
        .arg(zip)
        .arg(dir)
        .output()
        .map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).into_owned())
    }
}

pub(crate) fn app_binary(dir: &Path) -> Result<PathBuf, String> {
    let apps: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == APP_EXT))
        .collect();
    let [app] = apps.as_slice() else {
        return Err("zip 에 .app 이 하나가 아닙니다".to_owned());
    };
    let bin = app.join(MAC_CONTENTS).join(MAC_EXE_DIR).join(APP_BINARY);
    if bin.is_file() {
        Ok(bin)
    } else {
        Err(format!("{} 이 없습니다", bin.display()))
    }
}

/// 판을 인자로 받는다 — 검사가 `dev` 갈래까지 밟기 위해서다.
pub(crate) fn run_update_with(
    o: &UpdateOpts,
    cur: &str,
    host: &Host,
    stdout: &mut dyn Write,
    stderr: &mut dyn Write,
) -> i32 {
    if o.install {
        return run_install(o, cur, host, stdout, stderr);
    }
    if !o.check {
        let _ = writeln!(stdout, "지금 확인하려면: otterminal update --check");
        let _ = writeln!(stdout, "  (확인만 합니다 — 내려받거나 덮어쓰지 않습니다.)");
        let _ = writeln!(stdout, "서버의 자동 확인은 설정 화면에서 켜고 끕니다.");
        return 0;
    }
    let res = block_on(release::latest(&o.endpoint))
        .map_err(|e| e.to_string())
        .and_then(|r| r.map_err(|e| e.to_string()));
    let (latest, link) = match res {
        Ok(v) => v,
        Err(e) => {
            let _ = writeln!(stderr, "최신 판을 확인하지 못했습니다: {e}");
            return 1;
        }
    };
    let _ = writeln!(stdout, "지금 판: {cur}\n최신 판: {latest}");

    if !release::comparable(cur) {
        // 견줄 기준이 없다. 이것을 "뒤졌다" 로 말하면 거짓이다.
        let _ = writeln!(
            stdout,
            "\n개발 빌드입니다 — 릴리스 판과 견줄 기준이 없습니다."
        );
        if !link.is_empty() {
            let _ = writeln!(stdout, "최신 릴리스: {link}");
        }
        let _ = writeln!(stdout, "바꾸려면: otterminal update --install");
        return 0;
    }
    if release::newer(&latest, cur) {
        let _ = writeln!(stdout, "\n새 판이 있습니다.");
        if !link.is_empty() {
            let _ = writeln!(stdout, "  {link}");
        }
        let _ = writeln!(
            stdout,
            "  내려받은 뒤 otterminal stop --all 하고 바꿔 넣으세요."
        );
        let _ = writeln!(stdout, "  바꾸기 전에: otterminal backup --out <파일.zip>");
        return 0;
    }
    let _ = writeln!(stdout, "\n최신입니다.");
    0
}

fn run_install(
    o: &UpdateOpts,
    cur: &str,
    host: &Host,
    stdout: &mut dyn Write,
    stderr: &mut dyn Write,
) -> i32 {
    let res = block_on(release::latest_release(&o.endpoint))
        .map_err(|e| e.to_string())
        .and_then(|r| r.map_err(|e| e.to_string()));
    let rel = match res {
        Ok(r) => r,
        Err(e) => {
            let _ = writeln!(stderr, "최신 판을 확인하지 못했습니다: {e}");
            return 1;
        }
    };
    let _ = writeln!(stdout, "지금 판: {cur}\n최신 판: {}", rel.tag);
    if !wants_install(cur, &rel.tag) {
        let _ = writeln!(stdout, "\n최신입니다.");
        return 0;
    }
    match install(&rel, host) {
        Ok(target) => {
            let _ = writeln!(
                stdout,
                "\n{} 를 설치했습니다: {}\n실행 중인 서버는 옛 판으로 돕니다 — otterminal stop --all 뒤 otterminal start 로 바꾸세요.",
                rel.tag,
                target.display()
            );
            0
        }
        Err(e) => {
            let _ = writeln!(stderr, "바꾸지 못했습니다: {e}");
            1
        }
    }
}

fn install(rel: &Release, host: &Host) -> Result<PathBuf, String> {
    let target =
        cli_target(&host.os, &host.exe, host.appimage).map_err(|r| r.message().to_owned())?;
    let asset = cli_asset(&host.os, &host.arch)
        .ok_or_else(|| format!("{}/{} 용 릴리스 파일이 없습니다", host.os, host.arch))?;
    let parent = target.parent().ok_or("실행 파일의 폴더를 알 수 없습니다")?;
    if !dir_writable(parent) {
        return Err(format!(
            "{} 에 쓸 수 없습니다 — 관리자 권한으로 다시 실행하세요",
            parent.display()
        ));
    }
    let file = rel
        .asset(asset)
        .filter(|a| allowed_url(&a.url, &rel.tag, asset))
        .ok_or_else(|| format!("릴리스에 {asset} 가 없습니다"))?;
    let sums = rel
        .asset(SUMS_NAME)
        .filter(|a| allowed_url(&a.url, &rel.tag, SUMS_NAME))
        .ok_or_else(|| format!("릴리스에 {SUMS_NAME} 가 없습니다"))?;
    let scratch = tempfile::Builder::new()
        .prefix(SCRATCH_PREFIX)
        .tempdir()
        .map_err(|e| e.to_string())?;
    let sums_path = scratch.path().join(SUMS_NAME);
    fetch(&sums.url, &sums_path, SUMS_LIMIT)?;
    let sums_text = fs::read_to_string(&sums_path).map_err(|e| e.to_string())?;
    let staged = staged_path(&target);
    let got = if host.os == OS_MAC {
        scratch.path().join(asset)
    } else {
        staged.clone()
    };
    fetch(&file.url, &got, DOWNLOAD_LIMIT)?;
    verify(&got, &sums_text, asset)?;
    if host.os == OS_MAC {
        let dir = scratch.path().join(EXTRACT_DIR);
        extract_zip(&got, &dir)?;
        let bin = app_binary(&dir)?;
        fs::copy(&bin, &staged).map_err(|e| e.to_string())?;
    }
    let placed = set_exec(&staged).and_then(|()| swap(&target, &staged).map_err(|e| e.to_string()));
    if placed.is_err() {
        let _ = fs::remove_file(&staged);
    }
    placed.map(|()| target)
}

fn fetch(url: &str, dst: &Path, limit: u64) -> Result<(), String> {
    block_on(release::download(url, dst, limit))
        .map_err(|e| e.to_string())?
        .map(|_| ())
        .map_err(|e| e.to_string())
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
