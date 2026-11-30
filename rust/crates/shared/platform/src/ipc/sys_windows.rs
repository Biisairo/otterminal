//! Windows AF_UNIX (Windows 10 1803+). std 가 내지 않으므로 Winsock 을 직접 부른다.
//! 동기 API 다 (FR-RSP-33). 오류 이름은 Go `net` 의 Windows 경로(acceptex·wsarecv·wsasend)를 따른다.
//!
//! 읽기·쓰기는 Go 처럼 overlapped 로 하고 끝나기를 기다린다. 블로킹 `recv` 가 걸린 소켓에는 다른 스레드의
//! `shutdown` 이 함께 막힌다(CI 실측, 2026-11-30) — 그러면 연결을 끊어 막힌 읽기를 깨울 수 없다.

use std::io;
use std::mem;
use std::net::Shutdown;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;
use std::ptr;
use std::sync::OnceLock;
use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Duration;

use otter_gocompat::oserr::syscall_error;
use windows_sys::Win32::Foundation::{
    ERROR_FILE_NOT_FOUND, ERROR_PATH_NOT_FOUND, HANDLE, WAIT_OBJECT_0, WIN32_ERROR,
};
use windows_sys::Win32::Networking::WinSock as ws;
use windows_sys::Win32::Storage::FileSystem::{
    DeleteFileW, FILE_ATTRIBUTE_DIRECTORY, FILE_ATTRIBUTE_READONLY, GetFileAttributesW,
    INVALID_FILE_ATTRIBUTES, RemoveDirectoryW, SetFileAttributesW,
};
use windows_sys::Win32::System::IO::{CancelIoEx, OVERLAPPED};
use windows_sys::Win32::System::Threading::{INFINITE, WaitForSingleObject};

pub(super) const ACCEPT_CALL: &str = "acceptex";
pub(super) const READ_CALL: &str = "wsarecv";
pub(super) const WRITE_CALL: &str = "wsasend";

/// Go `syscall.SOMAXCONN` (Windows). Winsock 이 "적당한 최대값" 으로 바꾼다.
const SOMAXCONN: i32 = 0x7fff_ffff;
/// Winsock 2.2.
const WINSOCK_VERSION: u16 = 0x0202;
/// Go `_ERROR_BAD_NETPATH` — `os.IsNotExist` 가 없다고 보는 코드 중 하나.
const ERROR_BAD_NETPATH: WIN32_ERROR = 53;
/// Go `syscall.S_IWRITE`.
const S_IWRITE: u32 = 0o200;

pub(super) enum Dir {
    Read,
    Write,
}

/// 시한 없음을 뜻하는 저장값이다(`SO_RCVTIMEO` 의 0 과 같다).
const NO_TIMEOUT: u32 = 0;

#[derive(Debug)]
pub(super) struct Socket {
    s: ws::SOCKET,
    /// 읽기·쓰기 시한(ms). overlapped 입출력에는 `SO_RCVTIMEO` 가 듣지 않아 여기서 센다.
    read_ms: AtomicU32,
    write_ms: AtomicU32,
}

impl Drop for Socket {
    fn drop(&mut self) {
        // SAFETY: self.s 는 이 값만 소유한 열린 소켓이다.
        unsafe { ws::closesocket(self.s) };
    }
}

/// overlapped 한 번의 사건 객체다. Drop 이 닫는다.
struct Event(ws::WSAEVENT);

impl Event {
    fn new() -> io::Result<Event> {
        // SAFETY: 인자가 없다.
        let h = unsafe { ws::WSACreateEvent() };
        if h == 0 {
            return Err(last());
        }
        Ok(Event(h))
    }
}

impl Drop for Event {
    fn drop(&mut self) {
        // SAFETY: self.s 은 WSACreateEvent 가 내준, 이 값만 쥔 사건이다.
        unsafe { ws::WSACloseEvent(self.0) };
    }
}

