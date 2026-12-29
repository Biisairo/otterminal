use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use otter_webserver_domain_claudeacct::{SOURCE_NONE, SOURCE_TAB, Sentinel};
use serde_json::{Value, json};
use time::OffsetDateTime;

use crate::{LoginKind, LoginShape, Logins, OwnedShape, SOURCE_ACTIVE};

pub(super) struct Desk {
    _root: tempfile::TempDir,
    pub(super) base: PathBuf,
    pub(super) alive: Arc<Mutex<HashSet<i32>>>,
    pub(super) logins: Logins,
}

pub(super) fn open(base: &Path, alive: &Arc<Mutex<HashSet<i32>>>) -> Logins {
    let next = AtomicU64::new(1);
    let alive = alive.clone();
    Logins::open(
        &base.join("accounts"),
        LoginShape {
            file: "auth.json",
            kind: LoginKind::Owned(OwnedShape {
                origin: base.join("home"),
                outside_file: |origin| origin.join("keychain").exists(),
                alive: Arc::new(move |pid| alive.lock().unwrap().contains(&pid)),
            }),
        },
        Arc::new(|| OffsetDateTime::UNIX_EPOCH),
        Arc::new(move || format!("id-{}", next.fetch_add(1, Ordering::Relaxed))),
    )
}

pub(super) fn desk() -> Desk {
    let root = tempfile::tempdir().unwrap();
    let base = otter_shared_testpath::real(root.path()).unwrap();
    fs::create_dir(base.join("home")).unwrap();
    let alive = Arc::default();
    let logins = open(&base, &alive);
    Desk {
        _root: root,
        base,
        alive,
        logins,
    }
}

pub(super) fn token(claims: &Value) -> String {
    let part = |v: &Value| BASE64_URL_SAFE_NO_PAD.encode(v.to_string());
    format!("{}.{}.sig", part(&json!({"alg": "none"})), part(claims))
}

pub(super) fn login(user: &str, space: &str, refresh: &str) -> Value {
    let id = token(&json!({
        "email": format!("{user}@example.com"),
        "https://api.openai.com/auth": {
            "chatgpt_user_id": user,
            "chatgpt_account_id": space,
            "chatgpt_plan_type": "plus",
        },
    }));
    json!({
        "auth_mode": "chatgpt",
        "OPENAI_API_KEY": null,
        "tokens": {
            "id_token": id,
            "access_token": "at",
            "refresh_token": refresh,
            "account_id": space,
        },
        "kept": {"by": "newer versions"},
    })
}

pub(super) fn refresh_of(path: &Path) -> String {
    let v: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    v["tokens"]["refresh_token"].as_str().unwrap().to_owned()
}

impl Desk {
    pub(super) fn default_login(&self) -> PathBuf {
        self.base.join("home").join("auth.json")
    }

    pub(super) fn sign_in(&self, v: &Value) {
        fs::write(self.default_login(), v.to_string()).unwrap();
    }

    fn fresh(&self, name: &str, v: &Value) -> String {
        let dir = self.base.join("accounts").join(name);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("auth.json"), v.to_string()).unwrap();
        name.to_owned()
    }

    pub(super) fn cwd(&self) -> String {
        self.base.to_string_lossy().into_owned()
    }

    pub(super) fn is_link(&self, id: &str) -> bool {
        fs::read_link(self.logins.login_path(id)).is_ok_and(|to| to == self.default_login())
    }

    pub(super) fn is_file(&self, id: &str) -> bool {
        fs::symlink_metadata(self.logins.login_path(id)).is_ok_and(|m| m.is_file())
    }

    pub(super) fn two(&self) -> (String, String) {
        self.sign_in(&login("ann", "s1", "r-ann"));
        let (a, _) = self.logins.add_current().unwrap();
        let name = self.fresh(".login-1", &login("bob", "s1", "r-bob"));
        let (b, created) = self.logins.add_login(&name, None).unwrap();
        assert!(created);
        (a.id, b.id)
    }
}

#[test]
fn the_current_login_is_registered_in_place() {
    let d = desk();
    let v = login("ann", "s1", "r1");
    d.sign_in(&v);
    let (a, created) = d.logins.add_current().unwrap();
    assert!(created);
    assert_eq!(a.email, "ann@example.com");
    assert_eq!(
        (a.account_uuid.as_str(), a.org_uuid.as_str()),
        ("ann", "s1")
    );
    assert_eq!(a.org_name, "plus");
    assert_eq!(d.logins.state().unwrap().active_id, a.id);
    assert!(d.is_link(&a.id));
    assert_eq!(
        fs::read_to_string(d.default_login()).unwrap(),
        v.to_string()
    );
}

