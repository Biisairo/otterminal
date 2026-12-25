//! GUI 를 띄울 수 있는가 (GUI_APP_SRS FR-GUI-10~12).

use otter_shared_platform::OsKind;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Os {
    Linux,
    MacOs,
    Windows,
}

impl Os {
    pub const fn current() -> Os {
        if cfg!(target_os = "macos") {
            Os::MacOs
        } else if cfg!(windows) {
            Os::Windows
        } else {
            Os::Linux
        }
    }
}

impl From<Os> for OsKind {
    fn from(os: Os) -> OsKind {
        match os {
            Os::Linux => OsKind::Linux,
            Os::MacOs => OsKind::Darwin,
            Os::Windows => OsKind::Windows,
        }
    }
}

const LINUX_DISPLAY_VARS: [&str; 2] = ["WAYLAND_DISPLAY", "DISPLAY"];
const SSH_VARS: [&str; 2] = ["SSH_CONNECTION", "SSH_TTY"];

/// 화면 세션이 있는가다 (FR-GUI-11). 환경은 인자로 받는다.
pub fn has_display(os: Os, env: &dyn Fn(&str) -> Option<String>) -> bool {
    let set = |k: &str| env(k).is_some_and(|v| !v.is_empty());
    match os {
        Os::Linux => LINUX_DISPLAY_VARS.iter().any(|k| set(k)),
        Os::MacOs => !SSH_VARS.iter().any(|k| set(k)),
        Os::Windows => true,
    }
}

/// 인자 없이 실행했고 화면이 있으면 GUI 를 연다 (FR-GUI-10·12). args 는 프로그램 이름을 뺀 인자다.
pub fn opens_gui(args: &[String], display: bool) -> bool {
    args.is_empty() && display
}

const ERR_NO_DISPLAY: &str =
    "디스플레이가 없어 GUI 를 띄울 수 없습니다 — 액션을 직접 쓰세요: otterminal <action>";

/// `otterminal gui` 의 GUI 판 몸통이다 (FR-GUI-13).
pub fn launch_with(display: bool, run: &dyn Fn() -> i32, stderr: &mut dyn std::io::Write) -> i32 {
    if !display {
        let _ = writeln!(stderr, "{ERR_NO_DISPLAY}");
        return 1;
    }
    run()
}

/// 프로세스 환경이다. [`has_display`] 에 넘긴다.
pub fn process_env(k: &str) -> Option<String> {
    std::env::var(k).ok()
}

#[cfg(test)]
#[path = "tests/entry.rs"]
mod tests;
