#![cfg(unix)]

use std::collections::HashMap;
use std::fs;
use std::sync::{Arc, Mutex};

use otter_shared_gitaccount::{Draft, SecretKind, Store};
use otter_shared_otterenv as otterenv;
use otter_shared_platform::{Secrets, SecretsError};
use tempfile::TempDir;

use super::shim_agents::exe;
use super::{closed_port, env_at, run_with};
use crate::ctx::Env;
use crate::helper;

#[derive(Default)]
struct Vault(Mutex<HashMap<String, String>>, bool);

impl Secrets for Vault {
    fn available(&self) -> bool {
        true
    }
    fn account(&self) -> String {
        String::new()
    }
    fn get(&self, _: &str, account: &str) -> Result<Option<String>, SecretsError> {
        if self.1 {
            return Err(SecretsError::Other("잠김".into()));
        }
        Ok(self.0.lock().unwrap().get(account).cloned())
    }
    fn set(&self, _: &str, account: &str, value: &str) -> Result<(), SecretsError> {
        self.0
            .lock()
            .unwrap()
            .insert(account.to_owned(), value.to_owned());
        Ok(())
    }
    fn delete(&self, _: &str, account: &str) -> Result<(), SecretsError> {
        self.0.lock().unwrap().remove(account);
        Ok(())
    }
}

type Ran = (String, Vec<String>, Vec<String>);

struct Desk {
    _root: TempDir,
    env: Env,
    store: Store,
    ran: Arc<Mutex<Option<Ran>>>,
}

fn desk_with(vault: Vault) -> Desk {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("otter");
    let shims = otterenv::agent_shims_dir_in(&home.join("bin"));
    let real = root.path().join("real");
    for d in [&shims, &real] {
        fs::create_dir_all(d).unwrap();
    }
    for cmd in ["ssh", "gh"] {
        exe(&real.join(cmd), "");
    }
    exe(&shims.join("gh"), "");
    let vault = Arc::new(vault);
    let mut env = env_at(&home, closed_port());
    env.set(otterenv::ENV_HOME, home.to_str().unwrap());
    env.set(otterenv::ENV_TOOL_ID, "tool-1");
    env.set("PATH", &format!("{}:{}", shims.display(), real.display()));
    env.secrets = Some(vault.clone());
    let ran = Arc::new(Mutex::new(None));
    let seen = ran.clone();
    env.shim_exec = Some(Arc::new(move |real, argv, environ| {
        *seen.lock().unwrap() = Some((real.to_owned(), argv.to_vec(), environ.to_vec()));
        7
    }));
    Desk {
        store: Store::with_secrets(&home, vault),
        _root: root,
        env,
        ran,
    }
}

fn desk() -> Desk {
    desk_with(Vault::default())
}

impl Desk {
    fn add(&self, name: &str, hosts: &[&str]) -> String {
        self.store
            .add(Draft {
                label: Some(name.into()),
                email: Some(format!("{name}@x")),
                username: Some(format!("{name}-id")),
                hosts: Some(hosts.iter().map(|h| h.to_string()).collect()),
                ..Draft::default()
            })
            .unwrap()
            .id
    }

    fn run(&self, cmd: &str, args: &[&str], input: &str) -> (i32, String, String) {
        run_with(&self.env, helper(cmd).unwrap(), args, input.as_bytes())
    }

    fn ran(&self) -> Option<Ran> {
        self.ran.lock().unwrap().take()
    }

    fn gh_env(&self, args: &[&str]) -> HashMap<String, String> {
        let (code, _, err) = self.run("gh", args, "");
        assert_eq!((code, err.as_str()), (7, ""), "{args:?}");
        let (real, _, environ) = self.ran().unwrap();
        assert!(real.ends_with("/real/gh"), "{real}");
        environ
            .iter()
            .filter_map(|kv| kv.split_once('='))
            .filter(|(k, v)| !v.is_empty() && (k.starts_with("GH_") || k.starts_with("GITHUB_")))
            .map(|(k, v)| (k.to_owned(), v.to_owned()))
            .collect()
    }
}

fn pairs(list: &[(&str, &str)]) -> HashMap<String, String> {
    list.iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect()
}

