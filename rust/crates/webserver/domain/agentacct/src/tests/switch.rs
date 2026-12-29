use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use otter_webserver_domain_claudeacct::{OUTGOING_EMPTY, OUTGOING_KNOWN, Sentinel};
use serde_json::json;

use super::owned::{Desk, desk, login, open, refresh_of};
use crate::files::{resolved, staged};
use crate::switch::Swap;
use crate::{Logins, OUTGOING_ADDED};

type LinkFile = fn(&Path, &Path) -> io::Result<()>;

const HARD: LinkFile = |from, to| fs::hard_link(from, to);
const NONE: LinkFile = |_, _| Err(io::ErrorKind::CrossesDevices.into());

impl Desk {
    fn again(&self, link_file: LinkFile) -> Logins {
        open(&self.base, &self.alive).with_link_file(link_file)
    }

    fn holds(&self, a: &str, b: &str, active: &str) {
        let st = self.logins.state().unwrap();
        assert_eq!(st.active_id, active);
        let tokens = [(a, "r-ann"), (b, "r-bob")];
        for (id, token) in tokens {
            assert_eq!(refresh_of(&self.logins.login_path(id)), token);
            assert_eq!(self.is_link(id), id == active);
            if id == active {
                assert_eq!(refresh_of(&self.default_login()), token);
            } else {
                assert!(self.is_file(id));
            }
        }
        assert!(self.logins.needing_login().unwrap().is_empty());
        for path in self.files(a, b) {
            assert_eq!(names(&path), 1, "{}", path.display());
            assert!(fs::symlink_metadata(staged(&path)).is_err());
        }
    }

    fn files(&self, a: &str, b: &str) -> [PathBuf; 3] {
        [
            self.default_login(),
            self.logins.login_path(a),
            self.logins.login_path(b),
        ]
    }

    fn swap(&self, a: &str, b: &str, link_file: LinkFile) -> Swap {
        Swap {
            shown: self.default_login(),
            current: resolved(&self.default_login()),
            old: Some(self.logins.login_path(a)),
            new: self.logins.login_path(b),
            link_file,
        }
    }
}

#[cfg(unix)]
fn names(path: &Path) -> u64 {
    use std::os::unix::fs::MetadataExt;
    fs::metadata(path).unwrap().nlink()
}

#[cfg(not(unix))]
fn names(_path: &Path) -> u64 {
    1
}

const STEPS: [fn(&Swap) -> io::Result<()>; 4] = [
    Swap::prepare,
    Swap::keep_old,
    Swap::take_new,
    Swap::link_new,
];

#[test]
fn switching_moves_the_login_and_back() {
    for link_file in [HARD, NONE] {
        let mut d = desk();
        let (a, b) = d.two();
        d.logins = d.again(link_file);
        let got = d.logins.switch(&b).unwrap();
        assert_eq!((got.from.as_str(), got.to.as_str()), (&*a, &*b));
        assert_eq!((got.outgoing.as_str(), got.no_op), (OUTGOING_KNOWN, false));
        d.holds(&a, &b, &b);
        d.logins.switch(&a).unwrap();
        d.holds(&a, &b, &a);
    }
}

#[test]
fn no_login_is_missing_or_doubled_at_any_step() {
    let d = desk();
    let (a, b) = d.two();
    let swap = d.swap(&a, &b, HARD);
    for step in STEPS {
        step(&swap).unwrap();
        let tokens: Vec<_> = d.files(&a, &b).iter().map(|p| refresh_of(p)).collect();
        assert_eq!(tokens[1..], ["r-ann", "r-bob"]);
        assert!(tokens[0] == "r-ann" || tokens[0] == "r-bob");
        #[cfg(unix)]
        for token in ["r-ann", "r-bob"] {
            use std::os::unix::fs::MetadataExt;
            let mut inodes: Vec<_> = d
                .files(&a, &b)
                .iter()
                .filter(|p| refresh_of(p) == token)
                .map(|p| fs::metadata(p).unwrap().ino())
                .collect();
            inodes.dedup();
            assert_eq!(inodes.len(), 1, "{token}");
        }
    }
}

