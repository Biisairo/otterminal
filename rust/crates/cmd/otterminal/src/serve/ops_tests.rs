use super::*;

fn host(os: OsKind, exe: &Path) -> Host {
    Host {
        os,
        arch: "x86_64",
        exe: exe.to_path_buf(),
        appimage: None,
    }
}

fn ops(h: Host) -> Ops {
    Ops::new("/h", h, StopCell::default())
}

#[test]
fn install_refusals_say_why() {
    let d = tempfile::tempdir().unwrap();
    let exe = d.path().join("otterminal");
    assert_eq!(ops(host(OsKind::Linux, &exe)).install_refusal(), None);
    let build = Path::new("/src/rust/target/debug/otterminal");
    assert_eq!(
        ops(host(OsKind::Linux, build)).install_refusal(),
        Some("build_dir")
    );
    let copy = Path::new("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    assert_eq!(
        ops(host(OsKind::Linux, copy)).install_refusal(),
        Some("appimage_unknown")
    );
    let odd = Host {
        arch: "riscv64",
        ..host(OsKind::Linux, &exe)
    };
    assert_eq!(ops(odd).install_refusal(), Some("no_asset"));
    let gone = d.path().join("none").join("otterminal");
    assert_eq!(
        ops(host(OsKind::Linux, &gone)).install_refusal(),
        Some("not_writable")
    );
}

#[test]
fn restart_refusals_follow_the_supervisor() {
    for (s, want) in [
        (Supervision::None, None),
        (Supervision::Restarts, None),
        (Supervision::KillsDaemon, Some("kills_daemon")),
        (Supervision::Unknown, Some("supervisor_unknown")),
    ] {
        let o = ops(host(OsKind::Linux, Path::new("/x/otterminal"))).supervised(s);
        assert_eq!(o.restart_refusal(), want, "{s:?}");
    }
}

#[test]
fn supervised_restart_only_stops_this_server() {
    let stop = StopCell::default();
    let token = CancellationToken::new();
    let o = Ops::new(
        "/h",
        host(OsKind::Linux, Path::new("/none/otterminal")),
        stop.clone(),
    )
    .supervised(Supervision::Restarts);
    assert!(o.restart().is_err());
    stop.set(token.clone()).unwrap();
    assert_eq!(o.restart(), Ok(()));
    assert!(token.is_cancelled());
}

#[test]
fn failed_relaunch_leaves_this_server_running() {
    let d = tempfile::tempdir().unwrap();
    let stop = StopCell::default();
    let token = CancellationToken::new();
    stop.set(token.clone()).unwrap();
    let o = Ops::new(
        d.path().to_str().unwrap(),
        host(OsKind::Linux, &d.path().join("none")),
        stop,
    )
    .supervised(Supervision::None);
    assert!(o.restart_ready().is_err());
    assert!(o.restart().is_err());
    assert!(!token.is_cancelled());
}

#[test]
fn appimage_restarts_from_its_file() {
    let img = PathBuf::from("/home/u/Otterminal.AppImage");
    let o = ops(Host {
        appimage: Some(img.clone()),
        ..host(
            OsKind::Linux,
            Path::new("/home/u/.local/share/otterminal/app/v2.0.0/otterminal"),
        )
    });
    assert_eq!(o.program(), img);
}
