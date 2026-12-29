use std::collections::{BTreeMap, VecDeque};
use std::fs;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use futures_util::future::BoxFuture;
use otter_webserver_domain_claudeacct::{
    AUTO_OFF, Account, AccountSource, Auto, BY_AUTO, BY_OTTERCTL, Clock, Engine, Error,
    HttpStatusError, Row, STATUS_NO_CREDENTIALS, STATUS_OK, STATUS_RELOGIN_REQUIRED,
    STATUS_TOKEN_EXPIRED, STATUS_UNAVAILABLE, STRATEGY_BEST, Sentinel, SwitchRequest, read_history,
};
use serde_json::{Value, json};
use time::OffsetDateTime;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

use super::owned::{Desk, desk, login, open, refresh_of, token};
use crate::{Login, LoginApi, Logins, Meter, Renewed, mark_lost};

const SHORT: Duration = Duration::from_millis(40);
const GAP: Duration = Duration::from_millis(5);
const LONG: Duration = Duration::from_secs(10);

struct Fake {
    limits: Mutex<VecDeque<Result<Vec<u8>, Error>>>,
    renewals: Mutex<VecDeque<Result<Renewed, Error>>>,
    asked: Mutex<Vec<String>>,
    used: Mutex<Vec<String>>,
    began: Semaphore,
    go: Semaphore,
}

fn status(status: u16) -> Error {
    HttpStatusError {
        status,
        retry_after: String::new(),
    }
    .into()
}

fn five(pct: i64) -> Vec<u8> {
    json!({"rate_limit": {"primary_window": {
        "used_percent": pct, "limit_window_seconds": 18_000, "reset_at": 9_000,
    }}})
    .to_string()
    .into_bytes()
}

fn renewed(name: &str) -> Renewed {
    Renewed {
        id_token: String::new(),
        access_token: access(name, 5_000),
        refresh_token: format!("r-{name}"),
    }
}

fn access(name: &str, exp: i64) -> String {
    token(&json!({"exp": exp, "jti": name}))
}

impl LoginApi for Fake {
    fn limits<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Vec<u8>, Error>> {
        self.asked.lock().unwrap().push(login.access().to_owned());
        let next = self.limits.lock().unwrap().pop_front();
        Box::pin(async move { next.unwrap_or_else(|| Ok(five(10))) })
    }

    fn renew<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Renewed, Error>> {
        self.used.lock().unwrap().push(login.refresh().to_owned());
        self.began.add_permits(1);
        Box::pin(async move {
            self.go.acquire().await.unwrap().forget();
            let next = self.renewals.lock().unwrap().pop_front();
            next.unwrap_or_else(|| Ok(renewed("new")))
        })
    }
}

struct Rig {
    d: Desk,
    logins: Arc<Logins>,
    meter: Arc<Meter>,
    fake: Arc<Fake>,
    api: Arc<Arc<dyn LoginApi>>,
    a: Account,
    b: Account,
}

fn rig_with(lock: Duration, keep: Duration) -> Rig {
    let d = desk();
    let (a, b) = d.two();
    let logins = Arc::new(
        open(&d.base, &d.alive)
            .with_lock_wait(lock)
            .with_launch_wait(lock),
    );
    let st = logins.state().unwrap();
    let of = |id: &str| st.accounts[st.find(id).unwrap()].clone();
    let fake = Arc::new(Fake {
        limits: Mutex::default(),
        renewals: Mutex::default(),
        asked: Mutex::default(),
        used: Mutex::default(),
        began: Semaphore::new(0),
        go: Semaphore::new(100),
    });
    Rig {
        meter: Arc::new(Meter::new(logins.clone()).with_keep(keep, GAP)),
        api: Arc::new(fake.clone() as Arc<dyn LoginApi>),
        a: of(&a),
        b: of(&b),
        d,
        logins,
        fake,
    }
}

fn rig() -> Rig {
    rig_with(LONG, LONG)
}

impl Rig {
    fn put(&self, a: &Account, user: &str, access: &str, refresh: &str) {
        let mut v = login(user, "s1", refresh);
        v["tokens"]["access_token"] = json!(access);
        fs::write(self.logins.login_path(&a.id), v.to_string()).unwrap();
    }

