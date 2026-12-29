#![cfg(unix)]

use std::fs;
use std::io;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use otter_shared_agentadapter::{
    LaunchAccount, LaunchCtx, LaunchPlan, LoginSource, OwnLogin, Version, get,
};
use tempfile::TempDir;

const DIR_ENV: &str = "CODEX_HOME";
const LATEST: Option<Version> = Some((0, 180, 0));

struct Desk {
    _root: TempDir,
    home: PathBuf,
    user: PathBuf,
    login: PathBuf,
    set: String,
}

fn desk() -> Desk {
    let root = tempfile::tempdir().unwrap();
    let base = root.path().canonicalize().unwrap();
    let home = base.join("otter");
    let user = base.join("user");
    let login = home.join("agent-accounts/codex/a1/auth.json");
    for dir in [
        login.parent().unwrap(),
        &home.join("bin"),
        &user.join(".codex"),
    ] {
        fs::create_dir_all(dir).unwrap();
    }
    fs::write(&login, "{}").unwrap();
    fs::write(home.join("bin/otterctl"), "x").unwrap();
    Desk {
        _root: root,
        home,
        user,
        login,
        set: String::new(),
    }
}

#[derive(Clone, Copy)]
struct Who<'a> {
    id: &'a str,
    pinned: bool,
}

const PINNED: Option<Who<'_>> = Some(Who {
    id: "a1",
    pinned: true,
});
const ACTIVE: Option<Who<'_>> = Some(Who {
    id: "a1",
    pinned: false,
});