#[test]
fn the_same_login_is_not_registered_twice() {
    let d = desk();
    d.sign_in(&login("ann", "s1", "r1"));
    let (a, _) = d.logins.add_current().unwrap();
    d.sign_in(&login("ann", "s1", "r2"));
    let (again, created) = d.logins.add_current().unwrap();
    assert_eq!((again.id, created), (a.id.clone(), false));
    d.sign_in(&login("ann", "s2", "r3"));
    let (other, created) = d.logins.add_current().unwrap();
    assert!(created && other.id != a.id);
    assert_eq!(d.logins.state().unwrap().accounts.len(), 2);
}

#[test]
fn ids_come_from_the_older_claim_and_the_token_too() {
    let d = desk();
    let mut v = login("ann", "s1", "r1");
    v["tokens"]["id_token"] = json!(token(&json!({
        "https://api.openai.com/profile": {"email": "p@example.com"},
        "https://api.openai.com/auth": {"user_id": "old", "chatgpt_account_id": "s9"},
    })));
    v["tokens"]["account_id"] = Value::Null;
    v["auth_mode"] = Value::Null;
    d.sign_in(&v);
    let (a, _) = d.logins.add_current().unwrap();
    assert_eq!(
        (a.account_uuid.as_str(), a.org_uuid.as_str()),
        ("old", "s9")
    );
    assert_eq!(a.email, "p@example.com");
}

#[test]
fn logins_that_cannot_be_kept_are_refused() {
    let d = desk();
    let refused = |want: Sentinel, why: &str| {
        let e = d.logins.add_current().unwrap_err();
        assert!(e.is(want), "{e}");
        assert!(e.to_string().contains(why), "{e}");
        assert!(d.logins.state().unwrap().accounts.is_empty());
    };
    refused(Sentinel::NotLoggedIn, "로그인한 계정이 없습니다");
    d.sign_in(&json!({"OPENAI_API_KEY": "sk-secret"}));
    refused(Sentinel::LoginUnsupported, "API 키");
    let mut v = login("ann", "s1", "r1");
    v["auth_mode"] = json!("personalAccessToken");
    d.sign_in(&v);
    refused(Sentinel::LoginUnsupported, "API 키");
    let mut v = login("ann", "s1", "r1");
    v["other_sessions"] = json!([{}]);
    d.sign_in(&v);
    refused(Sentinel::LoginUnsupported, "둘 이상");
    for (part, value) in [
        ("id_token", json!("not.a.token")),
        ("id_token", json!(token(&json!({})))),
        ("refresh_token", json!("")),
    ] {
        let mut v = login("ann", "s1", "r1");
        v["tokens"][part] = value;
        d.sign_in(&v);
        refused(Sentinel::LoginUnsupported, "읽을 수 없어");
    }
    fs::write(d.default_login(), "{").unwrap();
    refused(Sentinel::LoginUnsupported, "읽을 수 없어");
    d.sign_in(&login("ann", "s1", "r1"));
    fs::write(d.base.join("home/keychain"), "").unwrap();
    refused(Sentinel::LoginUnsupported, "키체인");
}

#[test]
fn errors_do_not_carry_the_login() {
    let d = desk();
    d.sign_in(&json!({"OPENAI_API_KEY": "sk-secret"}));
    let e = d.logins.add_current().unwrap_err();
    assert!(!format!("{e} {e:?}").contains("secret"));
}

#[test]
fn a_login_made_in_an_empty_folder_becomes_an_account() {
    let d = desk();
    let (a, b) = d.two();
    assert_eq!(d.logins.state().unwrap().active_id, a);
    assert!(d.is_link(&a) && d.is_file(&b));
    assert_eq!(refresh_of(&d.logins.login_path(&b)), "r-bob");
    assert_eq!(refresh_of(&d.default_login()), "r-ann");
    assert!(!d.base.join("accounts/.login-1").exists());
}

#[test]
fn a_login_folder_that_is_not_ours_is_refused() {
    let d = desk();
    d.fresh("id-9", &login("bob", "s1", "r"));
    for name in ["", "id-9", "../home", ".login-/../../home", ".login-"] {
        let e = d.logins.add_login(name, None).unwrap_err();
        assert!(e.is(Sentinel::Invalid), "{name}: {e}");
    }
    let e = d.logins.add_login(".login-7", None).unwrap_err();
    assert!(e.is(Sentinel::NotLoggedIn), "{e}");
}