    fn expire(&self, a: &Account, user: &str) {
        self.put(a, user, &access("old", -10), &format!("r-{user}"));
    }

    fn doc(&self, a: &Account) -> Value {
        serde_json::from_slice(&fs::read(self.logins.login_path(&a.id)).unwrap()).unwrap()
    }

    fn token_of(&self, a: &Account) -> String {
        refresh_of(&self.logins.login_path(&a.id))
    }

    async fn refresh(&self, a: &Account, force: bool) -> Result<Login, Error> {
        self.meter
            .refresh(&self.api, a, false, force)
            .await
            .map_err(|(_, e)| e)
    }

    fn used(&self) -> Vec<String> {
        self.fake.used.lock().unwrap().clone()
    }

    fn hold(&self) {
        self.fake.go.forget_permits(100);
    }

    async fn began(&self) {
        self.fake.began.acquire().await.unwrap().forget();
    }

    fn engine(&self, now: i64) -> Engine<Meter> {
        let clock: Clock = Arc::new(move || OffsetDateTime::from_unix_timestamp(now).unwrap());
        let mut eng = Engine::with_source(self.meter.clone(), self.api.clone(), clock);
        eng.stagger = Duration::from_millis(1);
        eng
    }

    fn runs(&self, a: &Account, pid: i32) {
        self.d.alive.lock().unwrap().insert(pid);
        self.logins.mappings().set_tab("t1", &a.id).unwrap();
        self.logins.launch("t1", &self.d.cwd(), Some(pid)).unwrap();
    }
}

#[tokio::test]
async fn an_idle_login_that_ran_out_is_renewed_and_kept() {
    let r = rig();
    r.expire(&r.b, "bob");
    let got = r.refresh(&r.b, false).await.unwrap();
    assert_eq!(got.refresh(), "r-new");
    let doc = r.doc(&r.b);
    assert_eq!(doc["tokens"]["refresh_token"], "r-new");
    assert_eq!(doc["tokens"]["access_token"], json!(access("new", 5_000)));
    assert_eq!(doc["tokens"]["account_id"], "s1");
    assert_eq!(doc["kept"], json!({"by": "newer versions"}));
    assert_eq!(doc["last_refresh"], "1970-01-01T00:00:00Z");
    assert!(r.d.is_file(&r.b.id));
    assert_eq!(r.token_of(&r.a), "r-ann");
    assert_eq!(r.used(), ["r-bob"]);
    assert!(r.logins.needing_login().unwrap().is_empty());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let meta = fs::metadata(r.logins.login_path(&r.b.id)).unwrap();
        assert_eq!(meta.permissions().mode() & 0o777, 0o600);
    }
}

#[tokio::test]
async fn a_login_that_still_works_is_left_alone() {
    let r = rig();
    r.put(&r.b, "bob", &access("ok", 10), "r-bob");
    assert_eq!(r.refresh(&r.b, false).await.unwrap().refresh(), "r-bob");
    r.put(&r.b, "bob", "no-date", "r-bob");
    assert_eq!(r.refresh(&r.b, false).await.unwrap().refresh(), "r-bob");
    assert!(r.used().is_empty());
}

#[tokio::test]
async fn logins_in_use_are_never_renewed() {
    let r = rig();
    r.expire(&r.a, "ann");
    r.expire(&r.b, "bob");
    r.runs(&r.b, 41);
    for a in [&r.a, &r.b] {
        for force in [false, true] {
            let e = r.refresh(a, force).await.err().unwrap();
            assert!(!e.is(Sentinel::ReloginRequired), "{e}");
        }
    }
    assert!(r.used().is_empty());
    r.d.alive.lock().unwrap().clear();
    r.refresh(&r.b, false).await.unwrap();
    assert_eq!(r.used(), ["r-bob"]);
}

#[tokio::test]
async fn a_refused_login_in_use_is_read_again() {
    let r = rig();
    r.put(&r.a, "ann", &access("one", 10), "r-ann");
    let cred = r.meter.find(&r.a, true).cred;
    r.fake.limits.lock().unwrap().push_back(Err(status(401)));
    assert!(r.meter.usage(&r.api, &cred).await.is_err());
    assert!(r.refresh(&r.a, true).await.is_err());
    r.put(&r.a, "ann", &access("two", 10), "r-ann-2");
    assert_eq!(r.refresh(&r.a, true).await.unwrap().refresh(), "r-ann-2");
    assert!(r.used().is_empty());
}

