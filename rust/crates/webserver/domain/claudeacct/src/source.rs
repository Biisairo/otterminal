use std::path::Path;
use std::time::Duration;

use futures_util::future::BoxFuture;
use time::OffsetDateTime;

use crate::creds::{Credential, unix_millis};
use crate::dirlock::lock_claude;
use crate::engine::UsageApi;
use crate::error::{Error, Sentinel};
use crate::fsutil;
use crate::resets::{QUERY_CEDAR, QUERY_JUNIPER, Resets, parse_cedar, parse_juniper};
use crate::service::{Service, SwitchResult};
use crate::store::{Account, State, Store};
use crate::usage::{Usage, parse_usage};

/// 활성 계정의 토큰 갱신 시한이다.
const ACTIVE_REFRESH_T: Duration = Duration::from_secs(6);

pub type Refreshed<C> = Result<C, (C, Error)>;

pub struct Found<C> {
    pub cred: C,
    pub ok: bool,
    pub live: bool,
    pub err: Option<Error>,
}

pub trait AccountSource: Send + Sync + 'static {
    type Cred: Clone + Default + Send + Sync;
    type Api: ?Sized + Send + Sync;
    const LOG: &'static str;

    fn store(&self) -> &Store;
    fn dir(&self) -> &Path;
    fn sync_active(&self, st: State) -> Result<(State, bool), (bool, Error)>;
    fn live_is_account(&self, a: &Account) -> bool;
    fn skips_as_candidate(&self, id: &str) -> bool;
    fn switch<'a>(&'a self, id: &'a str) -> BoxFuture<'a, Result<SwitchResult, Error>>;

    fn prepare(&self, a: &Account);
    fn find(&self, a: &Account, active: bool) -> Found<Self::Cred>;
    fn saved(&self, id: &str) -> Option<Self::Cred>;
    fn fingerprint(&self, c: &Self::Cred) -> String;
    fn expired(&self, c: &Self::Cred, now: OffsetDateTime) -> bool;
    fn expires_at(&self, c: &Self::Cred) -> i64;
    fn login_expires_at(&self, c: &Self::Cred) -> i64;

    fn refresh<'a>(
        &'a self,
        api: &'a Self::Api,
        a: &'a Account,
        live: bool,
        force: bool,
    ) -> BoxFuture<'a, Refreshed<Self::Cred>>;
    fn usage<'a>(
        &'a self,
        api: &'a Self::Api,
        c: &'a Self::Cred,
    ) -> BoxFuture<'a, Result<Vec<u8>, Error>>;
    fn parse(&self, raw: &[u8], now: i64) -> Result<Usage, Error>;
    fn resets<'a>(
        &'a self,
        api: &'a Self::Api,
        c: &'a Self::Cred,
        prev: Option<Resets>,
        now: i64,
    ) -> BoxFuture<'a, Option<Resets>>;
}

pub(crate) async fn fetch_resets(
    api: &dyn UsageApi,
    token: &str,
    prev: Option<Resets>,
    now: i64,
) -> Resets {
    let mut out = Resets {
        fetched_at: now,
        ..Resets::default()
    };
    if let Some(p) = prev {
        out.juniper = p.juniper;
        out.cedar = p.cedar;
    }
    if let Ok(raw) = api.usage_raw(token, QUERY_JUNIPER).await {
        out.juniper = parse_juniper(&raw);
    }
    if let Ok(raw) = api.usage_raw(token, QUERY_CEDAR).await {
        out.cedar = parse_cedar(&raw);
    }
    out
}

impl AccountSource for Service {
    type Cred = Credential;
    type Api = dyn UsageApi;
    const LOG: &'static str = "claude-accounts";

    fn store(&self) -> &Store {
        &self.store
    }

    fn dir(&self) -> &Path {
        &self.dir
    }

    fn sync_active(&self, st: State) -> Result<(State, bool), (bool, Error)> {
        self.sync_active_from(st)
    }

    fn live_is_account(&self, a: &Account) -> bool {
        matches!(
            crate::claudecfg::read_oauth_account(&self.claude.global_config),
            Ok(Some(oa)) if oa.email_address == a.email && oa.organization_uuid == a.org_uuid
        )
    }

    fn skips_as_candidate(&self, id: &str) -> bool {
        self.pinned_running(id)
    }

    fn switch<'a>(&'a self, id: &'a str) -> BoxFuture<'a, Result<SwitchResult, Error>> {
        Box::pin(Service::switch(self, id))
    }

    fn prepare(&self, a: &Account) {
        self.reclaim_profile(a);
    }

    fn find(&self, a: &Account, active: bool) -> Found<Credential> {
        if active
            && self.live_is_account(a)
            && let Ok(Some(c)) = self.live.read()
            && !c.is_empty()
        {
            return Found {
                cred: c,
                ok: true,
                live: true,
                err: None,
            };
        }
        let (cred, err) = match self.backup.read(&a.id) {
            Ok(c) => (c.unwrap_or_default(), None),
            Err(e) => (Credential::default(), Some(e)),
        };
        Found {
            ok: err.is_none() && !cred.is_empty(),
            cred,
            live: false,
            err,
        }
    }

    fn saved(&self, id: &str) -> Option<Credential> {
        self.backup.read(id).ok().flatten()
    }