#[test]
fn a_switch_that_was_cut_is_settled_at_the_next_start() {
    for link_file in [HARD, NONE] {
        for done in 0..=STEPS.len() {
            let mut d = desk();
            let (a, b) = d.two();
            let swap = d.swap(&a, &b, link_file);
            for step in &STEPS[..done] {
                step(&swap).unwrap();
            }
            d.logins = d.again(link_file);
            d.logins.sweep().unwrap();
            let active = if done < 3 { &a } else { &b };
            d.holds(&a, &b, active);
            let other = if done < 3 { &b } else { &a };
            d.logins.switch(other).unwrap();
            d.holds(&a, &b, other);
        }
    }
}

#[test]
fn a_switch_cut_between_a_new_name_and_its_place_is_settled() {
    let mut d = desk();
    let (a, b) = d.two();
    fs::hard_link(d.default_login(), staged(&d.logins.login_path(&a))).unwrap();
    d.logins = d.again(HARD);
    d.logins.sweep().unwrap();
    d.holds(&a, &b, &a);
    fs::hard_link(d.logins.login_path(&b), staged(&d.default_login())).unwrap();
    d.logins = d.again(HARD);
    d.logins.sweep().unwrap();
    d.holds(&a, &b, &a);
}

#[test]
fn an_unregistered_login_is_added_before_it_leaves() {
    let d = desk();
    let (a, b) = d.two();
    d.sign_in(&login("eve", "s1", "r-eve"));
    let got = d.logins.switch(&b).unwrap();
    assert_eq!(got.outgoing, OUTGOING_ADDED);
    let st = d.logins.state().unwrap();
    assert_eq!((st.active_id.as_str(), st.accounts.len()), (&*b, 3));
    let eve = st.accounts.iter().find(|x| x.id == got.from).unwrap();
    assert_eq!(eve.email, "eve@example.com");
    assert_eq!(refresh_of(&d.logins.login_path(&eve.id)), "r-eve");
    assert!(d.is_file(&eve.id) && d.is_link(&b));
    assert_eq!(d.logins.needing_login().unwrap(), [a]);
}

#[test]
fn a_login_that_cannot_be_kept_stops_the_switch() {
    let d = desk();
    let (_, b) = d.two();
    let mut several = login("eve", "s1", "r");
    several["other_sessions"] = json!([{}]);
    let texts = [
        json!({"OPENAI_API_KEY": "k"}).to_string(),
        several.to_string(),
        "{".to_owned(),
    ];
    for text in texts {
        fs::write(d.default_login(), &text).unwrap();
        let e = d.logins.switch(&b).unwrap_err();
        assert!(e.is(Sentinel::LoginUnsupported), "{e}");
        assert_eq!(fs::read_to_string(d.default_login()).unwrap(), text);
        assert_eq!(refresh_of(&d.logins.login_path(&b)), "r-bob");
    }
    d.sign_in(&login("ann", "s1", "r-ann"));
    fs::write(d.base.join("home/keychain"), "").unwrap();
    let e = d.logins.switch(&b).unwrap_err();
    assert!(e.is(Sentinel::LoginUnsupported), "{e}");
    assert_eq!(refresh_of(&d.default_login()), "r-ann");
}

#[test]
fn an_empty_default_place_is_filled() {
    let d = desk();
    let (a, b) = d.two();
    fs::remove_file(d.default_login()).unwrap();
    let got = d.logins.switch(&b).unwrap();
    assert_eq!(
        (got.from.as_str(), got.outgoing.as_str()),
        ("", OUTGOING_EMPTY)
    );
    assert_eq!(refresh_of(&d.default_login()), "r-bob");
    assert!(d.is_link(&b));
    assert_eq!(d.logins.needing_login().unwrap(), [a]);
    fs::remove_dir_all(d.base.join("home")).unwrap();
    let name = ".login-3";
    let dir = d.base.join("accounts").join(name);
    fs::create_dir(&dir).unwrap();
    fs::write(dir.join("auth.json"), login("bob", "s1", "r-2").to_string()).unwrap();
    d.logins.add_login(name, Some(&b)).unwrap();
    d.logins.switch(&b).unwrap();
    assert_eq!(refresh_of(&d.default_login()), "r-2");
}