#[test]
fn git_ssh_uses_only_the_key_of_the_account() {
    let d = desk();
    let (a, b) = (d.add("home", &[]), d.add("work", &[]));
    d.store.make_key(&a).unwrap();
    d.store.make_key(&b).unwrap();
    let rest = [
        "-o",
        "SendEnv=GIT_PROTOCOL",
        "git@github.com",
        "git-upload-pack 'x/y'",
    ];
    let with = |lead: &[&str]| {
        let args: Vec<&str> = ["git-ssh"]
            .iter()
            .chain(lead)
            .chain(&rest)
            .copied()
            .collect();
        let (code, out, err) = d.run("otterctl", &args, "");
        assert_eq!((code, out, err), (7, String::new(), String::new()));
        d.ran().unwrap()
    };
    let (real, argv, _) = with(&["--account", &b]);
    assert!(real.ends_with("/real/ssh"));
    assert_eq!(argv[1..3], ["-F", "none"]);
    assert!(argv.contains(&d.store.key_path(&b).to_string_lossy().into_owned()));
    assert_eq!(argv[argv.len() - 4..], rest);
    let key_of = |argv: &[String], id: &str| argv.iter().any(|x| x.ends_with(id));
    assert!(key_of(&with(&[]).1, &a));
    d.store.set_tab("tool-1", &b).unwrap();
    assert!(key_of(&with(&[]).1, &b));
}

#[test]
fn git_ssh_stops_without_a_key_and_warns_about_aliases() {
    let d = desk();
    let (code, _, _) = d.run("otterctl", &["git-ssh", "git@github.com", "x"], "");
    assert_eq!(code, 7);
    assert_eq!(d.ran().unwrap().1[1..], ["git@github.com", "x"]);
    let a = d.add("home", &[]);
    let (code, _, err) = d.run("otterctl", &["git-ssh", "git@github.com", "x"], "");
    assert_eq!(code, 1);
    assert!(err.contains("home") && err.contains("SSH 키"), "{err}");
    assert!(d.ran().is_none());
    let (code, _, _) = d.run(
        "otterctl",
        &["git-ssh", "--account", "gone", "h.x", "x"],
        "",
    );
    assert_eq!(code, 1);
    assert!(d.ran().is_none());
    d.store.make_key(&a).unwrap();
    let (code, _, err) = d.run(
        "otterctl",
        &["git-ssh", "-p", "22", "git@github-work", "x"],
        "",
    );
    assert_eq!(code, 7);
    assert!(
        err.contains("github-work") && err.contains("~/.ssh/config"),
        "{err}"
    );
}

#[test]
fn git_credential_answers_only_for_its_hosts() {
    let d = desk();
    let a = d.add("home", &["github.com", "git.corp.example:8443"]);
    d.store.set_secret(&a, SecretKind::Password, "tok").unwrap();
    let ask = |action: &str, text: &str| {
        let (code, out, _) = d.run(
            "otterctl",
            &["git-credential", "--account", &a, action],
            text,
        );
        assert_eq!(code, 0);
        out
    };
    let yes = "username=home-id\npassword=tok\n";
    assert_eq!(ask("get", "protocol=https\nhost=github.com\n\n"), yes);
    assert_eq!(ask("get", "protocol=https\nhost=GitHub.com\n"), yes);
    assert_eq!(
        ask("get", "protocol=https\nhost=git.corp.example:8443\n"),
        yes
    );
    for no in [
        "protocol=http\nhost=github.com\n",
        "protocol=https\nhost=git.corp.example\n",
        "protocol=https\nhost=github.com.evil.example\n",
        "protocol=https\n",
        "",
    ] {
        assert_eq!(ask("get", no), "", "{no}");
    }
    for action in ["store", "erase"] {
        let said = "protocol=https\nhost=github.com\nusername=x\npassword=y\n";
        assert_eq!(ask(action, said), "");
    }
    assert_eq!(ask("get", "protocol=https\nhost=github.com\n"), yes);
}

#[test]
fn git_credential_works_with_a_token_alone() {
    let d = desk();
    let draft = Draft {
        label: Some("n".into()),
        email: Some("n@x".into()),
        ..Draft::default()
    };
    let a = d.store.add(draft).unwrap().id;
    d.store.set_secret(&a, SecretKind::Password, "tok").unwrap();
    let asked = "protocol=https\nhost=github.com\n";
    let (_, out, _) = d.run("otterctl", &["git-credential", "get"], asked);
    assert_eq!(out, "username=n@x\npassword=tok\n");
}

