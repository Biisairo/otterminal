//! 명령 미리보기의 따옴표 (FR-GUI-23).

use crate::entry::Os;

fn safe(c: char) -> bool {
    c.is_ascii_alphanumeric() || "_./=:@%+,-".contains(c)
}

/// 인자 하나를 셸에 붙여 넣어도 그대로 읽히게 감싼다. unix 는 POSIX 셸, Windows 는 PowerShell 이다.
pub fn quote_one(os: Os, s: &str) -> String {
    if !s.is_empty() && s.chars().all(safe) {
        return s.to_owned();
    }
    match os {
        Os::Windows => format!("'{}'", s.replace('\'', "''")),
        Os::Linux | Os::MacOs => format!("'{}'", s.replace('\'', r"'\''")),
    }
}

/// 프로그램과 인자를 한 줄로 잇는다. PowerShell 은 따옴표로 감싼 프로그램 앞에 `&` 가 있어야 실행한다.
pub fn command_line(os: Os, prog: &str, args: &[String]) -> String {
    let p = quote_one(os, prog);
    let head = if os == Os::Windows && p.starts_with('\'') {
        format!("& {p}")
    } else {
        p
    };
    std::iter::once(head)
        .chain(args.iter().map(|a| quote_one(os, a)))
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
#[path = "tests/quote.rs"]
mod tests;
