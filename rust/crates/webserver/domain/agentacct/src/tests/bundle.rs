use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};

use otter_shared_otterenv::ACCOUNTS_FILE;
use otter_webserver_domain_claudeacct::{Patch, SOURCE_FOLDER, SOURCE_NONE, SOURCE_TAB, Sentinel};
use time::OffsetDateTime;

use crate::{LoginKind, LoginShape, Logins};

struct Desk {
    _root: tempfile::TempDir,
    base: PathBuf,
    logins: Logins,
}

fn desk() -> Desk {
    let root = tempfile::tempdir().unwrap();
    let base = otter_shared_testpath::real(root.path()).unwrap();
    let logins = open(&base);
    Desk {
        _root: root,
        base,
        logins,
    }
}

fn open(base: &Path) -> Logins {
    let next = AtomicU64::new(1);
    Logins::open(
        &base.join("agent-accounts/pi"),
        LoginShape {
            file: "auth.json",
            kind: LoginKind::Bundle { empty: "{}" },
        },
        Arc::new(|| OffsetDateTime::UNIX_EPOCH),
        Arc::new(move || format!("id-{}", next.fetch_add(1, Ordering::Relaxed))),
    )
}

fn alias(name: &str) -> Patch {
    Patch {
        alias: Some(name.to_owned()),
        ..Patch::default()
    }
}

#[test]
fn a_new_bundle_starts_with_an_empty_login() {
    let d = desk();
    let a = d.logins.add("  work ").unwrap();
    assert_eq!((a.id.as_str(), a.alias.as_str()), ("id-1", "work"));
    assert!(!a.color.is_empty());
    assert_eq!(
        fs::read_to_string(d.logins.login_path(&a.id)).unwrap(),
        "{}"
    );
    let b = d.logins.add("home").unwrap();
    assert_ne!(a.color, b.color);
    let st = d.logins.state().unwrap();
    assert_eq!(st.accounts, [a, b]);
    assert!(st.active_id.is_empty());
    assert!(
        d.base
            .join("agent-accounts/pi")
            .join(ACCOUNTS_FILE)
            .is_file()
    );
}

#[cfg(unix)]
#[test]
fn logins_are_private() {
    use std::os::unix::fs::PermissionsExt;
    let d = desk();
    let a = d.logins.add("work").unwrap();
    let file = d.logins.login_path(&a.id);
    let mode = |p: &Path| fs::metadata(p).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode(&file), 0o600);
    for dir in file.ancestors().skip(1).take(3) {
        assert_eq!(mode(dir), 0o700, "{}", dir.display());
    }
}

#[test]
fn a_bundle_needs_a_name() {
    let d = desk();
    for name in ["", "   ", &"x".repeat(25)] {
        let e = d.logins.add(name).unwrap_err();
        assert!(e.is(Sentinel::Invalid), "{name:?}: {e}");
    }
    assert!(d.logins.state().unwrap().accounts.is_empty());
    let a = d.logins.add("work").unwrap();
    for name in ["", " "] {
        let e = d.logins.update(&a.id, &alias(name)).unwrap_err();
        assert!(e.is(Sentinel::Invalid), "{name:?}: {e}");
    }
    assert_eq!(d.logins.state().unwrap().accounts[0].alias, "work");
}

#[test]
fn names_and_order_can_change() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    let b = d.logins.add("two").unwrap();
    assert_eq!(d.logins.update(&a.id, &alias("uno")).unwrap().alias, "uno");
    let color = Patch {
        color: Some("acct-5".to_owned()),
        ..Patch::default()
    };
    assert_eq!(d.logins.update(&a.id, &color).unwrap().alias, "uno");
    d.logins.reorder(&[b.id.clone(), a.id.clone()]).unwrap();
    assert_eq!(d.logins.state().unwrap().accounts[0].id, b.id);
    let e = d.logins.update("nope", &alias("x")).unwrap_err();
    assert!(e.is(Sentinel::NotFound));
}

