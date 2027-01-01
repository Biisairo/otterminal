use std::collections::HashMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use otter_shared_platform::{Secrets, SecretsError, normalize_folder};

use crate::{
    Access, Draft, Error, SOURCE_DEFAULT, SOURCE_FOLDER, SOURCE_TAB, SecretKind, Store, inject,
    ssh_args,
};

#[derive(Default)]
struct Vault {
    items: Mutex<HashMap<String, String>>,
    broken: bool,
}

impl Secrets for Vault {
    fn available(&self) -> bool {
        true
    }
    fn account(&self) -> String {
        String::new()
    }
    fn get(&self, service: &str, account: &str) -> Result<Option<String>, SecretsError> {
        if self.broken {
            return Err(SecretsError::Other("locked".into()));
        }
        Ok(self
            .items
            .lock()
            .unwrap()
            .get(&format!("{service}/{account}"))
            .cloned())
    }
    fn set(&self, service: &str, account: &str, value: &str) -> Result<(), SecretsError> {
        if self.broken {
            return Err(SecretsError::Other("locked".into()));
        }
        self.items
            .lock()
            .unwrap()
            .insert(format!("{service}/{account}"), value.to_owned());
        Ok(())
    }
    fn delete(&self, service: &str, account: &str) -> Result<(), SecretsError> {
        self.items
            .lock()
            .unwrap()
            .remove(&format!("{service}/{account}"));
        Ok(())
    }
}

struct Bench {
    tmp: tempfile::TempDir,
    store: Store,
    vault: Arc<Vault>,
}

fn bench_with(vault: Vault) -> Bench {
    let tmp = tempfile::tempdir().unwrap();
    let vault = Arc::new(vault);
    let home = tmp.path().join("otter home");
    fs::create_dir_all(&home).unwrap();
    Bench {
        store: Store::with_secrets(&home, vault.clone()),
        tmp,
        vault,
    }
}

fn bench() -> Bench {
    bench_with(Vault::default())
}

fn draft(name: &str) -> Draft {
    Draft {
        label: Some(name.to_owned()),
        email: Some(format!("{name}@example.com")),
        username: Some(format!("{name}-id")),
        ..Draft::default()
    }
}

fn with_key(key: &str) -> Access {
    Access {
        key: key.to_owned(),
        ..Access::default()
    }
}

impl Bench {
    fn home(&self) -> PathBuf {
        self.tmp.path().join("otter home")
    }
    fn add(&self, name: &str) -> String {
        self.store.add(draft(name)).unwrap().id
    }
    fn dir(&self, rel: &str) -> PathBuf {
        let root = normalize_folder(&self.tmp.path().to_string_lossy(), false).unwrap();
        let p = Path::new(&root).join(rel);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn who(&self, tool: &str, cwd: &Path) -> (String, &'static str) {
        let r = self
            .store
            .resolve(tool, &cwd.to_string_lossy(), "")
            .unwrap()
            .unwrap();
        (r.account.label, r.source)
    }
    fn git(&self, tool: &str, cwd: &Path, args: &[&str]) -> String {
        self.git_fed(tool, cwd, args, "")
    }
    fn git_fed(&self, tool: &str, cwd: &Path, args: &[&str], input: &str) -> String {
        let user = self.dir("user");
        let mut env = vec![
            format!("PATH={}", std::env::var("PATH").unwrap()),
            format!("HOME={}", user.display()),
            format!("USERPROFILE={}", user.display()),
            "GIT_CONFIG_NOSYSTEM=1".to_owned(),
            "GIT_TERMINAL_PROMPT=0".to_owned(),
        ];
        inject(&mut env, &self.home(), tool);
        let mut c = otter_shared_gittest::command();
        c.current_dir(cwd).args(args);
        for kv in &env {
            let (k, v) = kv.split_once('=').unwrap();
            c.env(k, v);
        }
        c.stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null());
        let mut child = c.spawn().unwrap();
        let _ = child.stdin.take().unwrap().write_all(input.as_bytes());
        let out = child.wait_with_output().unwrap();
        String::from_utf8_lossy(&out.stdout).trim().to_owned()
    }
    fn email(&self, tool: &str, cwd: &Path) -> String {
        self.git(tool, cwd, &["config", "user.email"])
    }
}

