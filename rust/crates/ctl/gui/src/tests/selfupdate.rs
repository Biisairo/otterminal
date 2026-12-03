use super::*;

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
        app_target(Os::MacOs, &mac, None),
        Some(p("/Applications/Otterminal.app"))
    );
    assert_eq!(
        app_target(Os::MacOs, &p("/usr/local/bin/otterminal"), None),
        None
    );
    let img = p("/home/u/Apps/Otterminal-linux-x86_64.AppImage");
    let run = p("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    assert_eq!(app_target(Os::Linux, &run, Some(&img)), Some(img.clone()));
    assert_eq!(app_target(Os::Linux, &run, None), None);
    let exe = p("C:\\Tools\\Otterminal-windows-amd64.exe");
    assert_eq!(app_target(Os::Windows, &exe, None), Some(exe.clone()));
    assert_eq!(
        app_target(Os::Windows, &p("C:\\Tools\\otterminal"), None),
        None
    );
}

#[test]
fn target_builds_are_never_replaced_dev_builds_are() {
    let mac = p("/Applications/Otterminal.app/Contents/MacOS/otterminal");
    assert_eq!(
        app_target(Os::MacOs, &mac, None),
        Some(p("/Applications/Otterminal.app"))
    );
    let dev = p("/src/otterminal/rust/target/release/Otterminal.app/Contents/MacOS/otterminal");
    assert_eq!(app_target(Os::MacOs, &dev, None), None);
    let win = p("C:\\src\\rust\\target\\release\\otterminal.exe");
    assert_eq!(app_target(Os::Windows, &win, None), None);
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
fn elevated_swap_is_a_command_not_a_run() {
    let app = p("/Applications/Otterminal.app");
    let new = p("/tmp/x/Otterminal.app");
    match swap_elevation(Os::MacOs, &app, &new, Some("ab")) {
        Elevation::Spawn { program, args } => {
            assert_eq!(program, "osascript");
            assert!(args[1].contains("with administrator privileges"));
            assert!(args[1].contains("Otterminal.app.old"));
            assert_eq!(args[1].matches("rm -rf -- ").count(), 2);
            assert!(args[1].contains("; true; }"));
        }
        e => panic!("{e:?}"),
    }
    match swap_elevation(Os::Linux, &p("/opt/a.AppImage"), &p("/tmp/a"), Some("ab12")) {
        Elevation::Spawn { program, args } => {
            assert_eq!(program, "pkexec");
            assert_eq!(args[0], "/bin/sh");
            assert!(args[2].contains("chmod 755"));
            assert!(
                args[2].ends_with("&& { rm -rf -- /opt/a.AppImage.old; true; }"),
                "{}",
                args[2]
            );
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
            assert_eq!(params.matches("Remove-Item -LiteralPath").count(), 2);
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
    assert!(v.can_install());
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
