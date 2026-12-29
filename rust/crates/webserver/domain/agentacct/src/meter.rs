use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Arc;
#[cfg(test)]
use std::time::Duration;

use futures_util::future::BoxFuture;
use otter_webserver_domain_claudeacct::{
    Account, AccountSource, Error, Found, Refreshed, Resets, Row, STATUS_NO_CREDENTIALS,
    STATUS_RELOGIN_REQUIRED, State, Store, SwitchResult, Usage,
};
use time::OffsetDateTime;
use tokio::runtime::{Handle, RuntimeFlavor};
use tokio_util::task::TaskTracker;

use crate::client::LoginApi;
use crate::limits::read_limits;
use crate::login::fingerprint;
use crate::owned::found;
use crate::renew::Renewer;
use crate::{Login, Logins};

const UNAUTHORIZED: u16 = 401;
const LOGIN_NEVER_EXPIRES: i64 = 0;

pub struct Meter {
    logins: Arc<Logins>,
    renewer: Arc<Renewer>,
    jobs: TaskTracker,
}

fn waiting<T>(f: impl FnOnce() -> T) -> T {
    let shares =
        Handle::try_current().is_ok_and(|h| h.runtime_flavor() == RuntimeFlavor::MultiThread);
    if shares {
        tokio::task::block_in_place(f)
    } else {
        f()
    }
}

fn stopped() -> Error {
    Error::new("서버가 끝나는 중이라 계정을 바꾸지 않습니다")
}

pub fn mark_lost(rows: &mut BTreeMap<String, Row>, lost: Vec<String>) {
    for (id, row) in rows.iter_mut() {
        if row.status == STATUS_NO_CREDENTIALS && !lost.contains(id) {
            row.status.clear();
        }
    }
    for id in lost {
        STATUS_RELOGIN_REQUIRED.clone_into(&mut rows.entry(id).or_default().status);
    }
}

impl Meter {
    pub fn new(logins: Arc<Logins>) -> Self {
        Self {
            renewer: Arc::new(Renewer::new(logins.clone())),
            logins,
            jobs: TaskTracker::new(),
        }
    }

    #[cfg(test)]
    pub(crate) fn with_keep(self, keep_for: Duration, keep_gap: Duration) -> Self {
        let mut renewer = Renewer::new(self.logins.clone());
        renewer.keep_for = keep_for;
        renewer.keep_gap = keep_gap;
        Self {
            renewer: Arc::new(renewer),
            ..self
        }
    }

    pub async fn finish(&self) {
        self.jobs.close();
        self.jobs.wait().await;
    }

    fn read(&self, a: &Account) -> Option<Login> {
        Login::read(&self.logins.login_path(&a.id), a)
    }
}

impl AccountSource for Meter {
    type Cred = Login;
    type Api = Arc<dyn LoginApi>;
    const LOG: &'static str = "agent-accounts";

    fn store(&self) -> &Store {
        &self.logins.store
    }

    fn dir(&self) -> &Path {
        &self.logins.dir
    }

    fn sync_active(&self, st: State) -> Result<(State, bool), (bool, Error)> {
        let now = waiting(|| self.logins.state()).map_err(|e| (false, e))?;
        let changed = now.active_id != st.active_id;
        Ok((now, changed))
    }

    fn live_is_account(&self, a: &Account) -> bool {
        self.logins.is_default(a)
    }

    fn skips_as_candidate(&self, _id: &str) -> bool {
        false
    }

    fn switch<'a>(&'a self, id: &'a str) -> BoxFuture<'a, Result<SwitchResult, Error>> {
        let (logins, id) = (self.logins.clone(), id.to_owned());
        Box::pin(async move {
            tokio::task::spawn_blocking(move || logins.switch(&id))
                .await
                .unwrap_or_else(|_| Err(stopped()))
        })
    }

    fn prepare(&self, _a: &Account) {}

    fn find(&self, a: &Account, active: bool) -> Found<Login> {
        let cred = self.read(a);
        Found {
            ok: cred.is_some(),
            cred: cred.unwrap_or_default(),
            live: active || self.logins.is_running(&a.id),
            err: None,
        }
    }

    fn saved(&self, id: &str) -> Option<Login> {
        let st = self.logins.store.load().ok()?;
        self.read(&found(&st, id).ok()?)
    }

    fn fingerprint(&self, c: &Login) -> String {
        fingerprint(c.refresh())
    }

    fn expired(&self, c: &Login, now: OffsetDateTime) -> bool {
        c.expired(now)
    }

    fn expires_at(&self, c: &Login) -> i64 {
        c.expires_at().unwrap_or(i64::MAX)
    }

    fn login_expires_at(&self, _c: &Login) -> i64 {
        LOGIN_NEVER_EXPIRES
    }

    fn refresh<'a>(
        &'a self,
        api: &'a Self::Api,
        a: &'a Account,
        _live: bool,
        force: bool,
    ) -> BoxFuture<'a, Refreshed<Login>> {
        Box::pin(async move {
            if self.jobs.is_closed() {
                return Err((Login::default(), stopped()));
            }
            let job = self.renewer.clone().run(api.clone(), a.clone(), force);
            self.jobs
                .spawn(job)
                .await
                .unwrap_or_else(|_| Err((Login::default(), stopped())))
        })
    }

    fn usage<'a>(
        &'a self,
        api: &'a Self::Api,
        c: &'a Login,
    ) -> BoxFuture<'a, Result<Vec<u8>, Error>> {
        Box::pin(async move {
            let got = api.limits(c).await;
            let status = got.as_ref().err().and_then(Error::http_status);
            if status.is_some_and(|s| s.status == UNAUTHORIZED) {
                self.renewer.note_refused(c);
            }
            got
        })
    }

    fn parse(&self, raw: &[u8], _now: i64) -> Result<Usage, Error> {
        read_limits(raw)
    }

    fn resets<'a>(
        &'a self,
        _api: &'a Self::Api,
        _c: &'a Login,
        _prev: Option<Resets>,
        _now: i64,
    ) -> BoxFuture<'a, Option<Resets>> {
        Box::pin(async { None })
    }
}
