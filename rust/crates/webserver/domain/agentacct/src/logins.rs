use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_gocompat::oserr;
use otter_gocompat::time::GoTime;
use otter_webserver_domain_claudeacct::{
    Account, Clock, Error, IdGen, MappingStore, Patch, Resolution, Sentinel, State, Store,
    pick_color, valid_id,
};

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;

#[derive(Debug, Clone, Copy)]
pub struct LoginShape {
    pub file: &'static str,
    pub empty: &'static str,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Launch {
    pub resolution: Resolution,
    pub login: Option<PathBuf>,
}

pub struct Logins {
    dir: PathBuf,
    shape: LoginShape,
    store: Store,
    now: Clock,
    new_id: IdGen,
}

impl Logins {
    pub fn open(dir: &Path, shape: LoginShape, now: Clock, new_id: IdGen) -> Self {
        Self {
            dir: dir.to_owned(),
            shape,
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
        self.store.load()
    }

    pub fn login_path(&self, id: &str) -> PathBuf {
        self.dir.join(id).join(self.shape.file)
    }

    pub fn add(&self, alias: &str) -> Result<Account, Error> {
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
        self.ensure_login(&account.id)?;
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
        self.store.patch(id, &named(patch)?)
    }

    pub fn reorder(&self, ids: &[String]) -> Result<(), Error> {
        self.store.reorder(ids)
    }

    pub fn remove(&self, id: &str) -> Result<(), Error> {
        if self.store.load()?.find(id).is_none() {
            return Err(Sentinel::NotFound.into());
        }
        self.drop_login(id)?;
        self.mappings().drop_account(id)?;
        self.store.update(|st| {
            st.accounts.retain(|a| a.id != id);
            Ok(())
        })
    }

    pub fn launch(&self, tool_id: &str, cwd: &str) -> Result<Launch, Error> {
        let resolution = self.mappings().resolve(tool_id, cwd)?;
        let login = if resolution.account_id.is_empty() {
            None
        } else {
            Some(self.ensure_login(&resolution.account_id)?)
        };
        Ok(Launch { resolution, login })
    }

    fn ensure_login(&self, id: &str) -> Result<PathBuf, Error> {
        check_id(id)?;
        let path = self.login_path(id);
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.is_file() => return Ok(path),
            Ok(_) => return Err(Error::new("로그인 파일의 자리에 파일이 아닌 것이 있습니다")),
            Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.into()),
            Err(_) => {}
        }
        oserr::mkdir_all(&self.dir.join(id).to_string_lossy(), DIR_MODE)?;
        otter_shared_platform::write_file_atomic(&path, self.shape.empty.as_bytes(), FILE_MODE)?;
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