#[test]
fn first_account_becomes_default_and_gets_github_host() {
    let b = bench();
    let a = b.add("home");
    b.add("work");
    let book = b.store.book().unwrap();
    assert_eq!(book.default_id, a);
    assert_eq!(book.accounts[0].hosts, ["github.com"]);
    assert_eq!(book.accounts[0].label, "home");
    assert_ne!(book.accounts[0].color, book.accounts[1].color);
}

#[test]
fn removing_the_default_promotes_the_first_and_drops_everything_it_owned() {
    let b = bench();
    let (a, w) = (b.add("home"), b.add("work"));
    let folder = b.dir("p");
    b.store.set_secret(&a, SecretKind::Password, "pw").unwrap();
    b.store.make_key(&a).unwrap();
    b.store.set_folder(&folder.to_string_lossy(), &a).unwrap();
    b.store.set_tab("t1", &a).unwrap();
    b.store.remove(&a).unwrap();
    let book = b.store.book().unwrap();
    assert_eq!(book.default_id, w);
    assert!(book.folders.is_empty() && book.tabs.is_empty());
    assert!(b.vault.items.lock().unwrap().is_empty());
    assert!(!b.store.key_path(&a).exists());
    b.store.remove(&w).unwrap();
    assert_eq!(b.store.book().unwrap().default_id, "");
    assert!(
        b.store
            .resolve("", &folder.to_string_lossy(), "")
            .unwrap()
            .is_none()
    );
}

#[test]
fn bad_values_are_refused() {
    let b = bench();
    let bad = [
        Draft {
            label: Some(String::new()),
            ..draft("a")
        },
        Draft {
            email: None,
            ..draft("a")
        },
        Draft {
            name: Some("a\nb".into()),
            ..draft("a")
        },
        Draft {
            email: Some("a b@x".into()),
            ..draft("a")
        },
        Draft {
            hosts: Some(vec!["https://github.com".into()]),
            ..draft("a")
        },
        Draft {
            username: Some("a\nb".into()),
            ..draft("a")
        },
        Draft {
            color: Some("plaid".into()),
            ..draft("a")
        },
    ];
    for d in bad {
        assert!(matches!(b.store.add(d), Err(Error::Invalid(_))));
    }
    assert!(b.store.book().unwrap().accounts.is_empty());
    assert!(matches!(
        b.store.edit("none", draft("a")),
        Err(Error::NotFound)
    ));
    assert!(matches!(b.store.set_default("none"), Err(Error::NotFound)));
    assert!(matches!(b.store.set_tab("t", "none"), Err(Error::NotFound)));
    let a = b.add("a");
    assert!(matches!(
        b.store.set_folder("rel/path", &a),
        Err(Error::Invalid(_))
    ));
}

#[test]
fn secrets_stay_in_the_vault_and_out_of_every_file() {
    let b = bench();
    let a = b.add("home");
    b.store
        .set_secret(&a, SecretKind::Password, "s3cret-pw")
        .unwrap();
    b.store
        .set_secret(&a, SecretKind::GhToken, "s3cret-gh")
        .unwrap();
    let acc = &b.store.book().unwrap().accounts[0];
    assert!(acc.has_password && acc.has_gh_token);
    assert_eq!(
        b.store.secret(&a, SecretKind::Password).unwrap().unwrap(),
        "s3cret-pw"
    );
    for e in walk(&b.home()) {
        assert!(
            !String::from_utf8_lossy(&fs::read(&e).unwrap()).contains("s3cret"),
            "{e:?}"
        );
    }
    b.store.set_secret(&a, SecretKind::GhToken, "").unwrap();
    assert!(!b.store.book().unwrap().accounts[0].has_gh_token);
    assert_eq!(b.store.secret(&a, SecretKind::GhToken).unwrap(), None);
    assert!(matches!(
        b.store.set_secret(&a, SecretKind::Password, "a\nhost=x"),
        Err(Error::Invalid(_))
    ));
    let nameless = b
        .store
        .add(Draft {
            username: None,
            ..draft("n")
        })
        .unwrap()
        .id;
    b.store
        .set_secret(&nameless, SecretKind::Password, "x")
        .unwrap();
}

fn walk(p: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    for e in fs::read_dir(p).unwrap().flatten() {
        if e.path().is_dir() {
            out.extend(walk(&e.path()));
        } else {
            out.push(e.path());
        }
    }
    out
}

