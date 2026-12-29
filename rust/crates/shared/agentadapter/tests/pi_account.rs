#![cfg(unix)]

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};

use otter_shared_agentadapter::{LaunchAccount, LaunchCtx, LaunchPlan, account_agents, get};
use tempfile::TempDir;

const DIR_ENV: &str = "PI_CODING_AGENT_DIR";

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
    let login = home.join("agent-accounts/pi/a1/auth.json");
    let hooks = home.join("bin/agent-hooks");
    for dir in [login.parent().unwrap(), &hooks, &user] {
        fs::create_dir_all(dir).unwrap();
    }
    fs::write(&login, "{}").unwrap();
    fs::write(hooks.join("pi-ext.mjs"), "x").unwrap();
    Desk {
        _root: root,
        home,
        user,
        login,
        set: String::new(),
    }
}

impl Desk {
    fn with<T>(
        &self,
        account: Option<(&str, &Path)>,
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
            real: Path::new("/x/pi"),
            user_home: &self.user,
            args: &args,
            env: &env,
            version: &|| None,
            account: account.map(|(id, login)| LaunchAccount {
                id,
                login,
                pinned: true,
            }),
        })
    }

    fn plan(&self, account: Option<&str>, args: &[&str]) -> LaunchPlan {
        let account = account.map(|id| (id, self.login.as_path()));
        self.with(account, args, |c| {
            (get("pi").unwrap().launch_plan.unwrap())(c).unwrap()
        })
    }

    fn asks(&self, args: &[&str]) -> bool {
        self.with(None, args, |c| {
            (get("pi").unwrap().accounts.unwrap().asks)(c)
        })
    }

    fn origin(&self) -> PathBuf {
        self.user.join(".pi/agent")
    }
}

fn dir_of(plan: &LaunchPlan) -> PathBuf {
    let found: Vec<_> = plan.env.iter().filter(|(k, _)| k == DIR_ENV).collect();
    assert_eq!(found.len(), 1);
    PathBuf::from(&found[0].1)
}

#[test]
fn only_declared_agents_take_accounts() {
    let ids: Vec<_> = account_agents().iter().map(|a| a.id).collect();
    assert!(ids.contains(&"pi"));
    assert!(!ids.contains(&"claude") && !ids.contains(&"omp"));
}

#[test]
fn without_an_account_nothing_is_touched() {
    let d = desk();
    let plan = d.plan(None, &["Hi there"]);
    assert!(plan.env.is_empty());
    assert_eq!(plan.args[0], "-e");
    assert!(!d.user.join(".pi").exists());
    assert!(!d.home.join("agent-homes").exists());
}

#[test]
fn account_home_has_its_own_login_and_shares_the_rest() {
    let d = desk();
    let origin = d.origin();
    fs::create_dir_all(origin.join("prompts")).unwrap();
    fs::write(origin.join("auth.json"), "default login").unwrap();
    fs::write(origin.join("oauth.json"), "old login").unwrap();
    fs::write(origin.join("settings.json"), "{\"theme\":1}").unwrap();
    fs::write(origin.join("AGENTS.md"), "rules").unwrap();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    assert_eq!(home.parent().unwrap(), d.home.join("agent-homes"));
    let name = home.file_name().unwrap().to_str().unwrap();
    assert!(
        name.starts_with("pi-") && name.len() == "pi-".len() + 12,
        "{name}"
    );
    assert_eq!(fs::read_link(home.join("auth.json")).unwrap(), d.login);
    assert!(!home.join("oauth.json").exists());
    for name in [
        "settings.json",
        "AGENTS.md",
        "prompts",
        "sessions",
        "extensions",
        "skills",
    ] {
        assert_eq!(fs::read_link(home.join(name)).unwrap(), origin.join(name));
    }
    fs::write(home.join("auth.json"), "new login").unwrap();
    assert_eq!(fs::read_to_string(&d.login).unwrap(), "new login");
    assert_eq!(
        fs::read_to_string(origin.join("auth.json")).unwrap(),
        "default login"
    );
}

#[test]
fn files_and_folders_made_later_land_in_the_original_folder() {
    let d = desk();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    for name in [
        "settings.json",
        "trust.json",
        "models-store.json",
        "mcp-auth.json",
    ] {
        fs::write(home.join(name), name).unwrap();
        assert_eq!(fs::read_to_string(d.origin().join(name)).unwrap(), name);
    }
    fs::create_dir_all(home.join("sessions/--x--")).unwrap();
    fs::create_dir_all(home.join("npm/node_modules")).unwrap();
    assert!(d.origin().join("sessions/--x--").is_dir());
    assert!(d.origin().join("npm/node_modules").is_dir());
}

#[test]
fn accounts_have_separate_homes_that_stay_put() {
    let d = desk();
    let one = dir_of(&d.plan(Some("a1"), &[]));
    assert_eq!(dir_of(&d.plan(Some("a1"), &["again"])), one);
    assert_ne!(dir_of(&d.plan(Some("a2"), &[])), one);
}

#[test]
fn subcommands_use_the_account_without_the_extension() {
    let d = desk();
    let plan = d.plan(Some("a1"), &["auth", "login", "anthropic"]);
    assert!(plan.args.is_empty());
    assert!(dir_of(&plan).join("auth.json").is_symlink());
}

#[test]
fn a_file_someone_replaced_is_kept() {
    let d = desk();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    fs::remove_file(home.join("settings.json")).unwrap();
    fs::write(home.join("settings.json"), "mine").unwrap();
    assert_eq!(dir_of(&d.plan(Some("a1"), &[])), home);
    assert_eq!(
        fs::read_to_string(home.join("settings.json")).unwrap(),
        "mine"
    );
}

#[test]
fn a_home_that_cannot_hold_the_login_is_refused() {
    let d = desk();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    fs::remove_file(home.join("auth.json")).unwrap();
    fs::write(home.join("auth.json"), "someone else").unwrap();
    let got = d.with(Some(("a1", &d.login)), &[], |c| {
        (get("pi").unwrap().launch_plan.unwrap())(c)
    });
    assert!(got.is_err());
    assert_eq!(
        fs::read_to_string(home.join("auth.json")).unwrap(),
        "someone else"
    );
}

#[test]
fn a_login_link_to_another_place_is_replaced() {
    let d = desk();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    fs::remove_file(home.join("auth.json")).unwrap();
    symlink("/nowhere/auth.json", home.join("auth.json")).unwrap();
    d.plan(Some("a1"), &[]);
    assert_eq!(fs::read_link(home.join("auth.json")).unwrap(), d.login);
}

#[test]
fn the_users_own_folder_is_respected() {
    let mut d = desk();
    assert!(d.asks(&[]));
    assert!(d.asks(&["auth", "login"]));
    assert!(d.asks(&["--", "--agent-dir", "/x"]));
    assert!(!d.asks(&["--agent-dir", "/x"]));
    assert!(!d.asks(&["--model", "m", "--agent-dir", "/x"]));
    d.set = "/mine".to_owned();
    assert!(!d.asks(&[]));
    assert!(d.plan(None, &[]).env.is_empty());
}

#[test]
fn a_nested_run_starts_from_the_original_folder() {
    let mut d = desk();
    let home = dir_of(&d.plan(Some("a1"), &[]));
    d.set = home.to_string_lossy().into_owned();
    assert!(d.asks(&[]));
    assert_eq!(dir_of(&d.plan(Some("a1"), &[])), home);
    assert_ne!(dir_of(&d.plan(Some("a2"), &[])), home);
    assert_eq!(dir_of(&d.plan(None, &[])), d.origin());
}
