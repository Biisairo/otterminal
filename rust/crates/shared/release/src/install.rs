use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use otter_shared_platform::{OsKind, command_path};

use crate::artifact::{
    DOWNLOAD_LIMIT, DOWNLOAD_SUFFIX, SUMS_LIMIT, SUMS_NAME, allowed_url, staged_path, swap, verify,
};
use crate::{Release, download};

const ARCH_X64: &str = "x86_64";
const ARCH_ARM: &str = "aarch64";
const MAC_ASSET: &str = "Otterminal-darwin-universal.app.zip";
const WINDOWS_ASSET: &str = "Otterminal-windows-amd64.exe";
const LINUX_X64_APPIMAGE: &str = "Otterminal-linux-x86_64.AppImage";
const LINUX_ARM_APPIMAGE: &str = "Otterminal-linux-aarch64.AppImage";
const LINUX_X64_BINARY: &str = "otterminal-linux-amd64";
const LINUX_ARM_BINARY: &str = "otterminal-linux-arm64";
const TARGET_DIRS: [&str; 2] = ["/target/", "\\target\\"];
const MAC_EXE_DIR: &str = "MacOS";
const MAC_CONTENTS: &str = "Contents";
const MAC_APP_EXT: &str = "app";
const EXE_NAME: &str = "otterminal";
const APPIMAGE_COPY_DIR: &str = "app";
const DITTO: &str = "ditto";
const SCRATCH_PREFIX: &str = "otterminal-update-";
#[cfg(unix)]
const EXEC_MODE: u32 = 0o755;

pub const APPIMAGE_ENV: &str = "APPIMAGE";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Form {
    AppBundle,
    AppImage,
    Standalone,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    BuildDir,
    AppImageUnknown,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Installed {
    pub form: Form,
    pub path: PathBuf,
}

impl Installed {
    pub fn launch_path(&self, exe: &Path) -> PathBuf {
        match self.form {
            Form::AppImage => self.path.clone(),
            Form::AppBundle | Form::Standalone => exe.to_path_buf(),
        }
    }
}

pub fn in_build_dir(exe: &Path) -> bool {
    let text = exe.to_string_lossy();
    TARGET_DIRS.iter().any(|d| text.contains(d))
}

pub fn app_bundle(exe: &Path) -> Option<PathBuf> {
    let macos = exe.parent()?;
    let contents = macos.parent()?;
    let app = contents.parent()?;
    let ok = macos.file_name()? == MAC_EXE_DIR
        && contents.file_name()? == MAC_CONTENTS
        && app.extension()? == MAC_APP_EXT;
    ok.then(|| app.to_path_buf())
}

fn appimage_copy(exe: &Path) -> bool {
    let app = exe.parent().and_then(Path::parent);
    app.and_then(Path::file_name)
        .is_some_and(|n| n == APPIMAGE_COPY_DIR)
        && app
            .and_then(Path::parent)
            .and_then(Path::file_name)
            .is_some_and(|n| n == EXE_NAME)
}

pub fn installed(os: OsKind, exe: &Path, appimage: Option<&Path>) -> Result<Installed, Refusal> {
    if in_build_dir(exe) {
        return Err(Refusal::BuildDir);
    }
    let standalone = Installed {
        form: Form::Standalone,
        path: exe.to_path_buf(),
    };
    match os {
        OsKind::Darwin => Ok(app_bundle(exe).map_or(standalone, |path| Installed {
            form: Form::AppBundle,
            path,
        })),
        OsKind::Linux | OsKind::Wsl if appimage_copy(exe) => appimage
            .map(|p| Installed {
                form: Form::AppImage,
                path: p.to_path_buf(),
            })
            .ok_or(Refusal::AppImageUnknown),
        OsKind::Linux | OsKind::Wsl | OsKind::Windows => Ok(standalone),
    }
}

pub fn asset_name(os: OsKind, arch: &str, form: Form) -> Option<&'static str> {
    match (os, arch, form) {
        (OsKind::Darwin, _, _) => Some(MAC_ASSET),
        (OsKind::Linux | OsKind::Wsl, ARCH_X64, Form::AppImage) => Some(LINUX_X64_APPIMAGE),
        (OsKind::Linux | OsKind::Wsl, ARCH_ARM, Form::AppImage) => Some(LINUX_ARM_APPIMAGE),
        (OsKind::Linux | OsKind::Wsl, ARCH_X64, _) => Some(LINUX_X64_BINARY),
        (OsKind::Linux | OsKind::Wsl, ARCH_ARM, _) => Some(LINUX_ARM_BINARY),
        (OsKind::Windows, ARCH_X64, _) => Some(WINDOWS_ASSET),
        _ => None,
    }
}

