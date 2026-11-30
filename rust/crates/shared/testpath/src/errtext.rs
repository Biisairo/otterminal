//! 이 OS 의 errno 문구다 (Go `syscall.Errno.Error()`). Go 오류 문구를 기대하는 시험이 OS 마다
//! 다른 꼬리를 분기 없이 맞춘다. unix 는 Go 의 소문자 표를, Windows 는 FormatMessage 문구를 쓴다.

use otter_gocompat::oserr::errno_string;

#[cfg(windows)]
mod code {
    pub const NOT_FOUND: i32 = 2; // ERROR_FILE_NOT_FOUND
    pub const REFUSED: i32 = 10061; // WSAECONNREFUSED
    pub const ADDR_IN_USE: i32 = 10048; // WSAEADDRINUSE
}

#[cfg(target_os = "linux")]
mod code {
    pub const NOT_FOUND: i32 = 2; // ENOENT
    pub const REFUSED: i32 = 111; // ECONNREFUSED
    pub const ADDR_IN_USE: i32 = 98; // EADDRINUSE
}

#[cfg(not(any(windows, target_os = "linux")))]
mod code {
    pub const NOT_FOUND: i32 = 2; // ENOENT
    pub const REFUSED: i32 = 61; // ECONNREFUSED
    pub const ADDR_IN_USE: i32 = 48; // EADDRINUSE
}

/// 없는 파일을 열 때의 문구다. POSIX `no such file or directory`.
pub fn not_found() -> String {
    errno_string(code::NOT_FOUND)
}

/// 닫힌 포트로 접속할 때의 문구다. POSIX `connection refused`.
pub fn refused() -> String {
    errno_string(code::REFUSED)
}

/// 쓰고 있는 주소에 bind 할 때의 문구다. POSIX `address already in use`.
pub fn addr_in_use() -> String {
    errno_string(code::ADDR_IN_USE)
}

/// 없는 유닉스 소켓으로 dial 할 때의 문구다. Windows AF_UNIX 는 `NotFound` 가 아니라
/// 거절(WSAECONNREFUSED)로 답한다.
pub fn unix_dial_missing() -> String {
    if cfg!(windows) {
        refused()
    } else {
        not_found()
    }
}
