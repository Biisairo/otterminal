//! Go 기준선 `otterminal/internal/shared/testpath` 의 Rust 포팅. RUST_PORT_SRS 참고.
//!
//! 테스트가 OS 마다 달라지는 전제를 분기 없이 다루게 한다 (WINDOWS_TEST_PARITY_SRS
//! FR-WTP-10·11). 제품 코드는 이 crate 를 쓰지 않는다. dev-dependencies 로만 넣는다.
//!
//! Go 판은 `os.Setenv` 로 테스트 바이너리 전체의 환경을 바꿨다(`PinShell`·`IsolateToolHome`).
//! Rust 2024 에서 환경 변경은 `unsafe` 이므로, 여기서는 띄울 자식 프로세스에 넘길 값을
//! 돌려주고 부르는 쪽이 `Command::env` 로 심는다.

mod caps;
pub mod errtext;
mod fstime;
mod net;
mod shell;
mod toolhome;

pub use caps::{
    colon_names, daemon_handover, foreground_groups, graceful_terminate, home_env, perm_checked,
    posix_shell, symlinks,
};
pub use fstime::set_mtime;
pub use net::closed_port;
pub use shell::{pinned_shell, shells};
pub use toolhome::ToolHome;

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

/// 이 호스트에서 절대경로가 시작하는 자리다. POSIX `/`, Windows 현재 볼륨의 `C:\`.
fn volume_root() -> &'static Path {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        let sep = PathBuf::from(std::path::MAIN_SEPARATOR_STR);
        std::path::absolute(&sep).unwrap_or(sep)
    })
}

/// 조각들을 이어 OS 형태의 절대경로를 만든다. 실재하지 않아도 된다.
pub fn abs(seg: &[&str]) -> PathBuf {
    let mut p = volume_root().to_path_buf();
    for s in seg {
        p.push(s);
    }
    p
}

/// 유닉스 소켓 경로 상한(104바이트) 안에 드는 짧은 임시 폴더의 부모다. macOS 의
/// `temp_dir()` 은 길어서 유닉스는 `/tmp` 을, Windows 는 `temp_dir()` 을 쓴다.
pub fn short_tmp() -> PathBuf {
    const UNIX_SHORT_TMP: &str = "/tmp";
    if cfg!(windows) {
        std::env::temp_dir()
    } else {
        PathBuf::from(UNIX_SHORT_TMP)
    }
}

/// 심볼릭 링크와 Windows 의 8.3 짧은 이름(`RUNNER~1`)을 푼 물리 경로다. git 은 경로를 이
/// 꼴로 답한다. Windows 의 `\\?\` 접두사는 뗀다 — git 이 그 꼴을 받지 못한다.
pub fn real(p: impl AsRef<Path>) -> std::io::Result<PathBuf> {
    std::fs::canonicalize(p).map(strip_verbatim)
}

/// `\\?\C:\x` → `C:\x`, `\\?\UNC\h\s` → `\\h\s`. 접두사가 없으면 그대로다.
fn strip_verbatim(p: PathBuf) -> PathBuf {
    const VERBATIM_UNC: &str = r"\\?\UNC\";
    const VERBATIM: &str = r"\\?\";
    const UNC: &str = r"\\";
    let Some(s) = p.to_str() else { return p };
    if let Some(rest) = s.strip_prefix(VERBATIM_UNC) {
        return PathBuf::from(format!("{UNC}{rest}"));
    }
    match s.strip_prefix(VERBATIM) {
        Some(rest) => PathBuf::from(rest),
        None => p,
    }
}

/// 볼륨 루트 자신이다.
pub fn root() -> PathBuf {
    volume_root().to_path_buf()
}

/// 값을 JSON 문자열 리터럴로 만든다 — 바깥 따옴표까지 포함한다 (FR-WTP-20).
pub fn json_quote(s: &str) -> String {
    let mut out = Vec::new();
    otter_gocompat::json::append_string(&mut out, s.as_bytes(), true);
    String::from_utf8_lossy(&out).into_owned()
}

/// 값이 JSON 안에 적혔을 때의 모습이다 — 바깥 따옴표는 뺀다.
pub fn json_inner(s: &str) -> String {
    let q = json_quote(s);
    q[1..q.len() - 1].to_owned()
}

#[cfg(test)]
mod tests;