#[test]
fn git_credential_quits_when_the_account_has_nothing_to_give() {
    let d = desk();
    let ask = |d: &Desk| {
        d.run(
            "otterctl",
            &["git-credential", "get"],
            "protocol=https\nhost=github.com\n",
        )
    };
    assert_eq!(ask(&d), (0, String::new(), String::new()));
    d.add("home", &[]);
    let (code, out, err) = ask(&d);
    assert_eq!((code, out.as_str()), (0, "quit=1\n"));
    assert!(err.contains("home") && err.contains("비밀번호"), "{err}");
    let locked = desk_with(Vault(Mutex::default(), true));
    let a = locked.add("home", &[]);
    locked
        .store
        .set_secret(&a, SecretKind::Password, "tok")
        .unwrap();
    let (_, out, err) = ask(&locked);
    assert_eq!(out, "quit=1\n");
    assert!(!err.contains("tok"), "{err}");
}

#[test]
fn gh_gets_the_token_of_the_account() {
    let d = desk();
    assert!(d.gh_env(&["pr", "list"]).is_empty());
    let a = d.add("home", &[]);
    d.store.set_secret(&a, SecretKind::Password, "pw").unwrap();
    assert_eq!(d.gh_env(&["pr", "list"]), pairs(&[("GH_TOKEN", "pw")]));
    d.store.set_secret(&a, SecretKind::GhToken, "gh").unwrap();
    assert_eq!(d.gh_env(&["pr", "list"]), pairs(&[("GH_TOKEN", "gh")]));
    assert_eq!(d.gh_env(&["auth", "status"]), pairs(&[("GH_TOKEN", "gh")]));
    let corp = d.add("corp", &["git.corp.example"]);
    d.store
        .set_secret(&corp, SecretKind::GhToken, "ent")
        .unwrap();
    d.store
        .set_folder(&std::env::current_dir().unwrap().to_string_lossy(), &corp)
        .unwrap();
    d.store.set_tab("tool-1", &corp).unwrap();
    let want = pairs(&[
        ("GH_ENTERPRISE_TOKEN", "ent"),
        ("GH_HOST", "git.corp.example"),
    ]);
    assert_eq!(d.gh_env(&["pr", "list"]), want);
    let cloud = d.add("cloud", &["acme.ghe.com"]);
    d.store
        .set_secret(&cloud, SecretKind::GhToken, "c")
        .unwrap();
    d.store.set_tab("tool-1", &cloud).unwrap();
    assert_eq!(
        d.gh_env(&["pr", "list"]),
        pairs(&[("GH_TOKEN", "c"), ("GH_HOST", "acme.ghe.com")])
    );
}

#[test]
fn gh_stops_without_a_token_but_leaves_its_own_login_alone() {
    let mut d = desk();
    d.add("home", &[]);
    let (code, _, err) = d.run("gh", &["pr", "list"], "");
    assert_eq!(code, 1);
    assert!(err.contains("home") && err.contains("토큰"), "{err}");
    assert!(d.ran().is_none());
    for args in [
        &["auth", "login"][..],
        &["auth", "logout"],
        &["auth", "switch"],
        &["auth", "refresh"],
        &["auth", "setup-git"],
        &["help"],
        &["version"],
        &["--version"],
        &["pr", "list", "--help"],
        &[],
    ] {
        assert!(d.gh_env(args).is_empty(), "{args:?}");
    }
    for key in [
        "GH_TOKEN",
        "GITHUB_TOKEN",
        "GH_ENTERPRISE_TOKEN",
        "GITHUB_ENTERPRISE_TOKEN",
        "GH_CONFIG_DIR",
    ] {
        d.env.set(key, "mine");
        assert_eq!(d.gh_env(&["pr", "list"]), pairs(&[(key, "mine")]));
        d.env.set(key, "");
    }
    d.env.set("PATH", "/nowhere");
    assert_eq!(d.run("gh", &["pr"], "").0, 127);
}

#[test]
fn gh_runs_local_commands_without_a_token_and_says_where_to_put_one() {
    let d = desk();
    d.add("home", &[]);
    for args in [
        &["alias", "list"][..],
        &["completion", "-s", "zsh"],
        &["config", "get", "editor"],
        &["licenses"],
        &["extension", "list"],
        &["extensions", "ls"],
        &["ext", "remove", "x"],
        &["ext", "uninstall", "x"],
    ] {
        assert!(d.gh_env(args).is_empty(), "{args:?}");
    }
    for args in [
        &["extension", "install", "a/b"][..],
        &["ext", "search"],
        &["extension"],
        &["api", "config"],
    ] {
        let (code, _, err) = d.run("gh", args, "");
        assert_eq!(code, 1, "{args:?}");
        assert!(err.contains("설정 ▸ Git ▸ 편집 ▸ 더 보기"), "{err}");
        assert!(d.ran().is_none(), "{args:?}");
    }
}
