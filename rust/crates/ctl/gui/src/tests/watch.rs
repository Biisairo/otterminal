use super::*;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

/// 앱처럼 원자적으로 쓴다(임시 파일 → 이름 바꾸기). 제자리 쓰기는 kqueue 디렉터리 감시에 사건을 내지 않는다.
fn write_atomic(p: &std::path::Path, body: &str) {
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, body).unwrap();
    std::fs::rename(&tmp, p).unwrap();
}

fn wait_for(cond: impl Fn() -> bool, limit: Duration) -> bool {
    let end = Instant::now() + limit;
    while Instant::now() < end {
        if cond() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    cond()
}

#[test]
fn settings_change_fires_once_per_burst() {
    let d = tempfile::tempdir().unwrap();
    let hits = Arc::new(AtomicUsize::new(0));
    let h = Arc::clone(&hits);
    let _w = SettingsWatch::start(
        d.path(),
        Box::new(move || {
            h.fetch_add(1, Ordering::SeqCst);
        }),
    )
    .unwrap();
    let p = d.path().join(crate::settings::SETTINGS_FILE);
    // 감시가 선 것을 사건으로 확인한다 — macOS FSEvents 는 스트림이 서기 전의 변경을 알리지 않고, 바쁜 러너에서는
    // 서는 데 300ms 보다 오래 걸렸다(릴리즈 게이트 macOS). 첫 사건이 올 때까지 탐침을 다시 쓴다. 앞선 시험들이 사건을
    // 쏟아 낸 뒤(워크스페이스 전체 실행)에는 fseventsd 가 밀려 10초도 모자랐다 — 30초까지 본다.
    let armed = (0..100).any(|_| {
        write_atomic(&p, "{}");
        wait_for(|| hits.load(Ordering::SeqCst) >= 1, SETTINGS_DEBOUNCE * 2)
    });
    assert!(armed, "감시가 서지 않았다");
    std::thread::sleep(SETTINGS_DEBOUNCE * 4);
    let base = hits.load(Ordering::SeqCst);
    for i in 0..5 {
        write_atomic(&p, &format!("{{\"themeName\":\"{i}\"}}"));
    }
    assert!(wait_for(
        || hits.load(Ordering::SeqCst) > base,
        Duration::from_secs(30)
    ));
    std::thread::sleep(SETTINGS_DEBOUNCE * 4);
    let n = hits.load(Ordering::SeqCst) - base;
    assert!(n < 5, "묶이지 않았다: {n}");
}

#[test]
fn other_files_do_not_fire() {
    let d = tempfile::tempdir().unwrap();
    let hits = Arc::new(AtomicUsize::new(0));
    let h = Arc::clone(&hits);
    let _w = SettingsWatch::start(
        d.path(),
        Box::new(move || {
            h.fetch_add(1, Ordering::SeqCst);
        }),
    )
    .unwrap();
    std::thread::sleep(Duration::from_millis(300));
    std::fs::write(d.path().join("workspace.json"), b"{}").unwrap();
    std::thread::sleep(Duration::from_secs(1));
    assert_eq!(hits.load(Ordering::SeqCst), 0);
}

#[test]
fn missing_home_is_an_error() {
    let d = tempfile::tempdir().unwrap();
    assert!(SettingsWatch::start(&d.path().join("none"), Box::new(|| {})).is_err());
}