#[test]
fn removing_takes_the_login_and_the_assignments() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    let b = d.logins.add("two").unwrap();
    d.logins.mappings().set_tab("t1", &a.id).unwrap();
    d.logins.mappings().set_tab("t2", &b.id).unwrap();
    d.logins.remove(&a.id).unwrap();
    assert!(!d.logins.login_path(&a.id).parent().unwrap().exists());
    assert!(d.logins.login_path(&b.id).exists());
    let tabs = d.logins.mappings().mappings().unwrap().tabs;
    assert_eq!(tabs.keys().collect::<Vec<_>>(), ["t2"]);
    assert!(d.logins.remove(&a.id).unwrap_err().is(Sentinel::NotFound));
}

#[test]
fn an_id_that_leaves_the_folder_is_refused() {
    let d = desk();
    d.logins.add("one").unwrap();
    let list = d.base.join("agent-accounts/pi").join(ACCOUNTS_FILE);
    let keep = d.base.join("agent-accounts/keep");
    fs::write(&keep, "x").unwrap();
    for id in ["", ".", "..", "../..", "a/b"] {
        fs::write(&list, format!(r#"{{"accounts":[{{"id":"{id}"}}]}}"#)).unwrap();
        d.logins.mappings().set_tab("t", "id-1").unwrap_err();
        let e = d.logins.remove(id).unwrap_err();
        assert!(e.is(Sentinel::InvalidId), "{id:?}: {e}");
        assert!(keep.exists() && list.exists());
    }
}

#[test]
fn launch_follows_the_tab_then_the_deepest_folder() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    let b = d.logins.add("two").unwrap();
    let deep = d.base.join("repo/deep");
    fs::create_dir_all(&deep).unwrap();
    let (repo, deep) = (
        d.base.join("repo").to_string_lossy().into_owned(),
        deep.to_string_lossy().into_owned(),
    );
    let none = d.logins.launch("t1", &deep, None).unwrap();
    assert_eq!(none.resolution.source, SOURCE_NONE);
    assert_eq!(none.login, None);
    d.logins.mappings().set_folder(&repo, &a.id).unwrap();
    let got = d.logins.launch("t1", &deep, None).unwrap();
    assert_eq!(got.resolution.source, SOURCE_FOLDER);
    assert_eq!(got.login, Some(d.logins.login_path(&a.id)));
    d.logins.mappings().set_tab("t1", &b.id).unwrap();
    let got = d.logins.launch("t1", &deep, None).unwrap();
    assert_eq!(got.resolution.source, SOURCE_TAB);
    assert_eq!(got.login, Some(d.logins.login_path(&b.id)));
    assert!(
        d.logins
            .launch("t1", "rel", None)
            .unwrap_err()
            .is(Sentinel::Invalid)
    );
}

#[test]
fn launch_keeps_a_login_and_restores_a_lost_one() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    d.logins.mappings().set_tab("t", &a.id).unwrap();
    let file = d.logins.login_path(&a.id);
    let cwd = d.base.to_string_lossy().into_owned();
    fs::write(&file, "not even json").unwrap();
    d.logins.launch("t", &cwd, None).unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), "not even json");
    fs::remove_dir_all(file.parent().unwrap()).unwrap();
    d.logins.launch("t", &cwd, None).unwrap();
    assert_eq!(fs::read_to_string(&file).unwrap(), "{}");
}

#[test]
fn launch_refuses_a_login_that_is_not_a_file() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    d.logins.mappings().set_tab("t", &a.id).unwrap();
    let file = d.logins.login_path(&a.id);
    fs::remove_file(&file).unwrap();
    fs::create_dir(&file).unwrap();
    let cwd = d.base.to_string_lossy().into_owned();
    assert!(d.logins.launch("t", &cwd, None).is_err());
}

#[test]
fn a_second_server_sees_the_same_bundles() {
    let d = desk();
    let a = d.logins.add("one").unwrap();
    assert_eq!(open(&d.base).state().unwrap().accounts, [a]);
}
