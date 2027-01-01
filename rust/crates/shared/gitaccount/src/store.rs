use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use otter_gocompat::oserr::mkdir_all;
use otter_shared_otterenv::{ACCOUNTS_FILE, BIN_DIR, GIT_ACCOUNTS_DIR};
use otter_shared_platform::{
    FOLD_FOLDER_CASE, Secrets, current, lock_file, normalize_folder, under_folder,
    write_file_atomic,
};

use crate::error::Error;
use crate::model::{Access, Account, Book, Draft, host};
use crate::place::repository_dir;
use crate::render::{slashed, write_all};
use crate::secret::{Safe, SecretKind, remove_file};
use crate::{DIR_MODE, FILE_MODE, keys};

pub const SOURCE_TAB: &str = "tab";
pub const SOURCE_FOLDER: &str = "folder";
pub const SOURCE_DEFAULT: &str = "default";

const LOCK_FILE: &str = ".accounts.lock";
const LOCK_WAIT: Duration = Duration::from_secs(10);
const KNOWN_HOSTS_FILE: &str = "known_hosts";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Resolution {
    pub account: Account,
    pub source: &'static str,
    pub folder: String,
}

pub struct Store {
    dir: PathBuf,
    otterctl: String,
    secrets: Arc<dyn Secrets>,
}

pub(crate) fn safe_tab(id: &str) -> bool {
    !id.is_empty() && !id.starts_with('.') && !id.contains(['/', '\\', ':', '\0', '\n'])
}

fn one_line(value: &str) -> Result<(), Error> {
    if value.chars().any(char::is_control) {
        return Err(Error::invalid("비밀번호나 토큰에 줄바꿈이 들어 있습니다"));
    }
    Ok(())
}

fn folder_key(path: &str) -> Result<String, Error> {
    normalize_folder(path, FOLD_FOLDER_CASE).ok_or_else(|| Error::invalid("절대 경로가 필요합니다"))
}

impl Store {
    pub fn open(home: &Path) -> Self {
        Self::with_secrets(home, Arc::new(current().secrets))
    }

    pub fn with_secrets(home: &Path, secrets: Arc<dyn Secrets>) -> Self {
        let exe = format!("otterctl{}", current().paths.exe_suffix());
        Self {
            dir: home.join(GIT_ACCOUNTS_DIR),
            otterctl: slashed(&home.join(BIN_DIR).join(exe)),
            secrets,
        }
    }