fn startup() {
    static STARTED: OnceLock<()> = OnceLock::new();
    STARTED.get_or_init(|| {
        // SAFETY: 0 이 유효한 WSADATA 값이고, data 는 호출 동안 살아 있다.
        let mut data: ws::WSADATA = unsafe { mem::zeroed() };
        // SAFETY: 위와 같다. 실패하면 뒤따르는 호출이 WSANOTINITIALISED 로 실패한다.
        unsafe { ws::WSAStartup(WINSOCK_VERSION, &mut data) };
    });
}

fn last() -> io::Error {
    // SAFETY: 인자가 없다.
    io::Error::from_raw_os_error(unsafe { ws::WSAGetLastError() })
}

fn cvt(r: i32) -> io::Result<i32> {
    if r == ws::SOCKET_ERROR {
        Err(last())
    } else {
        Ok(r)
    }
}

fn new_socket() -> io::Result<Socket> {
    startup();
    // SAFETY: 정수 인자와 null 프로토콜 정보만 넘긴다.
    let s = unsafe {
        ws::WSASocketW(
            i32::from(ws::AF_UNIX),
            ws::SOCK_STREAM,
            0,
            ptr::null(),
            0,
            ws::WSA_FLAG_OVERLAPPED | ws::WSA_FLAG_NO_HANDLE_INHERIT,
        )
    };
    if s == ws::INVALID_SOCKET {
        return Err(syscall_error("socket", last()));
    }
    Ok(Socket::wrap(s))
}

/// Go `(*SockaddrUnix).sockaddr` (Windows) 의 길이 규칙. 경로는 UTF-8 바이트로 넣는다.
fn sockaddr(path: &Path) -> io::Result<(ws::SOCKADDR_UN, i32)> {
    let einval = || io::Error::from_raw_os_error(ws::WSAEINVAL);
    let name = path.to_str().ok_or_else(einval)?.as_bytes();
    let n = name.len();
    let mut sa = ws::SOCKADDR_UN {
        sun_family: ws::AF_UNIX,
        sun_path: [0; 108],
    };
    let cap = sa.sun_path.len();
    if n > cap {
        return Err(einval());
    }
    let abstract_ = n > 0 && (name[0] == b'@' || name[0] == 0);
    if n == cap && !abstract_ {
        return Err(einval());
    }
    for (d, s) in sa.sun_path.iter_mut().zip(name) {
        *d = *s as i8;
    }
    let mut sl = 2 + n;
    if abstract_ {
        sa.sun_path[0] = 0;
    } else if n > 0 {
        sl += 1;
    }
    Ok((sa, sl as i32))
}

/// Go `RawSockaddrAny.Sockaddr` 의 AF_UNIX 해석. 앞 NUL 은 `@` 로 보인다.
fn parse_name(sa: &ws::SOCKADDR_UN) -> Option<String> {
    if sa.sun_family != ws::AF_UNIX {
        return None;
    }
    let mut path: Vec<u8> = sa.sun_path.iter().map(|&c| c as u8).collect();
    if path[0] == 0 {
        path[0] = b'@';
    }
    let n = path.iter().position(|&b| b == 0).unwrap_or(path.len());
    path.truncate(n);
    Some(String::from_utf8_lossy(&path).into_owned())
}

type NameFn = unsafe extern "system" fn(ws::SOCKET, *mut ws::SOCKADDR, *mut i32) -> i32;

fn sock_name(s: ws::SOCKET, f: NameFn) -> Option<String> {
    let mut sa = ws::SOCKADDR_UN {
        sun_family: 0,
        sun_path: [0; 108],
    };
    let mut len = mem::size_of::<ws::SOCKADDR_UN>() as i32;
    // SAFETY: sa 와 len 은 호출 동안 살아 있고, len 은 sa 의 크기다.
    let r = unsafe { f(s, (&mut sa as *mut ws::SOCKADDR_UN).cast(), &mut len) };
    if r == ws::SOCKET_ERROR {
        return None;
    }
    parse_name(&sa)
}

impl Socket {
    fn wrap(s: ws::SOCKET) -> Socket {
        Socket {
            s,
            read_ms: AtomicU32::new(NO_TIMEOUT),
            write_ms: AtomicU32::new(NO_TIMEOUT),
        }
    }