#[test]
fn signing_in_again_must_be_the_same_person() {
    let d = desk();
    let (a, b) = d.two();
    let name = d.fresh(".login-2", &login("eve", "s1", "r-eve"));
    let e = d.logins.add_login(&name, Some(&b)).unwrap_err();
    assert!(e.is(Sentinel::AccountMismatch), "{e}");
    let name = d.fresh(".login-3", &login("bob", "s2", "r-other"));
    let e = d.logins.add_login(&name, Some(&b)).unwrap_err();
    assert!(e.is(Sentinel::AccountMismatch), "{e}");
    assert_eq!(refresh_of(&d.logins.login_path(&b)), "r-bob");
    assert_eq!(d.logins.state().unwrap().accounts.len(), 2);

    let name = d.fresh(".login-4", &login("bob", "s1", "r-bob-2"));
    let (again, created) = d.logins.add_login(&name, Some(&b)).unwrap();
    assert_eq!((again.id.as_str(), created), (b.as_str(), false));
    assert_eq!(refresh_of(&d.logins.login_path(&b)), "r-bob-2");

    let name = d.fresh(".login-5", &login("ann", "s1", "r-ann-2"));
    d.logins.add_login(&name, Some(&a)).unwrap();
    assert!(d.is_link(&a));
    assert_eq!(refresh_of(&d.default_login()), "r-ann-2");
    assert_eq!(d.logins.state().unwrap().active_id, a);

    let name = d.fresh(".login-6", &login("bob", "s1", "r"));
    let e = d.logins.add_login(&name, Some("nope")).unwrap_err();
    assert!(e.is(Sentinel::NotFound), "{e}");
}

#[test]
fn an_active_login_replaced_outside_is_noticed() {
    let d = desk();
    let (a, b) = d.two();
    d.sign_in(&login("eve", "s1", "r-eve"));
    assert_eq!(d.logins.state().unwrap().active_id, "");
    assert!(fs::symlink_metadata(d.logins.login_path(&a)).is_err());
    assert_eq!(d.logins.needing_login().unwrap(), std::slice::from_ref(&a));
    assert_eq!(refresh_of(&d.default_login()), "r-eve");

    d.sign_in(&login("bob", "s1", "r-bob-new"));
    assert_eq!(d.logins.state().unwrap().active_id, b);
    assert!(d.is_link(&b));
    assert_eq!(refresh_of(&d.logins.login_path(&b)), "r-bob-new");

    d.sign_in(&login("ann", "s1", "r-ann-new"));
    let st = d.logins.state().unwrap();
    assert_eq!(st.active_id, a);
    assert_eq!(d.logins.needing_login().unwrap(), [b]);
}

#[test]
fn a_logout_outside_is_noticed_and_an_unreadable_file_is_not_judged() {
    let d = desk();
    let (a, _) = d.two();
    fs::write(d.default_login(), "{").unwrap();
    assert_eq!(d.logins.state().unwrap().active_id, a);
    assert!(d.is_link(&a));
    fs::remove_file(d.default_login()).unwrap();
    assert_eq!(d.logins.state().unwrap().active_id, "");
    assert_eq!(d.logins.needing_login().unwrap(), [a]);
}

#[test]
fn launch_uses_the_assigned_account_or_the_active_one() {
    let d = desk();
    let (a, b) = d.two();
    let got = d.logins.launch("t1", &d.cwd(), None).unwrap();
    assert_eq!(got.resolution.source, SOURCE_ACTIVE);
    assert_eq!(got.resolution.account_id, a);
    assert_eq!(got.login, Some(d.logins.login_path(&a)));
    d.logins.mappings().set_tab("t1", &b).unwrap();
    let got = d.logins.launch("t1", &d.cwd(), None).unwrap();
    assert_eq!(got.resolution.source, SOURCE_TAB);
    assert_eq!(got.login, Some(d.logins.login_path(&b)));
}

#[test]
fn launch_without_accounts_leaves_the_default_login() {
    let d = desk();
    d.sign_in(&login("ann", "s1", "r"));
    let got = d.logins.launch("t1", &d.cwd(), None).unwrap();
    assert_eq!(got.resolution.source, SOURCE_NONE);
    assert_eq!(got.login, None);
    assert!(!d.base.join("accounts").exists());
}

