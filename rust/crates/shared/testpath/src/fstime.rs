//! 파일 시각.

use std::io;
use std::path::Path;
use std::time::SystemTime;

/// 파일·디렉터리의 수정 시각을 바꾼다. Windows 는 쓰기 속성 권한(디렉터리는 백업 의미론)으로
/// 열어야 하고, 유닉스의 디렉터리는 쓰기로 열 수 없으므로 읽기로 연다.
pub fn set_mtime(p: impl AsRef<Path>, t: SystemTime) -> io::Result<()> {
    open_for_times(p.as_ref())?.set_modified(t)
}

#[cfg(windows)]
fn open_for_times(p: &Path) -> io::Result<std::fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    const FILE_WRITE_ATTRIBUTES: u32 = 0x0100;
    const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
    std::fs::OpenOptions::new()
        .access_mode(FILE_WRITE_ATTRIBUTES)
        .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
        .open(p)
}

#[cfg(not(windows))]
fn open_for_times(p: &Path) -> io::Result<std::fs::File> {
    std::fs::File::open(p)
}
