//! update_test.go — `otterminal update --check` 는 사람이 직접 묻는 자리다 (FR-UPD-17).

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

use std::path::{Path, PathBuf};

use super::args;
use crate::update::{
    Host, Refusal, UpdateOpts, cli_asset, cli_target, parse_update, run_update_with, wants_install,
};

/// 어느 요청에나 tag 를 최신으로 답하고, 받은 요청 수를 센다.
fn release_server(tag: &str) -> (String, Arc<AtomicUsize>) {
    let ln = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/latest", ln.local_addr().unwrap());
    let hits = Arc::new(AtomicUsize::new(0));
    let seen = Arc::clone(&hits);
    let body = format!(r#"{{"tag_name":"{tag}","html_url":"https://example/rel/{tag}"}}"#);
    std::thread::spawn(move || {
        for conn in ln.incoming() {
            let Ok(mut conn) = conn else { return };
            seen.fetch_add(1, Ordering::SeqCst);
            let mut r = BufReader::new(conn.try_clone().unwrap());
            let mut line = String::new();
            while r.read_line(&mut line).is_ok_and(|n| n > 0) && line != "\r\n" {
                line.clear();
            }
            let _ = write!(
                conn,
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
        }
    });
    (url, hits)
}

fn host(exe: &Path) -> Host {
    Host {
        os: "linux".into(),
        arch: "x86_64".into(),
        exe: exe.to_path_buf(),
        appimage: false,
    }
}

fn run(o: &UpdateOpts, cur: &str) -> (i32, String, String) {
    run_on(
        o,
        cur,
        &host(Path::new("/home/u/.otterminal/bin/otterminal")),
    )
}

fn run_on(o: &UpdateOpts, cur: &str, h: &Host) -> (i32, String, String) {
    let (mut out, mut err) = (Vec::new(), Vec::new());
    let code = run_update_with(o, cur, h, &mut out, &mut err);
    (
        code,
        String::from_utf8(out).unwrap(),
        String::from_utf8(err).unwrap(),
    )
}

fn check(endpoint: String) -> UpdateOpts {
    let mut o = parse_update(&args(&["--check"])).unwrap();
    o.endpoint = endpoint;
    o
}

#[test]
fn check_reports_newer() {
    let (url, _) = release_server("v9.9.9");
    let (code, out, err) = run(&check(url), "v1.0.0");
    assert_eq!(code, 0, "{err}");
    assert_eq!(
        out,
        "지금 판: v1.0.0\n최신 판: v9.9.9\n\n새 판이 있습니다.\n  https://example/rel/v9.9.9\n  내려받은 뒤 otterminal stop --all 하고 바꿔 넣으세요.\n  바꾸기 전에: otterminal backup --out <파일.zip>\n"
    );
}

#[test]
fn check_says_up_to_date() {
    let (url, _) = release_server("v1.0.0");
    let (code, out, err) = run(&check(url), "v1.0.0");
    assert_eq!(code, 0, "{err}");
    assert!(out.ends_with("\n최신입니다.\n"), "{out}");
}

// 개발 빌드는 견줄 기준이 없다 — "뒤졌다" 로 말하면 거짓이다.
#[test]
fn check_dev_build() {
    let (url, _) = release_server("v1.0.0");
    let (code, out, _) = run(&check(url), "dev");
    assert_eq!(code, 0);
    assert_eq!(
        out,
        "지금 판: dev\n최신 판: v1.0.0\n\n개발 빌드입니다 — 릴리스 판과 견줄 기준이 없습니다.\n최신 릴리스: https://example/rel/v1.0.0\n바꾸려면: otterminal update --install\n"
    );
}

// `--check` 없이는 밖으로 나가지 않는다.
#[test]
fn without_check_does_not_fetch() {
    let (url, hits) = release_server("v9.9.9");
    let mut o = parse_update(&[]).unwrap();
    o.endpoint = url;
    let (code, out, _) = run(&o, "v1.0.0");
    assert_eq!(code, 0);
    assert_eq!(hits.load(Ordering::SeqCst), 0, "--check 없이 나갔다");
    assert!(out.contains("--check"), "{out}");
}

// 그물이 끊기면 실패로 끝나되 조용하다.
#[test]
fn check_network_failure() {
    let port = super::fake_http::dead_port();
    let (code, out, err) = run(&check(format!("http://127.0.0.1:{port}/nope")), "v1.0.0");
    assert_eq!(code, 1);
    assert!(out.is_empty());
    assert!(
        err.starts_with("최신 판을 확인하지 못했습니다: Get \"http://127.0.0.1:"),
        "{err}"
    );
}

fn install(endpoint: String) -> UpdateOpts {
    let mut o = parse_update(&args(&["--install"])).unwrap();
    o.endpoint = endpoint;
    o
}

#[test]
fn parse_install_flag() {
    let o = parse_update(&args(&["--install"])).unwrap();
    assert!(o.install && !o.check);
}

#[test]
fn wants_install_for_dev_or_older() {
    for (cur, latest, want) in [
        ("dev", "v2.0.1", true),
        ("", "v2.0.1", true),
        ("v2.0.0", "v2.0.1", true),
        ("v2.0.1", "v2.0.1", false),
        ("v2.1.0", "v2.0.1", false),
    ] {
        assert_eq!(wants_install(cur, latest), want, "{cur} {latest}");
    }
}

#[test]
fn install_up_to_date_does_not_download() {
    let (url, hits) = release_server("v1.0.0");
    let (code, out, err) = run(&install(url), "v1.0.0");
    assert_eq!(code, 0, "{err}");
    assert!(out.ends_with("\n최신입니다.\n"), "{out}");
    assert_eq!(hits.load(Ordering::SeqCst), 1);
}

#[test]
fn cli_target_by_install_form() {
    let p = PathBuf::from;
    let bin = p("/Users/u/.otterminal/bin/otterminal");
    assert_eq!(cli_target("macos", &bin, false), Ok(bin.clone()));
    let lin = p("/home/u/.otterminal/bin/otterminal");
    assert_eq!(cli_target("linux", &lin, false), Ok(lin.clone()));
    assert_eq!(cli_target("linux", &lin, true), Err(Refusal::AppImage));
    let exe = p("C:\\Tools\\Otterminal.exe");
    assert_eq!(cli_target("windows", &exe, false), Ok(exe.clone()));
    assert_eq!(
        cli_target("macos", &p("/src/o/rust/target/debug/otterminal"), false),
        Err(Refusal::BuildDir)
    );
    assert_eq!(
        cli_target(
            "windows",
            &p("C:\\src\\rust\\target\\debug\\otterminal.exe"),
            false
        ),
        Err(Refusal::BuildDir)
    );
    assert_eq!(
        cli_target(
            "macos",
            &p("/Applications/Otterminal.app/Contents/MacOS/otterminal"),
            false
        ),
        Err(Refusal::AppBundle)
    );
}

#[test]
fn cli_asset_follows_release_table() {
    assert_eq!(
        cli_asset("macos", "aarch64"),
        Some("Otterminal-darwin-universal.app.zip")
    );
    assert_eq!(
        cli_asset("macos", "x86_64"),
        Some("Otterminal-darwin-universal.app.zip")
    );
    assert_eq!(cli_asset("linux", "x86_64"), Some("otterminal-linux-amd64"));
    assert_eq!(
        cli_asset("linux", "aarch64"),
        Some("otterminal-linux-arm64")
    );
    assert_eq!(
        cli_asset("windows", "x86_64"),
        Some("Otterminal-windows-amd64.exe")
    );
    assert_eq!(cli_asset("windows", "aarch64"), None);
    assert_eq!(cli_asset("linux", "riscv64"), None);
    assert_eq!(cli_asset("freebsd", "x86_64"), None);
}

#[test]
fn install_refuses_build_dir_without_download() {
    let (url, hits) = release_server("v9.9.9");
    let h = host(Path::new("/src/o/rust/target/debug/otterminal"));
    let (code, _, err) = run_on(&install(url), "dev", &h);
    assert_eq!(code, 1);
    assert!(err.contains("target"), "{err}");
    assert_eq!(hits.load(Ordering::SeqCst), 1);
}

#[cfg(unix)]
#[test]
fn install_refuses_unwritable_dir_and_keeps_file() {
    use std::os::unix::fs::PermissionsExt;
    let d = tempfile::tempdir().unwrap();
    let exe = d.path().join("otterminal");
    std::fs::write(&exe, b"old").unwrap();
    std::fs::set_permissions(d.path(), std::fs::Permissions::from_mode(0o555)).unwrap();
    let (url, hits) = release_server("v9.9.9");
    let (code, _, err) = run_on(&install(url), "dev", &host(&exe));
    std::fs::set_permissions(d.path(), std::fs::Permissions::from_mode(0o755)).unwrap();
    assert_eq!(code, 1);
    assert!(err.contains("쓸 수 없습니다"), "{err}");
    assert_eq!(std::fs::read(&exe).unwrap(), b"old");
    assert_eq!(hits.load(Ordering::SeqCst), 1);
}

#[cfg(target_os = "macos")]
#[test]
fn app_zip_yields_its_binary() {
    use crate::update::{app_binary, extract_zip};
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("src").join("Otterminal.app");
    let bin = app.join("Contents").join("MacOS");
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::write(bin.join("otterminal"), b"new").unwrap();
    let zip = d.path().join("a.zip");
    let st = std::process::Command::new("ditto")
        .args(["-c", "-k", "--keepParent"])
        .arg(&app)
        .arg(&zip)
        .status()
        .unwrap();
    assert!(st.success());
    let out = d.path().join("out");
    extract_zip(&zip, &out).unwrap();
    let got = app_binary(&out).unwrap();
    assert_eq!(std::fs::read(got).unwrap(), b"new");
    let empty = d.path().join("empty");
    std::fs::create_dir_all(&empty).unwrap();
    assert!(app_binary(&empty).is_err());
    std::fs::create_dir_all(empty.join("A.app")).unwrap();
    std::fs::create_dir_all(empty.join("B.app")).unwrap();
    assert!(app_binary(&empty).is_err());
}