#[test]
fn a_locked_keychain_falls_back_to_a_private_file() {
    let b = bench_with(Vault {
        broken: true,
        ..Vault::default()
    });
    let a = b.add("home");
    b.store.set_secret(&a, SecretKind::Password, "pw").unwrap();
    assert_eq!(
        b.store.secret(&a, SecretKind::Password).unwrap().unwrap(),
        "pw"
    );
}

#[cfg(unix)]
#[test]
fn everything_is_private() {
    use std::os::unix::fs::PermissionsExt;
    let b = bench_with(Vault {
        broken: true,
        ..Vault::default()
    });
    let a = b.add("home");
    b.store.set_secret(&a, SecretKind::Password, "pw").unwrap();
    b.store.make_key(&a).unwrap();
    b.store.set_tab("t1", &a).unwrap();
    let root = b.home().join("git-accounts");
    assert_eq!(
        fs::metadata(&root).unwrap().permissions().mode() & 0o777,
        0o700
    );
    for f in walk(&root) {
        assert_eq!(
            fs::metadata(&f).unwrap().permissions().mode() & 0o077,
            0,
            "{f:?}"
        );
        assert_eq!(
            fs::metadata(f.parent().unwrap())
                .unwrap()
                .permissions()
                .mode()
                & 0o777,
            0o700
        );
    }
}

#[test]
fn keys_are_made_imported_and_refused() {
    let b = bench();
    let a = b.add("home");
    b.store.make_key(&a).unwrap();
    assert!(
        b.store.book().unwrap().accounts[0]
            .public_key
            .starts_with("ssh-ed25519 ")
    );
    let dir = b.dir("keys");
    let gen_key = |name: &str, pass: &str| {
        let p = dir.join(name);
        let ok = Command::new("ssh-keygen")
            .args(["-q", "-t", "ed25519", "-N", pass, "-f"])
            .arg(&p)
            .status()
            .unwrap();
        assert!(ok.success());
        p
    };
    let plain = gen_key("plain", "");
    let before = fs::read(&plain).unwrap();
    b.store
        .import_key(
            &a,
            &String::from_utf8(before.clone())
                .unwrap()
                .replace('\n', "\r\n"),
        )
        .unwrap();
    assert_eq!(fs::read(&plain).unwrap(), before);
    let public = fs::read_to_string(dir.join("plain.pub")).unwrap();
    let blob = public.split(' ').nth(1).unwrap();
    assert!(
        b.store.book().unwrap().accounts[0]
            .public_key
            .contains(blob)
    );
    let kept = fs::read(b.store.key_path(&a)).unwrap();
    let locked = gen_key("locked", "hunter22");
    assert!(matches!(
        b.store
            .import_key(&a, &fs::read_to_string(&locked).unwrap()),
        Err(Error::KeyLocked)
    ));
    for bad in [public.as_str(), "", "  \n", "/etc/hosts"] {
        assert!(matches!(
            b.store.import_key(&a, bad),
            Err(Error::Invalid(_))
        ));
    }
    assert_eq!(fs::read(b.store.key_path(&a)).unwrap(), kept);
    assert_eq!(
        fs::read_dir(b.store.key_path(&a).parent().unwrap())
            .unwrap()
            .count(),
        1
    );
    b.store.drop_key(&a).unwrap();
    assert_eq!(b.store.book().unwrap().accounts[0].public_key, "");
}

#[test]
fn an_account_is_registered_with_everything_or_not_at_all() {
    let b = bench();
    let full = |gh: &str| Access {
        key: String::new(),
        password: "pw".to_owned(),
        gh_token: gh.to_owned(),
    };
    assert!(b.store.register(draft("home"), &full("a\nb")).is_err());
    assert!(b.vault.items.lock().unwrap().is_empty());
    assert!(b.store.book().unwrap().accounts.is_empty());
    let a = b.store.register(draft("home"), &full("gh")).unwrap();
    assert!(a.has_password && a.has_gh_token);
    for (kind, want) in [(SecretKind::Password, "pw"), (SecretKind::GhToken, "gh")] {
        assert_eq!(b.store.secret(&a.id, kind).unwrap().unwrap(), want);
    }
}

#[test]
fn an_account_with_a_bad_key_is_not_registered() {
    let b = bench();
    assert!(
        b.store
            .register(draft("home"), &with_key("nonsense"))
            .is_err()
    );
    assert_eq!(b.store.book().unwrap(), crate::Book::default());
    let made = b.add("other");
    b.store.make_key(&made).unwrap();
    let key = fs::read_to_string(b.store.key_path(&made)).unwrap();
    let got = b.store.register(draft("home"), &with_key(&key)).unwrap();
    assert!(got.public_key.starts_with("ssh-ed25519 "));
    assert!(b.store.key_path(&got.id).exists());
}