    /// overlapped 입출력 하나를 시작하고 끝나기를 기다린다. 시한이 지나면 취소하고 시간 초과다.
    /// `start` 는 WSARecv·WSASend 를 부르는 자리다.
    fn overlapped(&self, ms: u32, start: impl FnOnce(*mut OVERLAPPED) -> i32) -> io::Result<usize> {
        let ev = Event::new()?;
        // SAFETY: 0 이 유효한 OVERLAPPED 값이다.
        let mut ov: OVERLAPPED = unsafe { mem::zeroed() };
        ov.hEvent = ev.0 as HANDLE;
        if start(&mut ov) == ws::SOCKET_ERROR {
            let e = last();
            if e.raw_os_error() != Some(ws::WSA_IO_PENDING) {
                return Err(e);
            }
        }
        let wait = if ms == NO_TIMEOUT { INFINITE } else { ms };
        // SAFETY: ev 는 살아 있는 사건이다.
        let timed_out = unsafe { WaitForSingleObject(ev.0 as HANDLE, wait) } != WAIT_OBJECT_0;
        if timed_out {
            // SAFETY: ov 는 이 소켓에 걸린, 아직 살아 있는 요청이다.
            unsafe { CancelIoEx(self.s as HANDLE, &ov) };
        }
        let (mut n, mut flags) = (0u32, 0u32);
        // SAFETY: ov 는 위의 요청이고, 끝날 때까지 기다린다(fwait) — 그 뒤에야 ov·버퍼가 사라진다.
        let ok = unsafe { ws::WSAGetOverlappedResult(self.s, &ov, &mut n, 1, &mut flags) } != 0;
        match (ok, timed_out) {
            (true, _) => Ok(n as usize),
            (false, true) => Err(super::timeout_error()),
            (false, false) => Err(last()),
        }
    }

    pub(super) fn listen(path: &Path) -> io::Result<Socket> {
        let s = new_socket()?;
        let (sa, len) = sockaddr(path).map_err(|e| syscall_error("bind", e))?;
        // SAFETY: sa 는 len 바이트까지 유효한 SOCKADDR_UN 이다.
        cvt(unsafe { ws::bind(s.s, (&sa as *const ws::SOCKADDR_UN).cast(), len) })
            .map_err(|e| syscall_error("bind", e))?;
        // SAFETY: 인자는 정수뿐이다.
        cvt(unsafe { ws::listen(s.s, SOMAXCONN) }).map_err(|e| syscall_error("listen", e))?;
        Ok(s)
    }

    /// Go 는 unix 에 ConnectEx 를 쓰지 않고 블로킹 connect 를 부른다 — AF_UNIX connect 는 바로
    /// 끝나므로 timeout 이 쓰이지 않는다.
    pub(super) fn connect(path: &Path, _timeout: Duration) -> io::Result<Socket> {
        let s = new_socket()?;
        let (sa, len) = sockaddr(path).map_err(|e| syscall_error("connect", e))?;
        // SAFETY: sa 는 len 바이트까지 유효한 SOCKADDR_UN 이다.
        cvt(unsafe { ws::connect(s.s, (&sa as *const ws::SOCKADDR_UN).cast(), len) })
            .map_err(|e| syscall_error("connect", e))?;
        Ok(s)
    }

    pub(super) fn accept(&self) -> io::Result<(Socket, Option<String>)> {
        loop {
            let mut sa = ws::SOCKADDR_UN {
                sun_family: 0,
                sun_path: [0; 108],
            };
            let mut len = mem::size_of::<ws::SOCKADDR_UN>() as i32;
            // SAFETY: sa·len 은 호출 동안 살아 있고, len 은 sa 의 크기다.
            let s =
                unsafe { ws::accept(self.s, (&mut sa as *mut ws::SOCKADDR_UN).cast(), &mut len) };
            if s == ws::INVALID_SOCKET {
                let e = last();
                if e.raw_os_error() == Some(ws::WSAEINTR) {
                    continue;
                }
                return Err(e);
            }
            return Ok((Socket::wrap(s), parse_name(&sa)));
        }
    }

