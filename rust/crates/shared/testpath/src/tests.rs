use super::*;

// 어느 OS 에서나 절대경로여야 한다 (WINDOWS_TEST_PARITY_SRS §2.2).
#[test]
fn abs_is_absolute_on_every_os() {
    for seg in [
        &["work", "repo"][..],
        &["tmp", "repo"],
        &["r"],
        &["home", "u", "work"],
    ] {
        let got = abs(seg);
        assert!(got.is_absolute(), "abs({seg:?}) = {got:?}");
        let clean: PathBuf = got.components().collect();
        assert_eq!(got, clean, "정규형이 아니다");
    }
}

#[test]
fn abs_without_segments_is_root() {
    assert_eq!(abs(&[]), root());
    assert!(root().is_absolute());
}

#[test]
fn abs_joins_segments_in_order() {
    let got = abs(&["a", "b", "c"]);
    assert_eq!(got, root().join("a").join("b").join("c"));
    assert!(got.ends_with(Path::new("a").join("b").join("c")));
}

#[test]
fn abs_is_stable() {
    let (first, second) = (abs(&["x"]), abs(&["x"]));
    assert_eq!(first, second);
}

#[test]
fn json_quote_escapes_backslash_and_html() {
    assert_eq!(json_quote(r"C:\Users"), r#""C:\\Users""#);
    assert_eq!(json_inner(r"C:\Users"), r"C:\\Users");
    assert_eq!(json_quote("<&>"), r#""\u003c\u0026\u003e""#);
}

#[test]
fn strip_verbatim_drops_only_the_verbatim_prefix() {
    for (given, want) in [
        (r"\\?\C:\Users\a", r"C:\Users\a"),
        (r"\\?\UNC\host\share\x", r"\\host\share\x"),
        (r"C:\Users\a", r"C:\Users\a"),
        ("/private/tmp/x", "/private/tmp/x"),
        (r"\\.\pipe\x", r"\\.\pipe\x"),
    ] {
        assert_eq!(strip_verbatim(PathBuf::from(given)), PathBuf::from(want));
    }
}

#[test]
fn real_resolves_existing_and_fails_on_missing() {
    let h = ToolHome::new();
    let got = real(h.path()).unwrap();
    assert!(got.is_absolute() && got.is_dir(), "{got:?}");
    assert!(!got.to_string_lossy().starts_with(r"\\?\"), "{got:?}");
    assert_eq!(real(&got).unwrap(), got);
    assert!(real(h.path().join("nope")).is_err());
}

#[test]
fn errtext_matches_the_os_errors() {
    let missing = std::fs::File::open(ToolHome::new().path().join("nope")).unwrap_err();
    assert_eq!(
        otter_gocompat::oserr::errno_string(missing.raw_os_error().unwrap()),
        errtext::not_found()
    );
    let busy = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let again = std::net::TcpListener::bind(busy.local_addr().unwrap()).unwrap_err();
    assert_eq!(
        otter_gocompat::oserr::errno_string(again.raw_os_error().unwrap()),
        errtext::addr_in_use()
    );
    let port = busy.local_addr().unwrap();
    drop(busy);
    let refused = std::net::TcpStream::connect(port).unwrap_err();
    assert_eq!(
        otter_gocompat::oserr::errno_string(refused.raw_os_error().unwrap()),
        errtext::refused()
    );
}

fn net_bound_port_refuses() -> bool {
    !cfg!(target_os = "macos")
}

#[test]
fn closed_port_refuses_and_stays_taken() {
    const RANGE_START: u16 = 60147;
    let port = closed_port(RANGE_START..=u16::MAX);
    let refused = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap_err();
    assert_eq!(refused.kind(), std::io::ErrorKind::ConnectionRefused);
    if net_bound_port_refuses() {
        assert!(std::net::TcpListener::bind(("127.0.0.1", port)).is_err());
        assert_ne!(closed_port(RANGE_START..=u16::MAX), port);
    }
}

#[test]
fn set_mtime_works_on_files_and_dirs() {
    let h = ToolHome::new();
    let dir = h.path().join("d");
    std::fs::create_dir(&dir).unwrap();
    let file = dir.join("f");
    std::fs::write(&file, "x").unwrap();
    let t = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_700_000_000);
    for p in [&file, &dir] {
        set_mtime(p, t).unwrap();
        assert_eq!(
            std::fs::metadata(p).unwrap().modified().unwrap(),
            t,
            "{p:?}"
        );
    }
}

#[test]
fn tool_home_is_removed_on_drop() {
    let h = ToolHome::new();
    let p = h.path().to_path_buf();
    assert!(p.is_dir());
    assert_eq!(h.env().0, ENV_TOOL_HOME_NAME);
    drop(h);
    assert!(!p.exists());
}

const ENV_TOOL_HOME_NAME: &str = "OTTERMINAL_TOOL_HOME";