pub fn scratch() -> Result<tempfile::TempDir, String> {
    tempfile::Builder::new()
        .prefix(SCRATCH_PREFIX)
        .tempdir()
        .map_err(|e| e.to_string())
}

fn asset_url<'a>(rel: &'a Release, name: &str) -> Result<&'a str, String> {
    rel.asset(name)
        .filter(|a| allowed_url(&a.url, &rel.tag, name))
        .map(|a| a.url.as_str())
        .ok_or_else(|| format!("릴리스에 {name} 가 없습니다"))
}

pub async fn fetch_sums(rel: &Release) -> Result<String, String> {
    let url = asset_url(rel, SUMS_NAME)?;
    let dir = scratch()?;
    let path = dir.path().join(SUMS_NAME);
    download(url, &path, SUMS_LIMIT)
        .await
        .map_err(|e| e.to_string())?;
    fs::read_to_string(&path).map_err(|e| e.to_string())
}

pub async fn fetch_verified(rel: &Release, asset: &str, dir: &Path) -> Result<PathBuf, String> {
    let url = asset_url(rel, asset)?;
    let sums = fetch_sums(rel).await?;
    let got = dir.join(format!("{asset}{DOWNLOAD_SUFFIX}"));
    download(url, &got, DOWNLOAD_LIMIT)
        .await
        .map_err(|e| e.to_string())?;
    verify(&got, &sums, asset)?;
    Ok(got)
}

pub fn unpack(os: OsKind, form: Form, got: &Path, dst: &Path) -> Result<PathBuf, String> {
    let new = match os {
        OsKind::Darwin => unzip(got, dst).and_then(|()| one_app(dst)).and_then(|app| {
            let bin = app.join(MAC_CONTENTS).join(MAC_EXE_DIR).join(EXE_NAME);
            match form {
                Form::Standalone if bin.is_file() => Ok(bin),
                Form::Standalone => Err(format!("{} 이 없습니다", bin.display())),
                Form::AppBundle | Form::AppImage => Ok(app),
            }
        }),
        OsKind::Linux | OsKind::Wsl | OsKind::Windows => place(got, dst),
    };
    if new.is_err() {
        discard(got);
        discard(dst);
    }
    new
}

fn place(got: &Path, dst: &Path) -> Result<PathBuf, String> {
    if got != dst {
        fs::rename(got, dst).map_err(|e| e.to_string())?;
    }
    set_exec(dst)?;
    Ok(dst.to_path_buf())
}

fn unzip(zip: &Path, dir: &Path) -> Result<(), String> {
    discard(dir);
    fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    let out = Command::new(command_path(DITTO)?)
        .arg("-x")
        .arg("-k")
        .arg(zip)
        .arg(dir)
        .output()
        .map_err(|e| e.to_string())?;
    let _ = fs::remove_file(zip);
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).into_owned())
    }
}

fn one_app(dir: &Path) -> Result<PathBuf, String> {
    let apps: Vec<PathBuf> = fs::read_dir(dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == MAC_APP_EXT))
        .collect();
    match apps.as_slice() {
        [one] => Ok(one.clone()),
        _ => Err("zip 에 .app 이 하나가 아닙니다".to_owned()),
    }
}

fn discard(p: &Path) {
    let _ = if p.is_dir() {
        fs::remove_dir_all(p)
    } else {
        fs::remove_file(p)
    };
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

pub async fn replace(
    os: OsKind,
    inst: &Installed,
    asset: &str,
    rel: &Release,
) -> Result<(), String> {
    let parent = inst
        .path
        .parent()
        .ok_or("앱 파일의 폴더를 알 수 없습니다")?;
    let got = fetch_verified(rel, asset, parent).await?;
    let staged = staged_path(&inst.path);
    let new = unpack(os, inst.form, &got, &staged)?;
    let swapped = swap(&inst.path, &new).map_err(|e| e.to_string());
    discard(&staged);
    swapped
}

#[cfg(test)]
#[path = "install_tests.rs"]
mod tests;