    /// shutdown 이 취소한 읽기는 끝(0)이다 — 유닉스에서 shutdown 뒤의 read 와 같다.
    pub(super) fn read(&self, buf: &mut [u8]) -> io::Result<usize> {
        let wb = ws::WSABUF {
            len: buf.len().min(u32::MAX as usize) as u32,
            buf: buf.as_mut_ptr(),
        };
        let mut flags = 0u32;
        let r = self.overlapped(self.read_ms.load(Ordering::SeqCst), |ov| {
            // SAFETY: wb 는 buf 를 가리키고, overlapped 가 요청이 끝날 때까지 기다린 뒤 돌아온다.
            unsafe { ws::WSARecv(self.s, &wb, 1, ptr::null_mut(), &mut flags, ov, None) }
        });
        match r {
            Err(e) if e.raw_os_error() == Some(ws::WSA_OPERATION_ABORTED) => Ok(0),
            r => r,
        }
    }

    pub(super) fn write(&self, buf: &[u8]) -> io::Result<usize> {
        let wb = ws::WSABUF {
            len: buf.len().min(u32::MAX as usize) as u32,
            buf: buf.as_ptr().cast_mut(),
        };
        self.overlapped(self.write_ms.load(Ordering::SeqCst), |ov| {
            // SAFETY: wb 는 buf 를 가리키고(WSASend 는 쓰지 않는다), overlapped 가 끝날 때까지 기다린다.
            unsafe { ws::WSASend(self.s, &wb, 1, ptr::null_mut(), 0, ov, None) }
        })
    }

    pub(super) fn set_timeout(&self, dir: Dir, d: Option<Duration>) -> io::Result<()> {
        let ms: u32 = match d {
            Some(d) if d.is_zero() => {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "cannot set a 0 duration timeout",
                ));
            }
            Some(d) => d.as_millis().clamp(1, u128::from(u32::MAX - 1)) as u32,
            None => NO_TIMEOUT,
        };
        match dir {
            Dir::Read => self.read_ms.store(ms, Ordering::SeqCst),
            Dir::Write => self.write_ms.store(ms, Ordering::SeqCst),
        }
        Ok(())
    }

    pub(super) fn shutdown(&self, how: Shutdown) -> io::Result<()> {
        let how = match how {
            Shutdown::Read => ws::SD_RECEIVE,
            Shutdown::Write => ws::SD_SEND,
            Shutdown::Both => ws::SD_BOTH,
        };
        // 다른 스레드가 기다리는 입출력을 먼저 거둔다 — 막힌 읽기가 깬다.
        // SAFETY: 이 소켓의 모든 요청을 취소한다. 요청이 없으면 아무 일도 없다.
        unsafe { CancelIoEx(self.s as HANDLE, ptr::null()) };
        // SAFETY: 인자는 정수뿐이다.
        cvt(unsafe { ws::shutdown(self.s, how) })?;
        Ok(())
    }

    pub(super) fn local_name(&self) -> Option<String> {
        sock_name(self.s, ws::getsockname)
    }

    pub(super) fn peer_name(&self) -> Option<String> {
        sock_name(self.s, ws::getpeername)
    }

    pub(super) fn raw(&self) -> std::os::windows::io::RawSocket {
        self.s as std::os::windows::io::RawSocket
    }
}

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain(Some(0)).collect()
}

fn last_os() -> io::Error {
    io::Error::last_os_error()
}

/// Go `syscall.Chmod` (Windows): 쓰기 비트에 따라 읽기 전용 속성만 바꾼다.
pub(super) fn chmod(path: &Path, mode: u32) -> io::Result<()> {
    let p = wide(path);
    // SAFETY: p 는 NUL 로 끝나는 UTF-16 이다.
    let attrs = unsafe { GetFileAttributesW(p.as_ptr()) };
    if attrs == INVALID_FILE_ATTRIBUTES {
        return Err(last_os());
    }
    let attrs = if mode & S_IWRITE != 0 {
        attrs & !FILE_ATTRIBUTE_READONLY
    } else {
        attrs | FILE_ATTRIBUTE_READONLY
    };
    // SAFETY: 위와 같다.
    if unsafe { SetFileAttributesW(p.as_ptr(), attrs) } == 0 {
        return Err(last_os());
    }
    Ok(())
}

