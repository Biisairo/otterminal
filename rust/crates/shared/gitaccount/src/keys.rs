use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use otter_gocompat::oserr::mkdir_all;
use otter_shared_platform::{hide_console, write_file_atomic};

use crate::error::Error;
use crate::secret::remove_file;
use crate::{DIR_MODE, FILE_MODE};

const KEYGEN: &str = "ssh-keygen";
const KEYS_DIR: &str = "keys";
const KEY_MAX: usize = 64 * 1024;
const NOT_A_KEY: &str = "SSH 비밀키가 아닙니다. 공개 키(.pub)가 아니라 비밀키를 넣어 주세요";
const WRONG_PASSPHRASE: &str = "incorrect passphrase";

pub(crate) fn key_path(dir: &Path, id: &str) -> PathBuf {
    dir.join(KEYS_DIR).join(id)
}

fn keygen() -> Command {
    let mut c = Command::new(KEYGEN);
    c.stdin(Stdio::null()).env("LC_ALL", "C");
    hide_console(&mut c);
    c
}

fn run(mut c: Command) -> Result<(bool, String, String), Error> {
    let out = c.output().map_err(|e| {
        if e.kind() == io::ErrorKind::NotFound {
            return Error::Failed(format!("{KEYGEN} 를 찾을 수 없습니다"));
        }
        e.into()
    })?;
    let text = |b: &[u8]| String::from_utf8_lossy(b).trim().to_owned();
    Ok((out.status.success(), text(&out.stdout), text(&out.stderr)))
}

fn public_of(private: &Path) -> Result<String, Error> {
    let mut c = keygen();
    c.args(["-y", "-P", "", "-f"]).arg(private);
    let (ok, public, reason) = run(c)?;
    if ok {
        return Ok(public);
    }
    if reason.contains(WRONG_PASSPHRASE) {
        return Err(Error::KeyLocked);
    }
    Err(Error::invalid(NOT_A_KEY))
}

fn staged(dir: &Path, id: &str) -> Result<PathBuf, Error> {
    let keys = dir.join(KEYS_DIR);
    mkdir_all(&keys.to_string_lossy(), DIR_MODE)?;
    let path = keys.join(format!(".{id}.new"));
    remove_file(&path)?;
    Ok(path)
}

pub(crate) fn make(dir: &Path, id: &str, comment: &str) -> Result<String, Error> {
    let fresh = staged(dir, id)?;
    let mut c = keygen();
    c.args(["-q", "-t", "ed25519", "-N", "", "-C", comment, "-f"])
        .arg(&fresh);
    let (ok, _, reason) = run(c)?;
    if !ok {
        return Err(Error::Failed(reason));
    }
    let public = public_of(&fresh)?;
    remove_file(&fresh.with_extension("new.pub"))?;
    fs::rename(&fresh, key_path(dir, id))?;
    Ok(public)
}

pub(crate) fn import(dir: &Path, id: &str, body: &str) -> Result<String, Error> {
    let body = body.replace("\r\n", "\n");
    let body = body.trim();
    if body.is_empty() || body.len() > KEY_MAX {
        return Err(Error::invalid(NOT_A_KEY));
    }
    let fresh = staged(dir, id)?;
    write_file_atomic(&fresh, format!("{body}\n").as_bytes(), FILE_MODE)?;
    let public = public_of(&fresh).inspect_err(|_| {
        let _ = fs::remove_file(&fresh);
    })?;
    fs::rename(&fresh, key_path(dir, id))?;
    Ok(public)
}

fn ssh_value(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/").replace('%', "%%")
}

pub fn ssh_args(key: &Path, known_hosts: &Path) -> Vec<String> {
    let option = |v: String| ["-o".to_owned(), v];
    let mut args = vec![
        "-F".to_owned(),
        "none".to_owned(),
        "-i".to_owned(),
        ssh_value(key),
    ];
    args.extend(option("IdentitiesOnly=yes".to_owned()));
    args.extend(option("IdentityAgent=none".to_owned()));
    args.extend(option("StrictHostKeyChecking=accept-new".to_owned()));
    args.extend(option(format!(
        "UserKnownHostsFile=\"{}\"",
        ssh_value(known_hosts)
    )));
    args
}
