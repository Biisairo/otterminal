use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use otter_gocompat::oserr;
use otter_webserver_domain_claudeacct::{
    Error, OUTGOING_EMPTY, OUTGOING_KNOWN, Sentinel, SwitchResult,
};

use crate::files::{
    LinkFile, link_staged, lock_login, lock_origin, resolved, stage_link, staged, stand_in, unlink,
};
use crate::identity::{Refusal, read};
use crate::owned::{busy, found, holder, keychain, renewing};
use crate::{DIR_MODE, Logins};

pub const OUTGOING_ADDED: &str = "added";

pub(crate) struct Swap {
    pub shown: PathBuf,
    pub current: PathBuf,
    pub old: Option<PathBuf>,
    pub new: PathBuf,
    pub link_file: LinkFile,
}

impl Swap {
    pub(crate) fn prepare(&self) -> io::Result<()> {
        stage_link(&self.shown, &self.new)
    }

    pub(crate) fn keep_old(&self) -> io::Result<()> {
        match &self.old {
            Some(old) => stand_in(&self.current, old, self.link_file),
            None => Ok(()),
        }
    }

    pub(crate) fn take_new(&self) -> io::Result<()> {
        stand_in(&self.new, &self.current, self.link_file)
    }

    pub(crate) fn link_new(&self) -> io::Result<()> {
        link_staged(&self.new)
    }

    fn run(&self) -> io::Result<()> {
        self.prepare()?;
        self.keep_old()?;
        self.take_new()?;
        self.link_new()
    }

    fn clear(&self) -> io::Result<()> {
        let places = [Some(&self.new), self.old.as_ref(), Some(&self.current)];
        places
            .into_iter()
            .flatten()
            .try_for_each(|at| unlink(&staged(at)))
    }
}

impl Logins {
    pub fn switch(&self, id: &str) -> Result<SwitchResult, Error> {
        let o = self.owned()?;
        if (o.outside_file)(&o.origin) {
            return Err(keychain());
        }
        let _turn = o.turns.take(id, o.lock_wait).ok_or_else(renewing)?;
        let _lock = self.store.lock()?;
        let mut st = self.store.load()?;
        found(&st, id)?;
        let new = self.login_path(id);
        let current = resolved(&o.login);
        self.make_dir(id)?;
        oserr::mkdir_all(&o.origin.to_string_lossy(), DIR_MODE)?;
        let _origin = lock_origin(&o.origin, o.lock_wait).map_err(busy)?;
        let _current = lock_login(&current, o.lock_wait).map_err(busy)?;
        let _new = lock_login(&new, o.lock_wait).map_err(busy)?;

        self.settle(o, &mut st)?;
        let outgoing = match read(&current) {
            Ok(who) if holder(&st, &who).is_some() => OUTGOING_KNOWN,
            Ok(who) => {
                self.enroll(&mut st, &who);
                self.settle(o, &mut st)?;
                OUTGOING_ADDED
            }
            Err(Refusal::Missing) => OUTGOING_EMPTY,
            Err(refusal) => return Err(refusal.into()),
        };
        self.save(&st)?;
        let from = st.active_id.clone();
        let mut result = SwitchResult {
            from: from.clone(),
            to: id.to_owned(),
            outgoing: outgoing.to_owned(),
            ..SwitchResult::default()
        };
        if from == id {
            result.no_op = true;
            return Ok(result);
        }
        if !self.signed_in(&found(&st, id)?) {
            return Err(Sentinel::ReloginRequired.into());
        }
        let old = (!from.is_empty()).then(|| self.login_path(&from));
        let _old = match &old {
            Some(old) => Some(lock_login(old, o.lock_wait).map_err(busy)?),
            None => None,
        };
        let swap = Swap {
            shown: o.login.clone(),
            current,
            old,
            new,
            link_file: o.link_file,
        };
        if let Err(e) = swap.run() {
            swap.clear()?;
            self.settle(o, &mut st)?;
            self.save(&st)?;
            return Err(e.into());
        }
        id.clone_into(&mut st.active_id);
        self.save(&st)?;
        result.pinned_running = o.running.has(&from);
        Ok(result)
    }

    pub(crate) fn drop_staged(&self, current: &Path) -> io::Result<()> {
        unlink(&staged(&resolved(current)))?;
        for entry in fs::read_dir(&self.dir)? {
            let dir = entry?.path();
            if dir.is_dir() {
                unlink(&staged(&dir.join(self.shape.file)))?;
            }
        }
        Ok(())
    }
}