#[test]
fn tab_beats_deepest_folder_beats_default() {
    let b = bench();
    b.add("base");
    let (w, d, t) = (b.add("work"), b.add("deep"), b.add("tab"));
    let (work, deep) = (b.dir("한글 폴더"), b.dir("한글 폴더/deep"));
    b.store.set_folder(&work.to_string_lossy(), &w).unwrap();
    b.store.set_folder(&deep.to_string_lossy(), &d).unwrap();
    b.store.set_tab("t1", &t).unwrap();
    assert_eq!(b.who("", &b.dir("else")), ("base".into(), SOURCE_DEFAULT));
    assert_eq!(
        b.who("", &b.dir("한글 폴더x")),
        ("base".into(), SOURCE_DEFAULT)
    );
    assert_eq!(
        b.who("", &b.dir("한글 폴더/x")),
        ("work".into(), SOURCE_FOLDER)
    );
    assert_eq!(b.who("t2", &deep), ("deep".into(), SOURCE_FOLDER));
    assert_eq!(b.who("t1", &deep), ("tab".into(), SOURCE_TAB));
    assert!(b.store.prune_tabs(|id| id != "t1").unwrap());
    assert!(!b.store.prune_tabs(|_| true).unwrap());
    assert_eq!(b.who("t1", &deep), ("deep".into(), SOURCE_FOLDER));
}

#[test]
fn git_follows_the_same_order_even_over_repository_settings() {
    let b = bench();
    let user = b.dir("user");
    fs::write(user.join(".gitconfig"), "[user]\n name=Own\n email=own@x\n").unwrap();
    let (work, out) = (b.dir("it's [work] #1/repo"), b.dir("out/repo"));
    for r in [&work, &out] {
        b.git("", r, &["init", "-q"]);
    }
    assert_eq!(b.email("t1", &work), "own@x");
    let base = b.add("base");
    let (w, t) = (b.add("work"), b.add("tab"));
    b.store
        .set_folder(&work.parent().unwrap().to_string_lossy(), &w)
        .unwrap();
    b.git("", &work, &["config", "--local", "user.email", "local@x"]);
    assert_eq!(b.email("t1", &work), "work@example.com");
    assert_eq!(b.email("t1", &out), "base@example.com");
    b.store.set_tab("t1", &t).unwrap();
    assert_eq!(b.email("t1", &work), "tab@example.com");
    assert_eq!(b.email("t2", &work), "work@example.com");
    b.store.set_tab("t1", "").unwrap();
    assert_eq!(b.email("t1", &work), "work@example.com");
    b.store.set_default(&t).unwrap();
    assert_eq!(b.email("t1", &out), "tab@example.com");
    assert_eq!(
        b.git(
            "t1",
            &work,
            &["-c", "user.email=cli@x", "config", "user.email"]
        ),
        "cli@x"
    );
    b.git("", &work, &["commit", "-q", "--allow-empty", "-m", "x"]);
    assert_eq!(
        b.git("", &work, &["log", "-1", "--format=%an %ae"]),
        "work work@example.com"
    );
    for id in [base, w, t] {
        b.store.remove(&id).unwrap();
    }
    assert_eq!(b.email("t1", &work), "local@x");
    assert_eq!(b.email("t1", &out), "own@x");
    assert_eq!(
        fs::read_to_string(user.join(".gitconfig")).unwrap(),
        "[user]\n name=Own\n email=own@x\n"
    );
}

#[test]
fn new_accounts_take_the_default_server() {
    let b = bench();
    let hosts = |id: &str| b.store.book().unwrap().find(id).unwrap().hosts.clone();
    let old = b.add("old");
    b.store.set_default_host(" Git.Corp ").unwrap();
    assert_eq!(b.store.book().unwrap().default_host, "git.corp");
    let new = b.add("new");
    let other = Draft {
        hosts: Some(vec!["gitlab.com".into()]),
        ..draft("other")
    };
    let other = b.store.add(other).unwrap().id;
    assert_eq!(hosts(&old), ["github.com"]);
    assert_eq!(hosts(&new), ["git.corp"]);
    assert_eq!(hosts(&other), ["gitlab.com"]);
    let cleared = Draft {
        hosts: Some(Vec::new()),
        ..Draft::default()
    };
    b.store.edit(&other, cleared).unwrap();
    assert_eq!(hosts(&other), ["git.corp"]);
    assert!(b.store.set_default_host("https://x").is_err());
    b.store.set_default_host("").unwrap();
    assert_eq!(hosts(&b.add("last")), ["github.com"]);
}

