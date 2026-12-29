use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, LazyLock};
use std::time::Duration;

use otter_gocompat::oserr;
use otter_gocompat::time::GoTime;
use otter_shared_otterenv::AGENT_LOGIN_DIR_PREFIX;
use otter_shared_otterlog::infof;
use otter_webserver_domain_claudeacct::{Account, AliveFn, Error, Sentinel, State, pick_color};
use regex::Regex;

use crate::files::{LinkFile, link, lock_login, lock_origin, make_private, resolved, unlink};
use crate::identity::{Identity, Refusal, read};
use crate::running::Running;
use crate::turns::Turns;
use crate::{DIR_MODE, FILE_MODE, Logins};

const LOCK_WAIT: Duration = Duration::from_secs(5);
const LAUNCH_WAIT: Duration = Duration::from_secs(2);

static LOGIN_DIR_RE: LazyLock<Regex> = LazyLock::new(|| {
    let prefix = regex::escape(AGENT_LOGIN_DIR_PREFIX);
    Regex::new(&format!("^{prefix}[A-Za-z0-9_-]{{1,64}}$")).expect("상수 정규식")
});

#[derive(Clone)]
pub struct OwnedShape {
    pub origin: PathBuf,
    pub outside_file: fn(&Path) -> bool,
    pub alive: AliveFn,
}

pub(crate) struct Owned {
    pub origin: PathBuf,
    pub login: PathBuf,
    pub outside_file: fn(&Path) -> bool,
    pub running: Running,
    pub turns: Arc<Turns>,
    pub lock_wait: Duration,
    pub launch_wait: Duration,
    pub link_file: LinkFile,
}

impl Owned {
    pub(crate) fn open(shape: OwnedShape, dir: &Path, file: &str) -> Self {
        Self {
            login: shape.origin.join(file),
            origin: shape.origin,
            outside_file: shape.outside_file,
            running: Running::open(dir, shape.alive),
            turns: Arc::default(),
            lock_wait: LOCK_WAIT,
            launch_wait: LAUNCH_WAIT,
            link_file: |from, to| fs::hard_link(from, to),
        }
    }
}

pub(crate) fn keychain() -> Error {
    Error::tagged(
        Sentinel::LoginUnsupported,
        "로그인을 키체인에 두는 설정이라 여러 계정에 쓸 수 없습니다. 로그인을 파일에 두도록 설정하고 다시 로그인하세요".to_owned(),
    )
}

pub(crate) fn holder<'a>(st: &'a State, who: &Identity) -> Option<&'a Account> {
    st.accounts.iter().find(|a| who.owns(a))
}

impl Logins {
    #[must_use]
    pub fn with_lock_wait(mut self, wait: Duration) -> Self {
        if let Some(o) = &mut self.owned {
            o.lock_wait = wait;
        }
        self
    }

    #[cfg(test)]
    pub(crate) fn with_launch_wait(mut self, wait: Duration) -> Self {
        if let Some(o) = &mut self.owned {
            o.launch_wait = wait;
        }
        self
    }

    #[cfg(test)]
    pub(crate) fn with_link_file(mut self, link_file: LinkFile) -> Self {
        if let Some(o) = &mut self.owned {
            o.link_file = link_file;
        }
        self
    }

    pub(crate) fn owned(&self) -> Result<&Owned, Error> {
        self.owned.as_ref().ok_or_else(|| {
            Error::with_detail(Sentinel::Invalid, "로그인을 등록하지 않는 에이전트입니다")
        })
    }

    pub fn add_current(&self) -> Result<(Account, bool), Error> {
        let o = self.owned()?;
        if (o.outside_file)(&o.origin) {
            return Err(keychain());
        }
        let who = read(&o.login)?;
        let _lock = self.store.lock()?;
        let mut st = self.store.load()?;
        let (id, created) = self.enroll(&mut st, &who);
        self.settle(o, &mut st)?;
        let account = found(&st, &id)?;
        if !self.signed_in(&account) {
            return Err(Error::tagged(
                Sentinel::LoginUnsupported,
                "이 폴더에 심볼릭 링크를 만들 수 없어 등록할 수 없습니다".to_owned(),
            ));
        }
        self.save(&st)?;
        Ok((account, created))
    }

    pub fn add_login(&self, name: &str, want: Option<&str>) -> Result<(Account, bool), Error> {
        let o = self.owned()?;
        if !LOGIN_DIR_RE.is_match(name) {
            return Err(Error::with_detail(
                Sentinel::Invalid,
                "로그인 폴더의 이름이 맞지 않습니다",
            ));
        }
        let dir = self.dir.join(name);
        let made = dir.join(self.shape.file);
        let who = read(&made)?;
        let _lock = self.store.lock()?;
        let mut st = self.store.load()?;
        self.settle(o, &mut st)?;
        if let Some(want) = want
            && !who.owns(&found(&st, want)?)
        {
            return Err(Sentinel::AccountMismatch.into());
        }
        let (id, created) = self.enroll(&mut st, &who);
        self.place(o, &made, &id, st.active_id == id)?;
        self.save(&st)?;
        fs::remove_dir_all(&dir)?;
        found(&st, &id).map(|a| (a, created))
    }

    pub fn owns_logins(&self) -> bool {
        self.owned.is_some()
    }