impl Desk {
    fn with<T>(
        &self,
        who: Option<Who<'_>>,
        version: Option<Version>,
        args: &[&str],
        f: impl FnOnce(&LaunchCtx<'_>) -> T,
    ) -> T {
        let args: Vec<String> = args.iter().map(|a| (*a).to_owned()).collect();
        let env = |k: &str| {
            if k == DIR_ENV {
                self.set.clone()
            } else {
                String::new()
            }
        };
        f(&LaunchCtx {
            home: &self.home,
            real: Path::new("/x/codex"),
            user_home: &self.user,
            args: &args,
            env: &env,
            version: &|| version,
            account: who.map(|w| LaunchAccount {
                id: w.id,
                login: &self.login,
                pinned: w.pinned,
            }),
        })
    }

    fn try_plan(
        &self,
        who: Option<Who<'_>>,
        version: Option<Version>,
        args: &[&str],
    ) -> io::Result<LaunchPlan> {
        self.with(
            who,
            version,
            args,
            get("codex").unwrap().launch_plan.unwrap(),
        )
    }

    fn dir(&self, who: Option<Who<'_>>, args: &[&str]) -> Option<PathBuf> {
        dir_of(&self.try_plan(who, LATEST, args).unwrap())
    }

    fn asks(&self, args: &[&str]) -> bool {
        let asks = get("codex").unwrap().accounts.unwrap().asks;
        self.with(None, LATEST, args, asks)
    }

    fn origin(&self) -> PathBuf {
        self.user.join(".codex")
    }
}

fn dir_of(plan: &LaunchPlan) -> Option<PathBuf> {
    let dir = plan.env.iter().find(|(k, _)| k == DIR_ENV)?;
    Some(PathBuf::from(&dir.1))
}

fn own() -> OwnLogin {
    match get("codex").unwrap().accounts.unwrap().source {
        LoginSource::Own(own) => own,
        LoginSource::Named { .. } => panic!("codex 는 로그인의 주인을 안다"),
    }
}

#[test]
fn only_the_login_is_of_the_account() {
    let d = desk();
    let dir = d.dir(PINNED, &["hi"]).unwrap();
    assert_eq!(fs::read_link(dir.join("auth.json")).unwrap(), d.login);
    for name in ["auth.lock", "config.toml", "history.jsonl", "sessions"] {
        assert_eq!(
            fs::read_link(dir.join(name)).unwrap(),
            d.origin().join(name),
            "{name}"
        );
    }
    assert!(!d.origin().join("auth.json").exists());
    assert_eq!(d.dir(ACTIVE, &["hi"]).unwrap(), dir);
}

#[test]
fn each_account_has_its_own_folder_with_a_short_name() {
    let d = desk();
    let plain = d.dir(None, &[]).unwrap();
    let a = d.dir(PINNED, &[]).unwrap();
    let b = Who {
        id: "b2",
        pinned: true,
    };
    let b = d.dir(Some(b), &[]).unwrap();
    assert!(plain != a && a != b && plain != b);
    for dir in [&a, &b] {
        assert_eq!(dir.as_os_str().len(), plain.as_os_str().len());
    }
    assert_eq!(
        fs::read_link(plain.join("auth.json")).unwrap(),
        d.origin().join("auth.json")
    );
}

#[test]
fn every_way_to_run_it_uses_the_account() {
    let d = desk();
    let want = d.dir(PINNED, &[]);
    for args in [&["exec", "hi"][..], &["mcp", "list"], &["resume", "x"]] {
        assert_eq!(d.dir(PINNED, args), want, "{args:?}");
    }
    assert!(
        d.try_plan(PINNED, LATEST, &["exec", "hi"])
            .unwrap()
            .args
            .is_empty()
    );
    for version in [None, Some((0, 100, 0))] {
        let plan = d.try_plan(PINNED, version, &[]).unwrap();
        assert_eq!(dir_of(&plan), want);
        assert!(plan.args[1].starts_with("notify="));
    }
    fs::remove_file(d.home.join("bin/otterctl")).unwrap();
    assert_eq!(d.dir(PINNED, &[]), want);
}

#[test]
fn login_and_logout_are_not_asked_about() {
    let mut d = desk();
    for args in [
        &[][..],
        &["hi"],
        &["exec", "login"],
        &["-m", "login"],
        &["--", "login"],
        &["resume"],
    ] {
        assert!(d.asks(args), "{args:?}");
    }
    for args in [
        &["login"][..],
        &["login", "status"],
        &["logout"],
        &["-c", "x=1", "login"],
        &["--version"],
        &["exec", "--help"],
    ] {
        assert!(!d.asks(args), "{args:?}");
    }
    d.set = "/mine".to_owned();
    assert!(!d.asks(&[]));
    d.set = d
        .home
        .join("agent-homes/codex-000000000000")
        .to_string_lossy()
        .into_owned();
    assert!(d.asks(&[]));
}

#[test]
fn login_inside_an_agent_goes_back_to_the_default_place() {
    let mut d = desk();
    assert_eq!(d.dir(None, &["login"]), None);
    for who in [None, PINNED] {
        d.set = String::new();
        d.set = d.dir(who, &[]).unwrap().to_string_lossy().into_owned();
        for args in [&["login"][..], &["logout"]] {
            assert_eq!(d.dir(None, args), Some(d.origin()), "{args:?}");
        }
    }
    d.set = "/mine".to_owned();
    assert_eq!(d.dir(None, &["login"]), None);
}

#[test]
fn a_run_without_an_account_leaves_the_folder_of_another_account() {
    let mut d = desk();
    let plain = d.dir(None, &[]).unwrap();
    let account = d.dir(PINNED, &[]).unwrap();
    d.set = account.to_string_lossy().into_owned();
    assert_eq!(d.dir(None, &["exec", "hi"]), Some(d.origin()));
    assert_eq!(d.dir(None, &[]), Some(plain.clone()));
    d.set = plain.to_string_lossy().into_owned();
    assert_eq!(d.dir(None, &["exec", "hi"]), None);
}

#[test]
fn a_keychain_login_stops_only_a_pinned_account() {
    let d = desk();
    let text = "cli_auth_credentials_store = \"keyring\"\n";
    let arg = "cli_auth_credentials_store=\"keyring\"";
    let refused = |args: &[&str]| {
        let e = d.try_plan(PINNED, LATEST, args).unwrap_err();
        assert_eq!(e.kind(), io::ErrorKind::Unsupported);
        assert!(e.to_string().contains("키체인"), "{e}");
        assert_eq!(d.dir(ACTIVE, args), None);
    };
    refused(&["-c", arg]);
    fs::write(d.origin().join("config.toml"), text).unwrap();
    refused(&[]);
    refused(&["exec", "hi"]);
}

#[test]
fn a_folder_that_cannot_be_made_is_an_error_only_with_an_account() {
    let d = desk();
    fs::write(d.home.join("agent-homes"), "").unwrap();
    for who in [PINNED, ACTIVE] {
        assert!(d.try_plan(who, LATEST, &[]).is_err());
    }
    assert_eq!(d.dir(None, &[]), None);
}

#[test]
fn the_default_place_is_found_from_the_environment() {
    let d = desk();
    let own = own();
    let at = |set: &str| own.origin(set, &d.home, &d.user);
    assert_eq!(at(""), d.origin());
    assert_eq!(at("/mine"), Path::new("/mine"));
    let nested = d.dir(PINNED, &[]).unwrap();
    assert_eq!(at(&nested.to_string_lossy()), d.origin());
}

#[test]
fn a_new_login_is_kept_in_a_file() {
    let d = desk();
    let own = own();
    assert_eq!((own.dir_env, own.args), (DIR_ENV, &["login"][..]));
    let made = d.user.join("fresh");
    fs::create_dir(&made).unwrap();
    assert!(!(own.outside_file)(&made));
    fs::write(made.join(own.config.0), own.config.1).unwrap();
    assert!(!(own.outside_file)(&made));
    fs::write(
        made.join(own.config.0),
        "cli_auth_credentials_store = \"auto\"",
    )
    .unwrap();
    assert!((own.outside_file)(&made));
    symlink("/nowhere", d.user.join("gone")).unwrap();
    assert!(!(own.outside_file)(&d.user.join("gone")));
}
