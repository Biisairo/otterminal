//! OS 마다 갈리는 규칙 (FR-ELR-55·56·57).

/// macOS 는 대소문자를 가리지 않고, 디스크의 파일 이름이 NFD 다.
#[cfg(target_os = "macos")]
pub const FS_CASE_SENSITIVE: bool = false;
#[cfg(target_os = "macos")]
pub const FS_NFC: bool = true;
#[cfg(target_os = "linux")]
pub const FS_CASE_SENSITIVE: bool = true;
#[cfg(target_os = "linux")]
pub const FS_NFC: bool = false;
#[cfg(not(any(target_os = "macos", target_os = "linux")))]
pub const FS_CASE_SENSITIVE: bool = false;
#[cfg(not(any(target_os = "macos", target_os = "linux")))]
pub const FS_NFC: bool = false;

/// kqueue 백엔드에서 감시할 디렉터리의 항목 상한. kqueue 는 파일마다 fd 를 연다.
pub const KQUEUE_ENTRIES_MAX: usize = 4096;
const NETWORK_VOLUME_PREFIX: &str = "/Volumes/";

/// macOS 의 `/Volumes/` 아래는 네트워크 공유일 수 있어 감시하지 않는다 (VS Code `nodejsWatcherLib.ts`).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn on_network_volume(p: &str) -> bool {
    cfg!(target_os = "macos") && p.starts_with(NETWORK_VOLUME_PREFIX)
}

/// 등록 디렉터리마다가 아니라 기준점 하나에 재귀로 감시하는가 (WINDOWS_FS_WATCH_SRS FR-WFW-1·9).
/// Windows 의 감시 핸들은 그 디렉터리와 조상의 이름 변경을 막는다 — 핸들을 루트에만 둔다.
pub const ANCHORED: bool = cfg!(windows);

/// 기준점: `real` 을 품는 루트 가운데 가장 긴 것을 `real` 의 철자로 돌려준다. 없으면 `real` 이다
/// (FR-WFW-2). 경계는 경로 조각으로 판정한다.
pub fn anchor_of(real: &str, roots: &[String], case_sensitive: bool) -> String {
    let mut best = 0;
    for r in roots {
        if r.len() <= best {
            continue;
        }
        let Some(head) = real.get(..r.len()) else {
            continue;
        };
        let same = if case_sensitive {
            head == r
        } else {
            head.eq_ignore_ascii_case(r)
        };
        let rest = &real[r.len()..];
        if same && (rest.is_empty() || r.ends_with(is_sep) || rest.starts_with(is_sep)) {
            best = r.len();
        }
    }
    if best == 0 {
        real.to_owned()
    } else {
        real[..best].to_owned()
    }
}

fn is_sep(c: char) -> bool {
    c == '/' || c == '\\'
}

/// 감시를 걸어도 되는 디렉터리인가 (FR-ELR-55).
/// - kqueue: 네트워크 볼륨이 아니고 항목이 상한 이하.
/// - inotify·Windows: 언제나 참.
pub fn watchable(real: &str) -> bool {
    if !cfg!(any(
        target_os = "macos",
        target_os = "freebsd",
        target_os = "openbsd",
        target_os = "netbsd",
        target_os = "dragonfly"
    )) {
        return true;
    }
    if on_network_volume(real) {
        return false;
    }
    match std::fs::read_dir(real) {
        Ok(rd) => rd.take(KQUEUE_ENTRIES_MAX + 1).count() <= KQUEUE_ENTRIES_MAX,
        Err(_) => false,
    }
}

#[cfg(test)]
mod tests;