#[test]
fn commits_use_the_account_name_unless_an_author_is_given() {
    let b = bench();
    let id = b.add("work");
    let repo = b.dir("repo");
    b.git("", &repo, &["init", "-q"]);
    let author = || b.git("", &repo, &["config", "user.name"]);
    assert_eq!(author(), "work");
    let rename = |label: &str, name: &str| {
        let draft = Draft {
            label: Some(label.to_owned()),
            name: Some(name.to_owned()),
            ..Draft::default()
        };
        b.store.edit(&id, draft).unwrap();
    };
    rename("work", "Kim");
    assert_eq!(author(), "Kim");
    assert_eq!(b.store.book().unwrap().accounts[0].label, "work");
    rename("office", "");
    assert_eq!(author(), "office");
}

#[test]
fn git_gives_the_deepest_of_nested_folders() {
    let b = bench();
    b.add("base");
    let (outer, inner) = (b.add("outer"), b.add("inner"));
    b.store
        .set_folder(&b.dir("w/in").to_string_lossy(), &inner)
        .unwrap();
    b.store
        .set_folder(&b.dir("w").to_string_lossy(), &outer)
        .unwrap();
    for (at, want) in [("w/a", "outer"), ("w/in/a", "inner")] {
        let repo = b.dir(at);
        b.git("", &repo, &["init", "-q"]);
        assert_eq!(b.email("", &repo), format!("{want}@example.com"));
    }
}

#[test]
fn a_linked_folder_that_is_itself_the_repository_counts() {
    let b = bench();
    b.add("base");
    let w = b.add("work");
    let repo = b.dir("repo");
    b.git("", &repo, &["init", "-q"]);
    b.store.set_folder(&repo.to_string_lossy(), &w).unwrap();
    assert_eq!(b.email("", &repo), "work@example.com");
    assert_eq!(b.who("", &repo).0, "work");
}

#[test]
fn a_worktree_follows_its_original_repository() {
    let b = bench();
    b.add("base");
    let w = b.add("work");
    let (inside, outside) = (b.dir("work/repo"), b.dir("out/repo"));
    b.store
        .set_folder(&b.dir("work").to_string_lossy(), &w)
        .unwrap();
    for r in [&inside, &outside] {
        b.git("", r, &["init", "-q"]);
        b.git("", r, &["commit", "-q", "--allow-empty", "-m", "x"]);
    }
    let (from_inside, from_outside) = (b.dir("out").join("wt"), b.dir("work").join("wt"));
    b.git(
        "",
        &inside,
        &["worktree", "add", "-q", &from_inside.to_string_lossy()],
    );
    b.git(
        "",
        &outside,
        &["worktree", "add", "-q", &from_outside.to_string_lossy()],
    );
    for (at, want) in [(&from_inside, "work"), (&from_outside, "base")] {
        assert_eq!(b.email("", at), format!("{want}@example.com"));
        assert_eq!(b.who("", at).0, want);
        let sub = at.join("sub");
        fs::create_dir_all(&sub).unwrap();
        assert_eq!(b.who("", &sub).0, want);
    }
    let by_env = b
        .store
        .resolve(
            "",
            &b.dir("out").to_string_lossy(),
            &inside.join(".git").to_string_lossy(),
        )
        .unwrap()
        .unwrap();
    assert_eq!(by_env.account.label, "work");
}

