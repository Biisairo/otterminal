use super::*;
use std::fs;

fn p(s: &str) -> PathBuf {
    PathBuf::from(s)
}

#[test]
fn auto_check_follows_setting_and_kill_switch() {
    assert!(auto_check(true, ""));
    assert!(!auto_check(false, ""));
    assert!(!auto_check(true, "1"));
}

#[test]
fn app_target_by_install_form() {
    let mac = p("/Applications/Otterminal.app/Contents/MacOS/otterminal");
    assert_eq!(
        app_target(Os::MacOs, &mac, "v2.0.0", None),
        Some(p("/Applications/Otterminal.app"))
    );
    assert_eq!(
        app_target(Os::MacOs, &p("/usr/local/bin/otterminal"), "v2.0.0", None),
        None
    );
    let img = p("/home/u/Apps/Otterminal-linux-x86_64.AppImage");
    let run = p("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    assert_eq!(
        app_target(Os::Linux, &run, "v2.0.0", Some(&img)),
        Some(img.clone())
    );
    assert_eq!(app_target(Os::Linux, &run, "v2.0.0", None), None);
    let exe = p("C:\\Tools\\Otterminal-windows-amd64.exe");
    assert_eq!(
        app_target(Os::Windows, &exe, "v2.0.0", None),
        Some(exe.clone())
    );
    assert_eq!(
        app_target(Os::Windows, &p("C:\\Tools\\otterminal"), "v2.0.0", None),
        None
    );
}

#[test]
fn dev_or_target_builds_are_never_replaced() {
    let mac = p("/Applications/Otterminal.app/Contents/MacOS/otterminal");
    assert_eq!(app_target(Os::MacOs, &mac, "dev", None), None);
    assert_eq!(app_target(Os::MacOs, &mac, "", None), None);
    let dev = p("/src/otterminal/rust/target/release/Otterminal.app/Contents/MacOS/otterminal");
    assert_eq!(app_target(Os::MacOs, &dev, "v2.0.0", None), None);
    let win = p("C:\\src\\rust\\target\\release\\otterminal.exe");
    assert_eq!(app_target(Os::Windows, &win, "v2.0.0", None), None);
}

#[test]
fn asset_names_follow_release_table() {
    assert_eq!(
        asset_name(Os::MacOs, "aarch64"),
        Some("Otterminal-darwin-universal.app.zip")
    );
    assert_eq!(
        asset_name(Os::MacOs, "x86_64"),
        Some("Otterminal-darwin-universal.app.zip")
    );
    assert_eq!(
        asset_name(Os::Linux, "x86_64"),
        Some("Otterminal-linux-x86_64.AppImage")
    );
    assert_eq!(
        asset_name(Os::Linux, "aarch64"),
        Some("Otterminal-linux-aarch64.AppImage")
    );
    assert_eq!(
        asset_name(Os::Windows, "x86_64"),
        Some("Otterminal-windows-amd64.exe")
    );
    assert_eq!(asset_name(Os::Windows, "aarch64"), None);
    assert_eq!(asset_name(Os::Linux, "riscv64"), None);
}

#[test]
fn only_the_exact_release_asset_url_is_allowed() {
    let ok = "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS";
    assert_eq!(expected_url("v2.1.0", "SHA256SUMS"), ok);
    assert!(allowed_url(ok, "v2.1.0", "SHA256SUMS"));
    for bad in [
        "http://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://github.com/other/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.0.0/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/../../x/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS?x=1",
        "https://github.com:444/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://u@github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "",
    ] {
        assert!(!allowed_url(bad, "v2.1.0", "SHA256SUMS"), "{bad}");
    }
    assert!(!allowed_url(ok, "v2.1.0", "Otterminal-windows-amd64.exe"));
    assert!(!allowed_url(
        "https://github.com/Biisairo/otterminal/releases/download//SHA256SUMS",
        "",
        "SHA256SUMS"
    ));
}

#[test]
fn sums_entry_reads_the_named_line() {
    let sums = "ABCDEF  Otterminal-windows-amd64.exe\n0123  *Otterminal-linux-x86_64.AppImage\n";
    assert_eq!(
        sums_entry(sums, "Otterminal-windows-amd64.exe").as_deref(),
        Some("abcdef")
    );
    assert_eq!(
        sums_entry(sums, "Otterminal-linux-x86_64.AppImage").as_deref(),
        Some("0123")
    );
    assert_eq!(sums_entry(sums, "없음"), None);
    assert_eq!(sums_entry(sums, "Otterminal-windows"), None);
}

#[test]
fn verify_accepts_match_and_removes_file_on_mismatch() {
    let d = tempfile::tempdir().unwrap();
    let f = d.path().join("a");
    fs::write(&f, b"hello").unwrap();
    let good = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
    assert_eq!(sha256_file(&f).unwrap(), good);
    let sums = format!("{good}  a\n");
    assert!(verify(&f, &sums, "a").is_ok());
    assert!(f.exists());
    assert!(verify(&f, "00  a\n", "a").is_err());
    assert!(!f.exists());
    fs::write(&f, b"hello").unwrap();
    assert!(verify(&f, &sums, "b").is_err());
    assert!(!f.exists());
}

#[test]
fn swap_keeps_one_old_and_replaces() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("app.exe");
    let new = d.path().join("app.exe.download");
    fs::write(&app, b"v1").unwrap();
    fs::write(&new, b"v2").unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(&app).unwrap(), b"v2");
    assert_eq!(fs::read(old_path(&app)).unwrap(), b"v1");
    assert!(!new.exists());
    fs::write(&new, b"v3").unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(&app).unwrap(), b"v3");
    assert_eq!(fs::read(old_path(&app)).unwrap(), b"v2");
}

