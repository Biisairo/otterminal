use super::*;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{Duration, Instant};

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
    std::thread::sleep(Duration::from_millis(300));
    let p = d.path().join(crate::settings::SETTINGS_FILE);
    for i in 0..5 {
        std::fs::write(&p, format!("{{\"themeName\":\"{i}\"}}")).unwrap();
    }
    assert!(wait_for(
        || hits.load(Ordering::SeqCst) >= 1,
        Duration::from_secs(10)
    ));
    std::thread::sleep(SETTINGS_DEBOUNCE * 4);
    let n = hits.load(Ordering::SeqCst);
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