#[tokio::test]
async fn a_renewed_login_is_kept_when_nobody_waits() {
    let r = rig();
    r.expire(&r.b, "bob");
    r.hold();
    tokio::select! {
        _ = r.refresh(&r.b, false) => unreachable!(),
        () = r.began() => {}
    }
    r.fake.go.add_permits(1);
    r.meter.finish().await;
    assert_eq!(r.token_of(&r.b), "r-new");
    r.expire(&r.b, "bob");
    assert!(r.refresh(&r.b, false).await.is_err());
    assert_eq!(r.used().len(), 1);
}

#[tokio::test(flavor = "multi_thread")]
async fn keeping_is_tried_again_until_it_works() {
    let r = rig_with(GAP, LONG);
    r.expire(&r.b, "bob");
    let path = r.logins.login_path(&r.b.id).with_extension("json.lock");
    let lock = fs::File::create(path).unwrap();
    lock.lock().unwrap();
    let (got, ()) = tokio::join!(r.refresh(&r.b, false), async {
        r.began().await;
        tokio::time::sleep(SHORT * 3).await;
        assert_eq!(r.token_of(&r.b), "r-bob");
        drop(lock);
    });
    assert_eq!(got.unwrap().refresh(), "r-new");
    assert_eq!((r.token_of(&r.b), r.used().len()), ("r-new".to_owned(), 1));
}

#[tokio::test(flavor = "multi_thread")]
async fn keeping_gives_up_in_the_end() {
    let r = rig_with(GAP, SHORT);
    r.expire(&r.b, "bob");
    let lock = fs::File::create(r.d.base.join("home/auth.lock")).unwrap();
    lock.lock().unwrap();
    let e = r.refresh(&r.b, false).await.err().unwrap();
    assert!(!e.to_string().contains("r-new"), "{e}");
    assert_eq!(r.token_of(&r.b), "r-bob");
}

#[tokio::test]
async fn a_login_that_changed_meanwhile_is_not_overwritten() {
    let r = rig();
    r.expire(&r.b, "bob");
    r.hold();
    let (got, ()) = tokio::join!(r.refresh(&r.b, false), async {
        r.began().await;
        r.put(&r.b, "bob", &access("theirs", 10), "r-theirs");
        r.fake.go.add_permits(1);
    });
    assert_eq!(got.unwrap().refresh(), "r-theirs");
    assert_eq!(r.token_of(&r.b), "r-theirs");
}

#[tokio::test]
async fn an_account_removed_meanwhile_does_not_come_back() {
    let r = rig();
    r.expire(&r.b, "bob");
    r.hold();
    let (got, ()) = tokio::join!(r.refresh(&r.b, false), async {
        r.began().await;
        r.logins.remove(&r.b.id).unwrap();
        r.fake.go.add_permits(1);
    });
    assert!(got.is_err());
    assert!(!r.d.base.join("accounts").join(&r.b.id).exists());
}

#[tokio::test(flavor = "multi_thread")]
async fn one_account_is_renewed_once_at_a_time() {
    let r = rig();
    r.expire(&r.b, "bob");
    r.hold();
    let (one, two, ()) = tokio::join!(r.refresh(&r.b, true), r.refresh(&r.b, true), async {
        r.began().await;
        tokio::time::sleep(SHORT).await;
        r.fake.go.add_permits(100);
    });
    assert_eq!(one.unwrap().refresh(), "r-new");
    assert_eq!(two.unwrap().refresh(), "r-new");
    assert_eq!(r.used(), ["r-bob"]);
}