    fn fingerprint(&self, c: &Credential) -> String {
        c.fingerprint()
    }

    fn expired(&self, c: &Credential, now: OffsetDateTime) -> bool {
        c.expired(unix_millis(now))
    }

    fn expires_at(&self, c: &Credential) -> i64 {
        c.expires_at() / 1000
    }

    fn login_expires_at(&self, c: &Credential) -> i64 {
        c.refresh_token_expires_at() / 1000
    }

    fn refresh<'a>(
        &'a self,
        api: &'a dyn UsageApi,
        a: &'a Account,
        live: bool,
        force: bool,
    ) -> BoxFuture<'a, Refreshed<Credential>> {
        Box::pin(self.refresh_claude(api, a, live, force))
    }

    fn usage<'a>(
        &'a self,
        api: &'a dyn UsageApi,
        c: &'a Credential,
    ) -> BoxFuture<'a, Result<Vec<u8>, Error>> {
        Box::pin(async move { api.usage_raw(&c.access_token(), "").await })
    }

    fn parse(&self, raw: &[u8], _now: i64) -> Result<Usage, Error> {
        parse_usage(raw)
    }

    fn resets<'a>(
        &'a self,
        api: &'a dyn UsageApi,
        c: &'a Credential,
        prev: Option<Resets>,
        now: i64,
    ) -> BoxFuture<'a, Option<Resets>> {
        Box::pin(async move { Some(fetch_resets(api, &c.access_token(), prev, now).await) })
    }
}

impl Service {
    /// 토큰을 갱신한다 (FR-CAC-40~44). 실패하면 그때의 자격증명과 오류를 준다.
    pub(crate) async fn refresh_claude(
        &self,
        api: &dyn UsageApi,
        a: &Account,
        live: bool,
        force: bool,
    ) -> Result<Credential, (Credential, Error)> {
        let none = |e: Error| (Credential::default(), e);
        let empty =
            |c: Option<Credential>| (c.unwrap_or_default(), Error::from(Sentinel::LiveEmpty));
        if live {
            let _lock = lock_claude(&self.claude, self.lock_timeout()).map_err(none)?;
            let cur = match self.live.read() {
                Ok(Some(c)) => c,
                _ => return Err(empty(None)),
            };
            if !force && !cur.expired(unix_millis((self.now)())) {
                return Ok(cur);
            }
            let tr = match tokio::time::timeout(ACTIVE_REFRESH_T, api.refresh(&cur.refresh_token()))
                .await
            {
                Ok(Ok(tr)) => tr,
                Ok(Err(e)) => return Err((cur, e)),
                Err(_) => return Err((cur, Error::new("context deadline exceeded"))),
            };
            let next = cur.with_tokens(&tr, unix_millis((self.now)()));
            if let Err(e) = self.live.write(&next) {
                return Err((cur, e));
            }
            if let Err(e) = self.backup.write(&a.id, &next) {
                otter_shared_otterlog::infof!(
                    None,
                    "claude-accounts: 활성 계정 백업을 쓰지 못했다: {e}"
                );
            }
            return Ok(next);
        }
        if self.pinned_running(&a.id) {
            return self.refresh_pinned(api, a, force).await;
        }
        let _lock = fsutil::lock_file(&self.consume_lock(&a.id), self.lock_timeout())
            .map_err(|e| none(Error::new(e.to_string())))?;
        let cur = match self.backup.read(&a.id) {
            Ok(Some(c)) => c,
            _ => return Err(empty(None)),
        };
        if !force && !cur.expired(unix_millis((self.now)())) {
            return Ok(cur);
        }
        let tr = match api.refresh(&cur.refresh_token()).await {
            Ok(tr) => tr,
            Err(e) => return Err((cur, e)),
        };
        let next = cur.with_tokens(&tr, unix_millis((self.now)()));
        if let Err(e) = self.backup.write(&a.id, &next) {
            return Err((cur, e));
        }
        Ok(next)
    }

    /// 프로필로 실행 중인 계정의 갱신: 프로필 저장소에 쓰고 백업도 맞춘다 (FR-CAC-86).
    async fn refresh_pinned(
        &self,
        api: &dyn UsageApi,
        a: &Account,
        force: bool,
    ) -> Result<Credential, (Credential, Error)> {
        let pl = self.profile_live(&a.id);
        let _lock =
            lock_claude(&pl.paths, self.lock_timeout()).map_err(|e| (Credential::default(), e))?;
        let cur = match pl.read() {
            Ok(Some(c)) if !c.is_empty() => c,
            _ => match self.backup.read(&a.id) {
                Ok(Some(c)) => c,
                _ => return Err((Credential::default(), Sentinel::LiveEmpty.into())),
            },
        };
        if !force && !cur.expired(unix_millis((self.now)())) {
            return Ok(cur);
        }
        let tr = match api.refresh(&cur.refresh_token()).await {
            Ok(tr) => tr,
            Err(e) => return Err((cur, e)),
        };
        let next = cur.with_tokens(&tr, unix_millis((self.now)()));
        if let Err(e) = pl.write(&next) {
            return Err((cur, e));
        }
        if let Err(e) = self.backup.write(&a.id, &next) {
            otter_shared_otterlog::infof!(
                None,
                "claude-accounts: 고정 계정 백업을 쓰지 못했다: {e}"
            );
        }
        Ok(next)
    }
}