    fn safe(&self) -> Safe<'_> {
        Safe {
            dir: &self.dir,
            secrets: &*self.secrets,
        }
    }

    pub fn key_path(&self, id: &str) -> PathBuf {
        keys::key_path(&self.dir, id)
    }

    pub fn known_hosts_path(&self) -> PathBuf {
        self.dir.join(KNOWN_HOSTS_FILE)
    }

    pub fn book(&self) -> Result<Book, Error> {
        let path = self.dir.join(ACCOUNTS_FILE);
        let body = match fs::read(&path) {
            Ok(body) => body,
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Book::default()),
            Err(e) => return Err(e.into()),
        };
        serde_json::from_slice(&body).map_err(|e| Error::Failed(format!("{}: {e}", path.display())))
    }

    fn change<T>(&self, f: impl FnOnce(&mut Book) -> Result<T, Error>) -> Result<T, Error> {
        mkdir_all(&self.dir.to_string_lossy(), DIR_MODE)?;
        let _lock = lock_file(&self.dir.join(LOCK_FILE), LOCK_WAIT)
            .map_err(|e| Error::Failed(e.to_string()))?;
        let mut book = self.book()?;
        let out = f(&mut book)?;
        book.settle();
        let body = serde_json::to_vec_pretty(&book).map_err(|e| Error::Failed(e.to_string()))?;
        write_file_atomic(&self.dir.join(ACCOUNTS_FILE), &body, FILE_MODE)?;
        write_all(&self.dir, &book, &self.otterctl)?;
        Ok(out)
    }

    pub fn sync(&self) -> Result<(), Error> {
        if self.book()?.accounts.is_empty() {
            return Ok(());
        }
        self.change(|_| Ok(()))
    }

    pub fn add(&self, draft: Draft) -> Result<Account, Error> {
        self.register(draft, &Access::default())
    }

    pub fn register(&self, draft: Draft, access: &Access) -> Result<Account, Error> {
        let secrets = [
            (SecretKind::Password, &access.password),
            (SecretKind::GhToken, &access.gh_token),
        ];
        for (_, value) in secrets {
            one_line(value)?;
        }
        self.change(|book| {
            let mut account = Account {
                id: otter_shared_uuid::new_string(),
                color: book.free_color(),
                has_password: !access.password.is_empty(),
                has_gh_token: !access.gh_token.is_empty(),
                ..Account::default()
            };
            draft.apply(&mut account, &book.default_host)?;
            if !access.key.is_empty() {
                account.public_key = keys::import(&self.dir, &account.id, &access.key)?;
            }
            for (kind, value) in secrets {
                if !value.is_empty() {
                    self.safe().set(&account.id, kind, value)?;
                }
            }
            book.accounts.push(account.clone());
            Ok(account)
        })
    }

    pub fn edit(&self, id: &str, draft: Draft) -> Result<Account, Error> {
        self.change(|book| {
            let default_host = book.default_host.clone();
            let account = book.find_mut(id)?;
            draft.apply(account, &default_host)?;
            Ok(account.clone())
        })
    }

    pub fn remove(&self, id: &str) -> Result<(), Error> {
        self.change(|book| {
            book.find_mut(id)?;
            for kind in SecretKind::ALL {
                self.safe().clear(id, kind)?;
            }
            remove_file(&self.key_path(id))?;
            book.accounts.retain(|a| a.id != id);
            Ok(())
        })
    }

    pub fn set_default(&self, id: &str) -> Result<(), Error> {
        self.change(|book| {
            book.find_mut(id)?;
            id.clone_into(&mut book.default_id);
            Ok(())
        })
    }

    pub fn set_default_host(&self, value: &str) -> Result<(), Error> {
        let wanted = if value.trim().is_empty() {
            String::new()
        } else {
            host(value)?
        };
        self.change(|book| {
            book.default_host = wanted;
            Ok(())
        })
    }

    pub fn set_secret(&self, id: &str, kind: SecretKind, value: &str) -> Result<(), Error> {
        one_line(value)?;
        self.change(|book| {
            let account = book.find_mut(id)?;
            let kept = !value.is_empty();
            if kept {
                self.safe().set(id, kind, value)?;
            } else {
                self.safe().clear(id, kind)?;
            }
            match kind {
                SecretKind::Password => account.has_password = kept,
                SecretKind::GhToken => account.has_gh_token = kept,
            }
            Ok(())
        })
    }

    pub fn secret(&self, id: &str, kind: SecretKind) -> Result<Option<String>, Error> {
        self.safe().get(id, kind)
    }

    fn put_key(
        &self,
        id: &str,
        f: impl FnOnce(&Account) -> Result<String, Error>,
    ) -> Result<(), Error> {
        self.change(|book| {
            let account = book.find_mut(id)?;
            account.public_key = f(account)?;
            Ok(())
        })
    }

    pub fn make_key(&self, id: &str) -> Result<(), Error> {
        self.put_key(id, |a| keys::make(&self.dir, id, &a.email))
    }

    pub fn import_key(&self, id: &str, key: &str) -> Result<(), Error> {
        self.put_key(id, |_| keys::import(&self.dir, id, key))
    }

    pub fn drop_key(&self, id: &str) -> Result<(), Error> {
        self.put_key(id, |_| {
            remove_file(&self.key_path(id)).map(|()| String::new())
        })
    }

    pub fn set_folder(&self, path: &str, id: &str) -> Result<(), Error> {
        let key = folder_key(path)?;
        self.change(|book| {
            if id.is_empty() {
                book.folders.remove(&key);
                return Ok(());
            }
            book.find_mut(id)?;
            book.folders.insert(key, id.to_owned());
            Ok(())
        })
    }

    pub fn set_tab(&self, tool_id: &str, id: &str) -> Result<(), Error> {
        if !safe_tab(tool_id) {
            return Err(Error::invalid("toolId 가 필요합니다"));
        }
        self.change(|book| {
            if id.is_empty() {
                book.tabs.remove(tool_id);
                return Ok(());
            }
            book.find_mut(id)?;
            book.tabs.insert(tool_id.to_owned(), id.to_owned());
            Ok(())
        })
    }

    pub fn prune_tabs(&self, alive: impl Fn(&str) -> bool) -> Result<bool, Error> {
        if self.book()?.tabs.keys().all(|id| alive(id)) {
            return Ok(false);
        }
        self.change(|book| {
            book.tabs.retain(|id, _| alive(id));
            Ok(true)
        })
    }

    pub fn resolve(
        &self,
        tool_id: &str,
        cwd: &str,
        git_dir: &str,
    ) -> Result<Option<Resolution>, Error> {
        let book = self.book()?;
        let found = |id: &str, source: &'static str, folder: &str| {
            book.find(id).map(|account| Resolution {
                account: account.clone(),
                source,
                folder: folder.to_owned(),
            })
        };
        if let Some(hit) = book
            .tabs
            .get(tool_id)
            .and_then(|id| found(id, SOURCE_TAB, ""))
        {
            return Ok(Some(hit));
        }
        let at = repository_dir(Path::new(cwd), git_dir)
            .map_or_else(|| cwd.to_owned(), |p| p.to_string_lossy().into_owned());
        let at = folder_key(&at)?;
        let deepest = book
            .folders
            .iter()
            .filter(|(folder, id)| under_folder(&at, folder) && book.find(id).is_some())
            .max_by_key(|(folder, _)| folder.len());
        if let Some((folder, id)) = deepest {
            return Ok(found(id, SOURCE_FOLDER, folder));
        }
        Ok(found(&book.default_id, SOURCE_DEFAULT, ""))
    }
}