/// Go `os.Remove` (Windows).
pub(super) fn remove(path: &Path) -> io::Result<()> {
    let p = wide(path);
    // SAFETY: p 는 NUL 로 끝나는 UTF-16 이다(아래 호출 모두 같다).
    if unsafe { DeleteFileW(p.as_ptr()) } != 0 {
        return Ok(());
    }
    let mut e = last_os();
    // SAFETY: 위와 같다.
    if unsafe { RemoveDirectoryW(p.as_ptr()) } != 0 {
        return Ok(());
    }
    let e1 = last_os();
    if e1.raw_os_error() != e.raw_os_error() {
        // SAFETY: 위와 같다.
        let a = unsafe { GetFileAttributesW(p.as_ptr()) };
        if a == INVALID_FILE_ATTRIBUTES {
            e = last_os();
        } else if a & FILE_ATTRIBUTE_DIRECTORY != 0 {
            e = e1;
        } else if a & FILE_ATTRIBUTE_READONLY != 0 {
            // SAFETY: 위와 같다.
            if unsafe { SetFileAttributesW(p.as_ptr(), a & !FILE_ATTRIBUTE_READONLY) } != 0 {
                // SAFETY: 위와 같다.
                if unsafe { DeleteFileW(p.as_ptr()) } != 0 {
                    return Ok(());
                }
                e = last_os();
            }
        }
    }
    Err(e)
}

/// Go `os.IsNotExist` (Windows).
pub(super) fn is_not_exist(e: &io::Error) -> bool {
    matches!(
        e.raw_os_error().map(|c| c as WIN32_ERROR),
        Some(ERROR_FILE_NOT_FOUND | ERROR_PATH_NOT_FOUND | ERROR_BAD_NETPATH)
    )
}

/// 종단 파일의 DACL 을 현재 사용자·SYSTEM 전용으로 바꾼다 (FR-RSP-6). chmod 0600 은 Windows 에서
/// 읽기 전용 속성만 바꾸므로, 같은 호스트의 다른 사용자를 막는 일은 이것이 한다. AF_UNIX 종단은
/// 재분석 지점이라 따라가지 않고 그 자체를 연다.
pub(super) fn restrict_to_owner(path: &Path) -> io::Result<()> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE, LocalFree};
    use windows_sys::Win32::Security::Authorization::{
        ConvertStringSecurityDescriptorToSecurityDescriptorW, SDDL_REVISION_1, SE_FILE_OBJECT,
        SetSecurityInfo,
    };
    use windows_sys::Win32::Security::{
        ACL, DACL_SECURITY_INFORMATION, GetSecurityDescriptorDacl,
        PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR,
    };
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_FLAG_BACKUP_SEMANTICS, FILE_FLAG_OPEN_REPARSE_POINT, OPEN_EXISTING,
        READ_CONTROL, WRITE_DAC,
    };

    let sddl: Vec<u16> = super::owner_only_sddl(&current_user_sid()?)
        .encode_utf16()
        .chain(Some(0))
        .collect();
    let mut sd: PSECURITY_DESCRIPTOR = ptr::null_mut();
    // SAFETY: sddl 은 NUL 로 끝나는 UTF-16 이고, sd 는 성공하면 LocalFree 로 풀 버퍼를 받는다.
    if unsafe {
        ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            SDDL_REVISION_1,
            &mut sd,
            ptr::null_mut(),
        )
    } == 0
    {
        return Err(last_os());
    }
    let result = (|| {
        let mut present = 0;
        let mut defaulted = 0;
        let mut dacl: *mut ACL = ptr::null_mut();
        // SAFETY: sd 는 위에서 만든 유효한 기술자이고, 출력 포인터는 호출 동안 살아 있다.
        if unsafe { GetSecurityDescriptorDacl(sd, &mut present, &mut dacl, &mut defaulted) } == 0 {
            return Err(last_os());
        }
        let p = wide(path);
        // SAFETY: p 는 NUL 로 끝나는 UTF-16 이다.
        let h = unsafe {
            CreateFileW(
                p.as_ptr(),
                WRITE_DAC | READ_CONTROL,
                0,
                ptr::null(),
                OPEN_EXISTING,
                FILE_FLAG_OPEN_REPARSE_POINT | FILE_FLAG_BACKUP_SEMANTICS,
                ptr::null_mut(),
            )
        };
        if h == INVALID_HANDLE_VALUE {
            return Err(last_os());
        }
        // SAFETY: h 는 WRITE_DAC 로 연 핸들이고, dacl 은 sd 가 살아 있는 동안 유효하다.
        let rc = unsafe {
            SetSecurityInfo(
                h,
                SE_FILE_OBJECT,
                DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
                ptr::null_mut(),
                ptr::null_mut(),
                dacl,
                ptr::null(),
            )
        };
        // SAFETY: h 는 위에서 연, 이 함수만 쥔 핸들이다.
        unsafe { CloseHandle(h) };
        if rc != 0 {
            return Err(io::Error::from_raw_os_error(rc as i32));
        }
        Ok(())
    })();
    // SAFETY: sd 는 Convert… 가 LocalAlloc 으로 내준 버퍼다.
    unsafe { LocalFree(sd) };
    result
}