#[tokio::test(flavor = "multi_thread")]
async fn launching_and_switching_wait_for_the_renewal() {
    type Act = fn(&Logins, &str, &str) -> Result<(), Error>;
    let launch: Act = |l, _, cwd| l.launch("t1", cwd, Some(41)).map(|_| ());
    let switch: Act = |l, id, _| l.switch(id).map(|_| ());
    for act in [launch, switch] {
        for (wait, waits) in [(LONG, true), (GAP, false)] {
            let r = rig_with(wait, LONG);
            r.d.alive.lock().unwrap().insert(41);
            r.logins.mappings().set_tab("t1", &r.b.id).unwrap();
            r.expire(&r.b, "bob");
            r.hold();
            let (logins, id, cwd) = (r.logins.clone(), r.b.id.clone(), r.d.cwd());
            let (kept, acted) = tokio::join!(r.refresh(&r.b, false), async {
                r.began().await;
                let acting = tokio::task::spawn_blocking(move || {
                    let done = act(&logins, &id, &cwd);
                    (done, refresh_of(&logins.login_path(&id)))
                });
                if waits {
                    tokio::time::sleep(SHORT).await;
                    assert!(!acting.is_finished());
                    r.fake.go.add_permits(1);
                    return acting.await.unwrap();
                }
                let acted = acting.await.unwrap();
                r.fake.go.add_permits(1);
                acted
            });
            assert_eq!(kept.unwrap().refresh(), "r-new");
            if waits {
                acted.0.unwrap();
                assert_eq!(acted.1, "r-new");
                assert!(r.refresh(&r.b, true).await.is_ok());
                assert_eq!(r.used().len(), 1);
            } else {
                assert!(acted.0.unwrap_err().is(Sentinel::ClaudeLockTimeout));
            }
        }
    }
}

#[tokio::test]
async fn limits_are_asked_for_every_account() {
    let r = rig();
    r.expire(&r.b, "bob");
    let eng = r.engine(1_000);
    eng.tick(&CancellationToken::new()).await;
    let rows = eng.rows();
    for a in [&r.a, &r.b] {
        assert_eq!(rows[&a.id].status, STATUS_OK);
        let five = rows[&a.id].last_good.as_ref().unwrap().five_hour.unwrap();
        assert_eq!((five.pct, five.resets_at), (10.0, 9_000));
    }
    assert_eq!(
        *r.fake.asked.lock().unwrap(),
        ["at".to_owned(), access("new", 5_000)]
    );
    assert!(
        eng.fetch_now(&r.a.id)
            .await
            .unwrap_err()
            .is(Sentinel::TooSoon)
    );
}

#[tokio::test]
async fn a_refused_idle_login_is_renewed_and_asked_again() {
    let r = rig();
    r.fake.limits.lock().unwrap().push_back(Err(status(401)));
    let eng = r.engine(1_000);
    eng.fetch_now(&r.b.id).await.unwrap();
    assert_eq!(eng.rows()[&r.b.id].status, STATUS_OK);
    assert_eq!(r.used(), ["r-bob"]);
}

#[tokio::test]
async fn failures_keep_the_last_limits() {
    let r = rig();
    r.engine(1_000).fetch_now(&r.a.id).await.unwrap();
    for (answer, want) in [
        (Err(status(429)), "rate_limited"),
        (Err(status(500)), STATUS_UNAVAILABLE),
        (Ok(b"{}".to_vec()), STATUS_UNAVAILABLE),
        (Err(status(401)), STATUS_TOKEN_EXPIRED),
    ] {
        let eng = r.engine(1_500);
        eng.load().unwrap();
        r.fake.limits.lock().unwrap().push_back(answer);
        eng.fetch_now(&r.a.id).await.unwrap();
        let row = &eng.rows()[&r.a.id];
        assert_eq!((row.status.as_str(), row.fetched_at), (want, 1_000));
        assert!(row.last_good.is_some() && row.backoff_until > 1_500);
        fs::write(r.d.base.join("accounts/usage.json"), "{}").unwrap();
        r.engine(1_000).fetch_now(&r.a.id).await.unwrap();
    }
    assert!(r.used().is_empty());
}

#[tokio::test]
async fn a_dead_login_stops_until_it_changes() {
    let r = rig();
    r.expire(&r.b, "bob");
    let dead = Err(Sentinel::ReloginRequired.into());
    r.fake.renewals.lock().unwrap().push_back(dead);
    let stop = CancellationToken::new();
    r.engine(1_000).tick(&stop).await;
    let eng = r.engine(50_000);
    eng.load().unwrap();
    assert_eq!(eng.rows()[&r.b.id].status, STATUS_RELOGIN_REQUIRED);
    eng.tick(&stop).await;
    assert_eq!(r.used().len(), 1);
    r.put(&r.b, "bob", &access("back", 90_000), "r-back");
    eng.tick(&stop).await;
    assert_eq!(eng.rows()[&r.b.id].status, STATUS_OK);
}

