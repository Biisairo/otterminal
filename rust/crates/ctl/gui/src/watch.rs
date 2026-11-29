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
        let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(ev) = res
                && ev
                    .paths
                    .iter()
                    .any(|p| p.file_name().is_some_and(|n| n == SETTINGS_FILE))
            {
                let _ = tx.send(());
            }
        })
        .map_err(|e| e.to_string())?;
        w.watch(home, RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;
        std::thread::spawn(move || {
            while rx.recv().is_ok() {
                while rx.recv_timeout(SETTINGS_DEBOUNCE).is_ok() {}
                on_change();
            }
        });
        Ok(Self { _watcher: w })
    }
}

#[cfg(test)]
#[path = "tests/watch.rs"]
mod tests;
