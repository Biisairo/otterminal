use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_gocompat::oserr;
use otter_gocompat::time::GoTime;
use otter_webserver_domain_claudeacct::{
    Account, Clock, Error, HistoryEntry, IdGen, MappingStore, Patch, Resolution, Sentinel, State,
    Store, pick_color, read_history, valid_id,
};

use crate::owned::{Owned, OwnedShape, renewing};
use crate::{DIR_MODE, FILE_MODE};

pub const SOURCE_ACTIVE: &str = "active";

#[derive(Clone)]
pub enum LoginKind {
    Bundle { empty: &'static str },
    Owned(OwnedShape),
}

pub struct LoginShape {
    pub file: &'static str,
    pub kind: LoginKind,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Launch {
    pub resolution: Resolution,
    pub login: Option<PathBuf>,
}

pub struct Logins {
    pub(crate) dir: PathBuf,
    pub(crate) shape: LoginShape,
    pub(crate) store: Store,
    pub(crate) owned: Option<Owned>,
    pub(crate) now: Clock,
    pub(crate) new_id: IdGen,
}

impl Logins {
    pub fn open(dir: &Path, shape: LoginShape, now: Clock, new_id: IdGen) -> Self {
        let owned = match &shape.kind {
            LoginKind::Owned(o) => Some(Owned::open(o.clone(), dir, shape.file)),
            LoginKind::Bundle { .. } => None,
        };
        Self {
            dir: dir.to_owned(),
            shape,
            owned,
            store: Store::open(dir),
            now,
            new_id,
        }
    }

    pub fn mappings(&self) -> MappingStore<'_> {
        MappingStore {
            dir: &self.dir,
            store: &self.store,
        }
    }

    pub fn state(&self) -> Result<State, Error> {
        match &self.owned {
            Some(o) => self.settled_state(o),
            None => self.store.load(),
        }
    }

    pub fn login_path(&self, id: &str) -> PathBuf {
        self.dir.join(id).join(self.shape.file)
    }

    pub fn add(&self, alias: &str) -> Result<Account, Error> {
        let LoginKind::Bundle { empty } = self.shape.kind else {
            return Err(Error::with_detail(
                Sentinel::Invalid,
                "이름만으로 만들 수 없는 에이전트입니다",
            ));
        };
        let named = named(&Patch {
            alias: Some(alias.to_owned()),
            ..Patch::default()
        })?;
        named.validate()?;
        let mut account = Account {
            id: (self.new_id)(),
            alias: named.alias.unwrap_or_default(),
            added_at: GoTime((self.now)()),
            ..Account::default()
        };
        self.ensure_login(&account.id, empty)?;
        let saved = self.store.update(|st| {
            account.color = pick_color(&st.accounts);
            st.accounts.push(account.clone());
            Ok(())
        });
        if let Err(e) = saved {
            self.drop_login(&account.id)?;
            return Err(e);
        }
        Ok(account)
    }

    pub fn update(&self, id: &str, patch: &Patch) -> Result<Account, Error> {
        if self.owned.is_some() {
            return self.store.patch(id, patch);
        }
        self.store.patch(id, &named(patch)?)
    }

    pub fn reorder(&self, ids: &[String]) -> Result<(), Error> {
        self.store.reorder(ids)
    }

    pub fn history(&self, limit: usize) -> Result<Vec<HistoryEntry>, Error> {
        read_history(&self.dir, limit)
    }

    pub fn remove(&self, id: &str) -> Result<(), Error> {
        if self.store.load()?.find(id).is_none() {
            return Err(Sentinel::NotFound.into());
        }
        self.drop_login(id)?;
        self.mappings().drop_account(id)?;
        self.store.update(|st| {
            st.accounts.retain(|a| a.id != id);
            if st.active_id == id {
                st.active_id.clear();
            }
            Ok(())
        })
    }

    pub fn resolve(&self, tool_id: &str, cwd: &str) -> Result<Resolution, Error> {
        let mut found = self.mappings().resolve(tool_id, cwd)?;
        if found.account_id.is_empty() && self.owned.is_some() {
            found.account_id = self.state()?.active_id;
            if !found.account_id.is_empty() {
                found.source = SOURCE_ACTIVE.to_owned();
            }
        }
        Ok(found)
    }

    pub fn launch(&self, tool_id: &str, cwd: &str, pid: Option<i32>) -> Result<Launch, Error> {
        let resolution = self.resolve(tool_id, cwd)?;
        let id = &resolution.account_id;
        if id.is_empty() {
            return Ok(Launch {
                resolution,
                login: None,
            });
        }
        let login = match (&self.shape.kind, &self.owned) {
            (LoginKind::Bundle { empty }, _) => self.ensure_login(id, empty)?,
            (_, owned) => {
                let _turn = match owned {
                    Some(o) => Some(o.turns.take(id, o.launch_wait).ok_or_else(renewing)?),
                    None => None,
                };
                let st = self.state()?;
                let at = st.find(id).ok_or(Error::from(Sentinel::NotFound))?;
                if !self.signed_in(&st.accounts[at]) {
                    return Err(Sentinel::ReloginRequired.into());
                }
                if let (Some(o), Some(pid)) = (owned, pid) {
                    o.running.note(pid, id)?;
                }
                self.login_path(id)
            }
        };
        Ok(Launch {
            resolution,
            login: Some(login),
        })
    }

    fn ensure_login(&self, id: &str, empty: &str) -> Result<PathBuf, Error> {
        check_id(id)?;
        let path = self.login_path(id);
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.is_file() => return Ok(path),
            Ok(_) => return Err(Error::new("로그인 파일의 자리에 파일이 아닌 것이 있습니다")),
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
            Err(_) => {}
        }
        oserr::mkdir_all(&self.dir.join(id).to_string_lossy(), DIR_MODE)?;
        otter_shared_platform::write_file_atomic(&path, empty.as_bytes(), FILE_MODE)?;
        Ok(path)
    }

    fn drop_login(&self, id: &str) -> Result<(), Error> {
        check_id(id)?;
        match fs::remove_dir_all(self.dir.join(id)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }
}

fn named(patch: &Patch) -> Result<Patch, Error> {
    let alias = patch.alias.as_ref().map(|a| a.trim().to_owned());
    if alias.as_ref().is_some_and(String::is_empty) {
        return Err(Error::with_detail(Sentinel::Invalid, "이름이 필요합니다"));
    }
    Ok(Patch {
        alias,
        ..patch.clone()
    })
}

fn check_id(id: &str) -> Result<(), Error> {
    if valid_id(id) {
        Ok(())
    } else {
        Err(Sentinel::InvalidId.into())
    }
}