#[test]
fn launch_refuses_an_assigned_account_that_lost_its_login() {
    let d = desk();
    let (_, b) = d.two();
    d.logins.mappings().set_tab("t1", &b).unwrap();
    for text in [
        login("eve", "s1", "r").to_string(),
        "{".to_owned(),
        json!({"OPENAI_API_KEY": "k"}).to_string(),
    ] {
        fs::write(d.logins.login_path(&b), text).unwrap();
        let e = d.logins.launch("t1", &d.cwd(), None).unwrap_err();
        assert!(e.is(Sentinel::ReloginRequired), "{e}");
    }
    fs::remove_file(d.logins.login_path(&b)).unwrap();
    let e = d.logins.launch("t1", &d.cwd(), None).unwrap_err();
    assert!(e.is(Sentinel::ReloginRequired), "{e}");
    assert!(!d.logins.login_path(&b).exists());
}

#[test]
fn a_running_account_is_remembered_while_its_process_lives() {
    let d = desk();
    let (a, b) = d.two();
    d.logins.mappings().set_tab("t1", &b).unwrap();
    d.alive.lock().unwrap().extend([41, 42]);
    d.logins.launch("t1", &d.cwd(), Some(41)).unwrap();
    assert!(d.logins.is_running(&b) && !d.logins.is_running(&a));
    let again = open(&d.base, &d.alive);
    assert!(again.is_running(&b));
    again.launch("t2", &d.cwd(), Some(42)).unwrap();
    assert!(again.is_running(&a) && again.is_running(&b));
    d.alive.lock().unwrap().remove(&41);
    assert!(again.is_running(&a) && !again.is_running(&b));
}

#[test]
fn a_process_that_starts_again_belongs_to_its_last_account() {
    let d = desk();
    let (a, b) = d.two();
    d.alive.lock().unwrap().insert(41);
    d.logins.launch("t1", &d.cwd(), Some(41)).unwrap();
    d.logins.mappings().set_tab("t1", &b).unwrap();
    d.logins.launch("t1", &d.cwd(), Some(41)).unwrap();
    assert!(!d.logins.is_running(&a) && d.logins.is_running(&b));
}

#[test]
fn removing_the_active_account_keeps_the_default_login() {
    let d = desk();
    let (a, b) = d.two();
    d.logins.remove(&a).unwrap();
    assert_eq!(refresh_of(&d.default_login()), "r-ann");
    let st = d.logins.state().unwrap();
    assert_eq!((st.active_id.as_str(), st.accounts.len()), ("", 1));
    d.logins.remove(&b).unwrap();
    assert!(!d.logins.login_path(&b).exists());
}

#[test]
fn left_over_login_folders_are_swept() {
    let d = desk();
    let (_, b) = d.two();
    d.fresh(".login-9", &login("eve", "s1", "r"));
    d.logins.sweep().unwrap();
    assert!(!d.base.join("accounts/.login-9").exists());
    assert!(d.is_file(&b));
}

#[cfg(unix)]
#[test]
fn a_moved_login_is_private() {
    use std::os::unix::fs::PermissionsExt;
    let d = desk();
    let name = d.fresh(".login-1", &login("bob", "s1", "r"));
    let file = d.base.join("accounts/.login-1/auth.json");
    fs::set_permissions(&file, fs::Permissions::from_mode(0o644)).unwrap();
    let (b, _) = d.logins.add_login(&name, None).unwrap();
    let mode = fs::metadata(d.logins.login_path(&b.id))
        .unwrap()
        .permissions();
    assert_eq!(mode.mode() & 0o777, 0o600);
}

#[test]
fn a_busy_default_login_is_not_overwritten() {
    let d = desk();
    let (a, _) = d.two();
    let lock = fs::File::create(d.base.join("home/auth.json.lock")).unwrap();
    lock.lock().unwrap();
    let logins = open(&d.base, &d.alive).with_lock_wait(std::time::Duration::from_millis(50));
    let name = d.fresh(".login-2", &login("ann", "s1", "r-new"));
    assert!(logins.add_login(&name, Some(&a)).is_err());
    assert_eq!(refresh_of(&d.default_login()), "r-ann");
    drop(lock);
    logins.add_login(&name, Some(&a)).unwrap();
    assert_eq!(refresh_of(&d.default_login()), "r-new");
}

#[test]
fn bundles_and_logins_do_not_mix() {
    let d = desk();
    assert!(d.logins.add("name").unwrap_err().is(Sentinel::Invalid));
}