#[test]
fn a_switch_that_cannot_be_done_changes_nothing() {
    let d = desk();
    let (a, b) = d.two();
    let got = d.logins.switch(&a).unwrap();
    assert!(got.no_op);
    assert!(d.logins.switch("nope").unwrap_err().is(Sentinel::NotFound));
    d.holds(&a, &b, &a);
    fs::remove_file(d.logins.login_path(&b)).unwrap();
    let e = d.logins.switch(&b).unwrap_err();
    assert!(e.is(Sentinel::ReloginRequired), "{e}");
    assert_eq!(refresh_of(&d.default_login()), "r-ann");
    assert!(d.is_link(&a));
}

#[test]
fn a_login_being_written_is_waited_for() {
    let d = desk();
    let (a, b) = d.two();
    let logins = d.again(HARD).with_lock_wait(Duration::from_millis(50));
    let held = [
        d.base.join("home/auth.lock"),
        d.base.join("home/auth.json.lock"),
        d.logins.login_path(&a).with_extension("json.lock"),
        d.logins.login_path(&b).with_extension("json.lock"),
    ];
    for path in held {
        let lock = fs::File::create(&path).unwrap();
        lock.lock().unwrap();
        let e = logins.switch(&b).unwrap_err();
        assert!(e.to_string().contains("쓰는 중"), "{e}");
        drop(lock);
        d.holds(&a, &b, &a);
    }
    logins.switch(&b).unwrap();
    d.holds(&a, &b, &b);
}

#[test]
fn the_account_left_behind_may_still_run() {
    let d = desk();
    let (a, b) = d.two();
    d.alive.lock().unwrap().insert(41);
    d.logins.launch("t1", &d.cwd(), Some(41)).unwrap();
    assert!(d.logins.switch(&b).unwrap().pinned_running);
    assert!(d.logins.is_running(&a));
    assert!(!d.logins.switch(&a).unwrap().pinned_running);
}

#[cfg(unix)]
mod on_unix {
    use std::os::unix::fs::{PermissionsExt, symlink};

    use super::*;

    #[test]
    fn a_default_login_that_is_a_link_stays_a_link() {
        let d = desk();
        let far = d.base.join("dotfiles.json");
        fs::write(&far, login("ann", "s1", "r-ann").to_string()).unwrap();
        symlink(&far, d.default_login()).unwrap();
        let (a, _) = d.logins.add_current().unwrap();
        let dir = d.base.join("accounts/.login-1");
        fs::create_dir(&dir).unwrap();
        fs::write(
            dir.join("auth.json"),
            login("bob", "s1", "r-bob").to_string(),
        )
        .unwrap();
        let (b, _) = d.logins.add_login(".login-1", None).unwrap();
        d.logins.switch(&b.id).unwrap();
        assert_eq!(fs::read_link(d.default_login()).unwrap(), far);
        assert_eq!(refresh_of(&far), "r-bob");
        d.holds(&a.id, &b.id, &b.id);
    }

    #[test]
    fn a_step_that_fails_is_taken_back() {
        let d = desk();
        let (a, b) = d.two();
        let path = d.logins.login_path(&a);
        fs::write(path.with_extension("json.lock"), "").unwrap();
        let mode = |m| fs::set_permissions(path.parent().unwrap(), fs::Permissions::from_mode(m));
        mode(0o500).unwrap();
        let failed = d.logins.switch(&b);
        mode(0o700).unwrap();
        assert!(failed.is_err());
        d.holds(&a, &b, &a);
    }

    #[test]
    fn both_files_are_private_after_a_switch() {
        let d = desk();
        let (a, b) = d.two();
        fs::set_permissions(d.default_login(), fs::Permissions::from_mode(0o644)).unwrap();
        d.logins.switch(&b).unwrap();
        for path in d.files(&a, &b) {
            let mode = fs::metadata(path).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
    }

    #[test]
    fn an_account_that_cannot_be_linked_is_not_registered() {
        let d = desk();
        d.sign_in(&login("ann", "s1", "r-ann"));
        fs::create_dir_all(d.logins.login_path("id-1").join("x")).unwrap();
        let e = d.logins.add_current().unwrap_err();
        assert!(e.to_string().contains("링크"), "{e}");
        assert!(d.logins.state().unwrap().accounts.is_empty());
    }
}