    pub fn needing_login(&self) -> Result<Vec<String>, Error> {
        let st = self.state()?;
        Ok(st
            .accounts
            .iter()
            .filter(|a| !self.signed_in(a))
            .map(|a| a.id.clone())
            .collect())
    }

    pub fn has_accounts(&self) -> bool {
        self.store.load().is_ok_and(|st| !st.accounts.is_empty())
    }

    pub(crate) fn is_default(&self, a: &Account) -> bool {
        self.owned
            .as_ref()
            .is_some_and(|o| read(&o.login).is_ok_and(|who| who.owns(a)))
    }

    pub fn is_running(&self, id: &str) -> bool {
        self.owned.as_ref().is_some_and(|o| o.running.has(id))
    }

    pub fn sweep(&self) -> Result<(), Error> {
        let Some(o) = &self.owned else {
            return Ok(());
        };
        let entries = match fs::read_dir(&self.dir) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(()),
            entries => entries?,
        };
        for entry in entries {
            let entry = entry?;
            if LOGIN_DIR_RE.is_match(&entry.file_name().to_string_lossy()) {
                fs::remove_dir_all(entry.path())?;
            }
        }
        if self.store.load()?.accounts.is_empty() {
            return Ok(());
        }
        let lock = self.store.lock()?;
        self.drop_staged(&o.login)?;
        drop(lock);
        self.state().map(|_| ())
    }

    pub(crate) fn signed_in(&self, a: &Account) -> bool {
        self.owned.is_none() || read(&self.login_path(&a.id)).is_ok_and(|who| who.owns(a))
    }

    pub(crate) fn settled_state(&self, o: &Owned) -> Result<State, Error> {
        let st = self.store.load()?;
        if st.accounts.is_empty() {
            return Ok(st);
        }
        let _lock = self.store.lock()?;
        let mut st = self.store.load()?;
        let before = st.active_id.clone();
        self.settle(o, &mut st)?;
        if st.active_id != before {
            self.save(&st)?;
        }
        Ok(st)
    }

    pub(crate) fn settle(&self, o: &Owned, st: &mut State) -> Result<(), Error> {
        let who = match read(&o.login) {
            Ok(who) => Some(who),
            Err(Refusal::Unreadable) => return Ok(()),
            Err(_) => None,
        };
        let now = who
            .and_then(|who| holder(st, &who))
            .map(|a| a.id.clone())
            .unwrap_or_default();
        if !st.active_id.is_empty() && st.active_id != now {
            let old = self.login_path(&st.active_id);
            if old.is_symlink() {
                unlink(&old)?;
            }
        }
        if !now.is_empty() {
            self.make_dir(&now)?;
            if let Err(e) = link(&o.login, &self.login_path(&now)) {
                infof!(None, "agent-accounts: 활성 계정을 잇지 못했다: {e}");
            }
        }
        st.active_id = now;
        Ok(())
    }

    pub(crate) fn enroll(&self, st: &mut State, who: &Identity) -> (String, bool) {
        let at = st.accounts.iter().position(|a| who.owns(a));
        let created = at.is_none();
        let at = at.unwrap_or_else(|| {
            st.accounts.push(Account {
                id: (self.new_id)(),
                account_uuid: who.user.clone(),
                org_uuid: who.space.clone(),
                added_at: GoTime((self.now)()),
                color: pick_color(&st.accounts),
                ..Account::default()
            });
            st.accounts.len() - 1
        });
        let a = &mut st.accounts[at];
        a.email.clone_from(&who.email);
        a.org_name.clone_from(&who.plan);
        (a.id.clone(), created)
    }

    fn place(&self, o: &Owned, made: &Path, id: &str, active: bool) -> Result<(), Error> {
        if active {
            let to = resolved(&o.login);
            let _origin = lock_origin(&o.origin, o.lock_wait).map_err(busy)?;
            let _file = lock_login(&to, o.lock_wait).map_err(busy)?;
            otter_shared_platform::write_file_atomic(&to, &fs::read(made)?, FILE_MODE)?;
            return Ok(());
        }
        self.make_dir(id)?;
        let to = self.login_path(id);
        let _file = lock_login(&to, o.lock_wait).map_err(busy)?;
        make_private(made)?;
        Ok(fs::rename(made, &to)?)
    }

    pub(crate) fn make_dir(&self, id: &str) -> io::Result<()> {
        oserr::mkdir_all(&self.dir.join(id).to_string_lossy(), DIR_MODE)
    }

    pub(crate) fn save(&self, st: &State) -> Result<(), Error> {
        self.store.update_locked(|cur| {
            cur.clone_from(st);
            Ok(())
        })
    }
}

pub(crate) fn found(st: &State, id: &str) -> Result<Account, Error> {
    st.find(id)
        .map(|i| st.accounts[i].clone())
        .ok_or_else(|| Sentinel::NotFound.into())
}

pub(crate) fn renewing() -> Error {
    Error::tagged(
        Sentinel::ClaudeLockTimeout,
        "이 계정의 토큰을 갱신하는 중입니다. 잠시 뒤 다시 시도하세요".to_owned(),
    )
}

pub(crate) fn busy(e: io::Error) -> Error {
    if e.kind() == io::ErrorKind::TimedOut {
        Error::tagged(
            Sentinel::ClaudeLockTimeout,
            "다른 프로그램이 로그인 파일을 쓰는 중입니다. 잠시 뒤 다시 시도하세요".to_owned(),
        )
    } else {
        e.into()
    }
}