/// 이 프로세스 토큰의 사용자 SID 문자열(`S-1-5-21-…`).
fn current_user_sid() -> io::Result<String> {
    use windows_sys::Win32::Foundation::{CloseHandle, HANDLE, LocalFree};
    use windows_sys::Win32::Security::Authorization::ConvertSidToStringSidW;
    use windows_sys::Win32::Security::{GetTokenInformation, TOKEN_QUERY, TOKEN_USER, TokenUser};
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    let mut token: HANDLE = ptr::null_mut();
    // SAFETY: 현재 프로세스의 의사 핸들과 출력 포인터를 넘긴다.
    if unsafe { OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) } == 0 {
        return Err(last_os());
    }
    let result = (|| {
        let mut need = 0u32;
        // SAFETY: 크기만 묻는 호출이다(버퍼 null, 길이 0).
        unsafe { GetTokenInformation(token, TokenUser, ptr::null_mut(), 0, &mut need) };
        if need == 0 {
            return Err(last_os());
        }
        // TOKEN_USER 의 정렬을 지키려고 u64 버퍼를 쓴다.
        let mut buf = vec![0u64; (need as usize).div_ceil(8)];
        // SAFETY: buf 는 need 바이트 이상이고 호출 동안 살아 있다.
        if unsafe {
            GetTokenInformation(token, TokenUser, buf.as_mut_ptr().cast(), need, &mut need)
        } == 0
        {
            return Err(last_os());
        }
        // SAFETY: 성공한 GetTokenInformation(TokenUser) 는 buf 앞에 TOKEN_USER 를 쓴다.
        let user = unsafe { &*(buf.as_ptr() as *const TOKEN_USER) };
        let mut s: windows_sys::core::PWSTR = ptr::null_mut();
        // SAFETY: user.User.Sid 는 buf 안의 유효한 SID 이고, s 는 성공하면 LocalFree 할 버퍼를 받는다.
        if unsafe { ConvertSidToStringSidW(user.User.Sid, &mut s) } == 0 {
            return Err(last_os());
        }
        // SAFETY: s 는 NUL 로 끝나는 UTF-16 문자열이다.
        let len = unsafe { (0..).take_while(|&i| *s.add(i) != 0).count() };
        // SAFETY: 위에서 센 길이만큼 읽는다.
        let out = String::from_utf16_lossy(unsafe { std::slice::from_raw_parts(s, len) });
        // SAFETY: s 는 ConvertSidToStringSidW 가 LocalAlloc 으로 내준 버퍼다.
        unsafe { LocalFree(s.cast()) };
        Ok(out)
    })();
    // SAFETY: token 은 위에서 연, 이 함수만 쥔 핸들이다.
    unsafe { CloseHandle(token) };
    result
}
