use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_gocompat::oserr::mkdir_all;
use otter_shared_platform::{Secrets, write_file_atomic};

use crate::error::Error;
use crate::{DIR_MODE, FILE_MODE};

const SERVICE: &str = "otterminal-git-accounts";
const SECRETS_DIR: &str = "secrets";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SecretKind {
    Password,
    GhToken,
}

impl SecretKind {
    pub const ALL: [SecretKind; 2] = [SecretKind::Password, SecretKind::GhToken];

    fn name(self) -> &'static str {
        match self {
            SecretKind::Password => "password",
            SecretKind::GhToken => "gh-token",
        }
    }
}

pub(crate) struct Safe<'a> {
    pub dir: &'a Path,
    pub secrets: &'a dyn Secrets,
}

impl Safe<'_> {
    fn file(&self, id: &str, kind: SecretKind) -> PathBuf {
        self.dir
            .join(SECRETS_DIR)
            .join(format!("{id}.{}", kind.name()))
    }

    pub fn get(&self, id: &str, kind: SecretKind) -> Result<Option<String>, Error> {
        match fs::read_to_string(self.file(id, kind)) {
            Ok(text) => return Ok(Some(text)),
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e.into()),
        }
        if !self.secrets.available() {
            return Ok(None);
        }
        self.secrets
            .get(SERVICE, &format!("{id}:{}", kind.name()))
            .map_err(|e| Error::Failed(e.to_string()))
    }

    pub fn set(&self, id: &str, kind: SecretKind, value: &str) -> Result<(), Error> {
        let file = self.file(id, kind);
        let kept = self.secrets.available()
            && self
                .secrets
                .set(SERVICE, &format!("{id}:{}", kind.name()), value)
                .is_ok();
        if kept {
            return remove_file(&file);
        }
        mkdir_all(&self.dir.join(SECRETS_DIR).to_string_lossy(), DIR_MODE)?;
        write_file_atomic(&file, value.as_bytes(), FILE_MODE)?;
        Ok(())
    }

    pub fn clear(&self, id: &str, kind: SecretKind) -> Result<(), Error> {
        remove_file(&self.file(id, kind))?;
        if !self.secrets.available() {
            return Ok(());
        }
        self.secrets
            .delete(SERVICE, &format!("{id}:{}", kind.name()))
            .map_err(|e| Error::Failed(e.to_string()))
    }
}

pub(crate) fn remove_file(path: &Path) -> Result<(), Error> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}
