use std::fs;
use std::io;
use std::sync::{Arc, Mutex, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use otter_gocompat::oserr;
use otter_shared_otterlog::infof;
use otter_webserver_domain_claudeacct::{Account, Error, Refreshed, Sentinel};

use crate::client::{LoginApi, Renewed};
use crate::files::{lock_login, lock_origin, resolved};
use crate::login::fingerprint;
use crate::owned::{busy, renewing};
use crate::turns::Turn;
use crate::{DIR_MODE, FILE_MODE, Login, Logins};

const KEEP_FOR: Duration = Duration::from_secs(60);
const KEEP_GAP: Duration = Duration::from_secs(1);

enum Step {
    Works(Login),
    Due(Login, Turn),
}

pub(crate) struct Renewer {
    pub logins: Arc<Logins>,
    pub keep_for: Duration,
    pub keep_gap: Duration,
    refused: Mutex<String>,
}

fn failed(e: Error) -> (Login, Error) {
    (Login::default(), e)
}

fn halted() -> (Login, Error) {
    failed(Error::new("토큰을 갱신하던 작업이 멈췄습니다"))
}

impl Renewer {
    pub(crate) fn new(logins: Arc<Logins>) -> Self {
        Self {
            logins,
            keep_for: KEEP_FOR,
            keep_gap: KEEP_GAP,
            refused: Mutex::default(),
        }
    }

    pub(crate) fn note_refused(&self, login: &Login) {
        *self.refused.lock().unwrap_or_else(PoisonError::into_inner) = fingerprint(login.access());
    }

    fn was_refused(&self, login: &Login) -> bool {
        let refused = self.refused.lock().unwrap_or_else(PoisonError::into_inner);
        *refused == fingerprint(login.access())
    }

    pub(crate) async fn run(
        self: Arc<Self>,
        api: Arc<dyn LoginApi>,
        a: Account,
        force: bool,
    ) -> Refreshed<Login> {
        let (me, of) = (self.clone(), a.clone());
        let begun = tokio::task::spawn_blocking(move || me.begin(&of, force)).await;
        let (used, turn) = match begun {
            Ok(Ok(Step::Works(login))) => return Ok(login),
            Ok(Ok(Step::Due(login, turn))) => (login, turn),
            Ok(Err(e)) => return Err(e),
            Err(_) => return Err(halted()),
        };
        let got = match api.renew(&used).await {
            Ok(got) => got,
            Err(e) => return Err((used, e)),
        };
        tokio::task::spawn_blocking(move || {
            let _turn = turn;
            self.keep(&a, &used, &got).map_err(|e| (used, e))
        })
        .await
        .unwrap_or_else(|_| Err(halted()))
    }

    fn begin(&self, a: &Account, force: bool) -> Result<Step, (Login, Error)> {
        let l = &self.logins;
        let o = l.owned().map_err(failed)?;
        let path = l.login_path(&a.id);
        let before = Login::read(&path, a);
        let turn = o
            .turns
            .take(&a.id, o.lock_wait)
            .ok_or_else(|| failed(renewing()))?;
        let in_use = l.state().map_err(failed)?.active_id == a.id || l.is_running(&a.id);
        let now = Login::read(&path, a).ok_or_else(|| failed(Sentinel::NotLoggedIn.into()))?;
        let works = !now.expired((l.now)());
        if in_use {
            return if works && !self.was_refused(&now) {
                Ok(Step::Works(now))
            } else {
                let e = Error::new("쓰고 있는 에이전트가 토큰을 갱신하기를 기다립니다");
                Err((now, e))
            };
        }
        if works && (!force || before.is_some_and(|b| !b.same_tokens(&now))) {
            return Ok(Step::Works(now));
        }
        Ok(Step::Due(now, turn))
    }

    fn keep(&self, a: &Account, used: &Login, got: &Renewed) -> Result<Login, Error> {
        let until = Instant::now() + self.keep_for;
        loop {
            match self.logins.store_renewed(&a.id, used, got) {
                Ok(Some(login)) => return Ok(login),
                Ok(None) => {
                    return Login::read(&self.logins.login_path(&a.id), a)
                        .ok_or_else(|| Sentinel::NotLoggedIn.into());
                }
                Err(_) if Instant::now() < until => thread::sleep(self.keep_gap),
                Err(e) => {
                    infof!(None, "agent-accounts: 갱신한 토큰을 저장하지 못했다: {e}");
                    return Err(e);
                }
            }
        }
    }
}

impl Logins {
    fn store_renewed(&self, id: &str, used: &Login, got: &Renewed) -> Result<Option<Login>, Error> {
        let o = self.owned()?;
        let _lock = self.store.lock()?;
        if !self.login_path(id).exists() {
            return Ok(None);
        }
        let at = resolved(&self.login_path(id));
        oserr::mkdir_all(&o.origin.to_string_lossy(), DIR_MODE)?;
        let _origin = lock_origin(&o.origin, o.lock_wait).map_err(busy)?;
        let _file = lock_login(&at, o.lock_wait).map_err(busy)?;
        let raw = match fs::read(&at) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
            raw => raw?,
        };
        let Some(now) = Login::parse(&raw).filter(|now| now.same_tokens(used)) else {
            return Ok(None);
        };
        let next = now.renewed(got, (self.now)());
        let text = next.text().map_err(|e| Error::new(e.to_string()))?;
        otter_shared_platform::write_file_atomic(&at, &text, FILE_MODE)?;
        Ok(Some(next))
    }
}