#[test]
fn swap_rolls_back_when_new_is_missing() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("app.exe");
    fs::write(&app, b"v1").unwrap();
    assert!(swap(&app, &d.path().join("none")).is_err());
    assert_eq!(fs::read(&app).unwrap(), b"v1");
    assert!(!old_path(&app).exists());
}

#[test]
fn swap_works_on_app_folders() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("Otterminal.app");
    let new = d.path().join("stage").join("Otterminal.app");
    fs::create_dir_all(app.join("Contents")).unwrap();
    fs::write(app.join("Contents/v"), b"1").unwrap();
    fs::create_dir_all(new.join("Contents")).unwrap();
    fs::write(new.join("Contents/v"), b"2").unwrap();
    fs::create_dir_all(old_path(&app)).unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(app.join("Contents/v")).unwrap(), b"2");
    assert_eq!(fs::read(old_path(&app).join("Contents/v")).unwrap(), b"1");
}

#[test]
fn elevated_swap_is_a_command_not_a_run() {
    let app = p("/Applications/Otterminal.app");
    let new = p("/tmp/x/Otterminal.app");
    match swap_elevation(Os::MacOs, &app, &new, Some("ab")) {
        Elevation::Spawn { program, args } => {
            assert_eq!(program, "osascript");
            assert!(args[1].contains("with administrator privileges"));
            assert!(args[1].contains("Otterminal.app.old"));
        }
        e => panic!("{e:?}"),
    }
    match swap_elevation(Os::Linux, &p("/opt/a.AppImage"), &p("/tmp/a"), Some("ab12")) {
        Elevation::Spawn { program, args } => {
            assert_eq!(program, "pkexec");
            assert_eq!(args[0], "/bin/sh");
            assert!(args[2].contains("chmod 755"));
            assert!(
                args[2].starts_with("printf '%s\\n' 'ab12  /tmp/a' | sha256sum -c --status - && ")
            );
        }
        e => panic!("{e:?}"),
    }
    match swap_elevation(
        Os::Windows,
        &p("C:\\P Q\\a.exe"),
        &p("C:\\T\\a.exe"),
        Some("ab12"),
    ) {
        Elevation::Runas { file, params } => {
            assert_eq!(file, "powershell.exe");
            assert!(params.contains("'C:\\P Q\\a.exe.old'"));
            assert!(params.contains("-ne 'ab12') { exit 1 }"));
        }
        e => panic!("{e:?}"),
    }
}

#[test]
fn verdict_compares_versions() {
    assert_eq!(verdict("v2.0.0", "v2.1.0"), Verdict::Newer);
    assert_eq!(verdict("v2.1.0", "v2.1.0"), Verdict::Latest);
    assert_eq!(verdict("v2.2.0", "v2.1.0"), Verdict::Latest);
    assert_eq!(verdict("dev", "v2.1.0"), Verdict::Dev);
}

#[test]
fn mismatch_check_only_where_file_hash_is_comparable() {
    assert!(mismatch_applies(Os::Linux));
    assert!(mismatch_applies(Os::Windows));
    assert!(!mismatch_applies(Os::MacOs));
}

fn rel(tag: &str) -> Release {
    Release {
        tag: tag.into(),
        link: "https://example/rel".into(),
        assets: Vec::new(),
    }
}

#[test]
fn view_status_keys() {
    let mut v = UpdateView::default();
    assert_eq!(v.status(), None);
    v.begin(Busy::Checking);
    assert_eq!(v.status().map(|s| s.key), Some("update.checking"));
    assert!(!v.can_check() && !v.can_reinstall());
    v.checked(Ok(Checked {
        release: rel("v2.1.0"),
        verdict: Verdict::Newer,
        mismatch: false,
    }));
    let s = v.status().unwrap();
    assert_eq!((s.key, s.version.as_str()), ("update.newer", "v2.1.0"));
    assert!(v.can_install() && v.can_check());
    v.checked(Ok(Checked {
        release: rel("v2.1.0"),
        verdict: Verdict::Latest,
        mismatch: true,
    }));
    assert_eq!(v.status().map(|s| s.key), Some("update.mismatch"));
    assert!(!v.can_install());
    v.checked(Ok(Checked {
        release: rel("v2.1.0"),
        verdict: Verdict::Latest,
        mismatch: false,
    }));
    assert_eq!(v.status().map(|s| s.key), Some("update.latest"));
    v.checked(Ok(Checked {
        release: rel("v2.1.0"),
        verdict: Verdict::Dev,
        mismatch: false,
    }));
    assert_eq!(v.status().map(|s| s.key), Some("update.dev"));
    v.checked(Err("x".into()));
    let s = v.status().unwrap();
    assert_eq!((s.key, s.detail.as_str()), ("update.check_failed", "x"));
}

#[test]
fn reinstall_skips_version_and_installed_sets_banner() {
    let mut v = UpdateView::default();
    assert!(v.can_reinstall());
    v.begin(Busy::Installing);
    assert_eq!(v.status().map(|s| s.key), Some("update.installing"));
    v.finished(Finish::Installed("v2.1.0".into()));
    assert_eq!(v.installed.as_deref(), Some("v2.1.0"));
    assert_eq!(v.status(), None);
    v.finished(Finish::Cancelled);
    assert_eq!(v.status().map(|s| s.key), Some("update.cancelled"));
    v.finished(Finish::Failed("e".into()));
    assert_eq!(v.status().map(|s| s.key), Some("update.failed"));
}

#[test]
fn banner_restart_label_follows_server() {
    assert_eq!(banner_action_key(true), "launcher.restart");
    assert_eq!(banner_action_key(false), "launcher.start");
}
