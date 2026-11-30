//! `settings.json` 감시 (FR-GUI-74). 주기 폴링 없이 파일 사건으로 받는다.

use std::path::Path;
use std::sync::mpsc;
use std::time::Duration;

use notify::{RecursiveMode, Watcher};

use crate::settings::SETTINGS_FILE;

/// 연속 쓰기를 한 번으로 묶는 대기다. 원자 쓰기(임시 파일 → 이름 바꾸기)가 사건 여럿을 낸다.
pub const SETTINGS_DEBOUNCE: Duration = Duration::from_millis(150);

pub struct SettingsWatch {
    _watcher: notify::RecommendedWatcher,
}

impl SettingsWatch {
    /// 홈 디렉터리를 감시한다. 파일을 직접 감시하지 않는다 — 원자 쓰기가 파일을 바꿔치기하기 때문이다.
    pub fn start(home: &Path, on_change: Box<dyn Fn() + Send>) -> Result<Self, String> {
        if !home.is_dir() {
            return Err(format!("{} 은 디렉터리가 아닙니다", home.display()));
        }
        let (tx, rx) = mpsc::channel::<()>();
        let dir = home.to_path_buf();
        let file = home.join(SETTINGS_FILE);
        let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(ev) = res
                && ev
                    .paths
                    .iter()
                    .any(|p| p.file_name().is_some_and(|n| n == SETTINGS_FILE) || *p == dir)
            {
                let _ = tx.send(());
            }
        })
        .map_err(|e| e.to_string())?;
        w.watch(home, RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;
        // kqueue 백엔드(기능 통합으로 fswatch 가 켠 `macos_kqueue`)는 디렉터리 경로로만 알린다 — 디렉터리 사건도 받고,
        // 파일의 (수정 시각, 크기)가 실제로 바뀌었을 때만 알린다. 다른 파일의 변화로는 울리지 않는다.
        let mut last = stamp(&file);
        std::thread::spawn(move || {
            while rx.recv().is_ok() {
                while rx.recv_timeout(SETTINGS_DEBOUNCE).is_ok() {}
                let now = stamp(&file);
                if now != last {
                    last = now;
                    on_change();
                }
            }
        });
        Ok(Self { _watcher: w })
    }
}

fn stamp(p: &Path) -> Option<(std::time::SystemTime, u64)> {
    let m = std::fs::metadata(p).ok()?;
    Some((m.modified().ok()?, m.len()))
}

#[cfg(test)]
#[path = "tests/watch.rs"]
mod tests;