#[cfg(unix)]
#[test]
fn git_calls_only_our_helpers() {
    use std::os::unix::fs::PermissionsExt;
    let b = bench();
    b.add("base");
    let w = b.add("work");
    let bin = b.home().join("bin");
    fs::create_dir_all(&bin).unwrap();
    let log = b.dir("log").join("calls");
    let exe = bin.join("otterctl");
    fs::write(
        &exe,
        format!("#!/bin/sh\necho \"$*\" >> '{}'\nexit 1\n", log.display()),
    )
    .unwrap();
    fs::set_permissions(&exe, fs::Permissions::from_mode(0o755)).unwrap();
    let user = b.dir("user");
    fs::write(
        user.join(".gitconfig"),
        format!(
            "[credential]\n helper=\"!echo LEAK >> '{}'; true\"\n",
            log.display()
        ),
    )
    .unwrap();
    let work = b.dir("work");
    b.store.set_folder(&work.to_string_lossy(), &w).unwrap();
    let calls = |cwd: &Path, args: &[&str]| {
        let _ = fs::remove_file(&log);
        b.git("", cwd, args);
        fs::read_to_string(&log).unwrap_or_default()
    };
    let url = "git@h.invalid:x/y";
    let clone = calls(&work, &["clone", url, "c"]);
    assert!(
        clone.starts_with(&format!("git-ssh --account {w} ")),
        "{clone}"
    );
    let loose = calls(&work, &["ls-remote", url]);
    assert!(
        loose.starts_with("git-ssh ") && !loose.contains("--account"),
        "{loose}"
    );
    let repo = b.dir("work/repo");
    b.git("", &repo, &["init", "-q"]);
    b.git("", &repo, &["config", "core.sshCommand", "evil"]);
    let pinned = calls(&repo, &["ls-remote", url]);
    assert!(
        pinned.starts_with(&format!("git-ssh --account {w} ")),
        "{pinned}"
    );
    for (at, want) in [
        (&repo, format!("git-credential --account {w} get")),
        (&b.dir("out"), "git-credential get".to_owned()),
    ] {
        let _ = fs::remove_file(&log);
        b.git_fed(
            "",
            at,
            &["credential", "fill"],
            "protocol=https\nhost=h.invalid\n\n",
        );
        assert_eq!(fs::read_to_string(&log).unwrap().trim(), want);
    }
}

#[test]
fn inject_appends_after_other_entries_and_never_twice() {
    let b = bench();
    let home = b.home();
    let mut env: Vec<String> = [
        "A=1",
        "GIT_CONFIG_COUNT=1",
        "GIT_CONFIG_KEY_0=core.pager",
        "GIT_CONFIG_VALUE_0=cat",
    ]
    .map(str::to_owned)
    .to_vec();
    inject(&mut env, &home, "t1");
    inject(&mut env, &home, "t2");
    let get = |k: &str| {
        let hits: Vec<_> = env
            .iter()
            .filter_map(|kv| kv.strip_prefix(&format!("{k}=")))
            .collect();
        assert_eq!(hits.len(), 1, "{k}");
        hits[0].to_owned()
    };
    assert_eq!(get("GIT_CONFIG_COUNT"), "3");
    assert_eq!(get("GIT_CONFIG_KEY_0"), "core.pager");
    assert_eq!(get("GIT_CONFIG_KEY_1"), "include.path");
    assert!(get("GIT_CONFIG_VALUE_1").ends_with("git-accounts/config"));
    assert!(get("GIT_CONFIG_VALUE_2").ends_with("git-accounts/tabs/t2"));
    assert_eq!(get("A"), "1");
    let mut none = vec!["A=1".to_owned()];
    inject(&mut none, Path::new(""), "t1");
    assert_eq!(none, ["A=1"]);
    let mut server = Vec::new();
    inject(&mut server, &home, "");
    assert!(server.contains(&"GIT_CONFIG_COUNT=1".to_owned()));
}

#[test]
fn ssh_reads_nothing_from_the_user() {
    let b = bench();
    let a = b.add("home");
    b.store.make_key(&a).unwrap();
    let mut args = ssh_args(&b.store.key_path(&a), &b.store.known_hosts_path());
    args.extend(["-G".to_owned(), "h.invalid".to_owned()]);
    let out = Command::new("ssh")
        .args(&args)
        .env("SSH_AUTH_SOCK", "/tmp/agent.sock")
        .output()
        .unwrap();
    let text = String::from_utf8_lossy(&out.stdout).into_owned();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(!text.contains("/.ssh/"), "{text}");
    let line = |k: &str| {
        text.lines()
            .filter_map(|l| l.strip_prefix(&format!("{k} ")))
            .collect::<Vec<_>>()
            .join("|")
    };
    assert_eq!(line("identitiesonly"), "yes");
    assert_eq!(line("identityagent"), "none");
    assert_eq!(line("stricthostkeychecking"), "accept-new");
    assert!(line("identityfile").ends_with(&a));
    assert!(line("userknownhostsfile").contains("known_hosts"));
}