#[tokio::test]
async fn a_login_of_someone_else_is_not_used() {
    let r = rig();
    r.put(&r.b, "carol", &access("x", 10), "r-carol");
    let eng = r.engine(1_000);
    eng.fetch_now(&r.b.id).await.unwrap();
    assert_eq!(eng.rows()[&r.b.id].status, STATUS_NO_CREDENTIALS);
    assert!(r.fake.asked.lock().unwrap().is_empty());
    assert!(r.refresh(&r.b, true).await.is_err());
    assert!(r.used().is_empty());
}

#[test]
fn a_missing_login_shows_only_on_the_accounts_that_lost_it() {
    let row = |status: &str| Row {
        status: status.to_owned(),
        ..Row::default()
    };
    let mut rows = BTreeMap::from([
        ("back".to_owned(), row(STATUS_NO_CREDENTIALS)),
        ("lost".to_owned(), row(STATUS_NO_CREDENTIALS)),
        ("fine".to_owned(), row(STATUS_OK)),
    ]);
    mark_lost(&mut rows, vec!["lost".to_owned(), "new".to_owned()]);
    let seen: Vec<_> = rows
        .iter()
        .map(|(k, r)| (k.as_str(), r.status.as_str()))
        .collect();
    assert_eq!(
        seen,
        [
            ("back", ""),
            ("fine", STATUS_OK),
            ("lost", STATUS_RELOGIN_REQUIRED),
            ("new", STATUS_RELOGIN_REQUIRED),
        ]
    );
}

#[tokio::test]
async fn the_roomiest_account_is_picked_and_written_down() {
    let r = rig();
    r.fake.limits.lock().unwrap().push_back(Ok(five(80)));
    let eng = r.engine(1_000);
    let req = SwitchRequest {
        strategy: STRATEGY_BEST.to_owned(),
        by: BY_OTTERCTL.to_owned(),
        ..SwitchRequest::default()
    };
    let got = eng.switch(&req).await.unwrap();
    assert_eq!((&got.from, &got.to), (&r.a.id, &r.b.id));
    assert_eq!(r.logins.state().unwrap().active_id, r.b.id);
    let past = read_history(&r.d.base.join("accounts"), 9).unwrap();
    assert_eq!(past.len(), 1);
    assert_eq!(
        (past[0].headroom_from, past[0].headroom_to),
        (Some(20.0), Some(90.0))
    );
}

#[tokio::test]
async fn automatic_switching_is_off_until_it_is_turned_on() {
    let r = rig();
    r.runs(&r.b, 41);
    let told = Arc::new(Mutex::new(Vec::new()));
    let eng = Arc::new(r.engine(1_000));
    let mut auto = Auto::new(eng.clone(), eng.now.clone());
    auto.agent = "codex".to_owned();
    let log = told.clone();
    auto.notify = Some(Arc::new(move |a| log.lock().unwrap().push(a.clone())));
    let stop = CancellationToken::new();
    r.fake.limits.lock().unwrap().push_back(Ok(five(100)));
    eng.tick(&stop).await;
    auto.tick(&stop).await;
    assert_eq!(auto.view().state.status, AUTO_OFF);
    assert_eq!(r.logins.state().unwrap().active_id, r.a.id);
    told.lock().unwrap().clear();
    auto.put(br#"{"enabled":true}"#).unwrap();
    auto.tick(&stop).await;
    assert_eq!(r.logins.state().unwrap().active_id, r.b.id);
    let past = read_history(&r.d.base.join("accounts"), 9).unwrap();
    assert_eq!(past[0].by, BY_AUTO);
    let told = told.lock().unwrap();
    assert_eq!(told[0].agent, "codex");
    assert_eq!(
        told[0].text(),
        "codex 계정 자동 전환: an***@ → bo***@ (at-limit)"
    );
    assert!(told[0].text_en().starts_with("codex account switched"));
    assert!(r.used().is_empty());
}
