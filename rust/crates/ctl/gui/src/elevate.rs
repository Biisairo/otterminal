//! 관리자 권한 실행 명령 (FR-GUI-60~65).

use crate::entry::Os;
use crate::quote::{command_line, quote_one};

const OSASCRIPT: &str = "osascript";
const PKEXEC: &str = "pkexec";
const SUDO: &str = "sudo";
/// osascript 의 "사용자가 취소함" 오류 번호다.
const MAC_CANCELLED: &str = "(-128)";
/// pkexec 의 "인증 창을 닫음" 종료 코드다.
const PKEXEC_DISMISSED: i32 = 126;
const HOLD_FLAG: &str = "--hold";

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Elevation {
    /// 보통 프로세스로 띄우면 OS 가 암호 창을 띄운다.
    Spawn { program: String, args: Vec<String> },
    /// Windows `ShellExecuteExW` 의 `runas` 다.
    Runas { file: String, params: String },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Installer {
    Uid(u32),
    Sid(String),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Exited(i32),
    Cancelled,
}

pub fn elevate(os: Os, exe: &str, args: &[String]) -> Elevation {
    match os {
        Os::MacOs => Elevation::Spawn {
            program: OSASCRIPT.to_owned(),
            args: vec!["-e".to_owned(), applescript(exe, args)],
        },
        Os::Linux => Elevation::Spawn {
            program: PKEXEC.to_owned(),
            args: std::iter::once(exe.to_owned())
                .chain(args.iter().cloned())
                .collect(),
        },
        Os::Windows => Elevation::Runas {
            file: exe.to_owned(),
            params: windows_params(args),
        },
    }
}

/// `do shell script` 에 넣을 문장이다. 셸 따옴표 뒤에 AppleScript 문자열 규칙으로 한 번 더 감싼다.
pub fn applescript(exe: &str, args: &[String]) -> String {
    let cmd = std::iter::once(exe)
        .chain(args.iter().map(String::as_str))
        .map(|s| quote_one(Os::MacOs, s))
        .collect::<Vec<_>>()
        .join(" ");
    let esc = cmd.replace('\\', "\\\\").replace('"', "\\\"");
    format!("do shell script \"{esc}\" with administrator privileges")
}

fn windows_quote(a: &str) -> String {
    if !a.is_empty() && !a.contains([' ', '\t', '\n', '\x0b', '"']) {
        return a.to_owned();
    }
    let mut out = String::from('"');
    let mut slashes = 0usize;
    for c in a.chars() {
        match c {
            '\\' => slashes += 1,
            '"' => {
                out.push_str(&"\\".repeat(slashes * 2 + 1));
                out.push('"');
                slashes = 0;
            }
            _ => {
                out.push_str(&"\\".repeat(slashes));
                out.push(c);
                slashes = 0;
            }
        }
    }
    out.push_str(&"\\".repeat(slashes * 2));
    out.push('"');
    out
}

/// `CommandLineToArgvW` 가 그대로 되돌리는 인자 줄이다.
pub fn windows_params(args: &[String]) -> String {
    args.iter()
        .map(|a| windows_quote(a))
        .collect::<Vec<_>>()
        .join(" ")
}

/// 설치자 식별 인자다 (OTP_HELPER_PORT_SRS FR-OHP-1·5). Windows 는 결과를 볼 수 있게 창을 붙잡는다.
pub fn installer_args(os: Os, who: &Installer) -> Vec<String> {
    let mut a = match who {
        Installer::Uid(n) => vec!["--for-uid".to_owned(), n.to_string()],
        Installer::Sid(s) => vec!["--for-sid".to_owned(), s.clone()],
    };
    if os == Os::Windows {
        a.push(HOLD_FLAG.to_owned());
    }
    a
}

/// 끝난 결과를 취소와 종료로 가른다. Windows 의 취소(`ERROR_CANCELLED`)는 `None` 으로 넘긴다.
pub fn classify(os: Os, code: Option<i32>, stderr: &str) -> Outcome {
    match (os, code) {
        (Os::MacOs, _) if stderr.contains(MAC_CANCELLED) => Outcome::Cancelled,
        (Os::Linux, Some(PKEXEC_DISMISSED)) => Outcome::Cancelled,
        (_, None) => Outcome::Cancelled,
        (_, Some(c)) => Outcome::Exited(c),
    }
}

/// pkexec 가 없을 때 터미널에 붙여 넣을 명령이다 (FR-GUI-62).
pub fn sudo_hint(exe: &str, args: &[String]) -> String {
    let full: Vec<String> = std::iter::once(exe.to_owned())
        .chain(args.iter().cloned())
        .collect();
    command_line(Os::Linux, SUDO, &full)
}

#[cfg(test)]
#[path = "tests/elevate.rs"]
mod tests;
