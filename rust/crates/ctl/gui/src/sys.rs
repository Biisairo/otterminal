//! OS 호출 (FR-GUI-15·60·63). 설치자 식별자, Windows UAC 실행, 부모 콘솔 붙기.

use crate::elevate::Installer;

/// GUI 를 실행한 사용자다. 도우미 설치자 인자로 넘긴다 (OTP_HELPER_PORT_SRS FR-OHP-1).
#[cfg(unix)]
pub fn installer() -> Option<Installer> {
    Some(Installer::Uid(nix::unistd::getuid().as_raw()))
}

#[cfg(windows)]
pub fn installer() -> Option<Installer> {
    win::current_user_sid().map(Installer::Sid)
}

/// UAC 로 실행하고 끝나기를 기다린다. 취소면 `None` 이다 (FR-GUI-63·64).
#[cfg(windows)]
pub fn run_elevated(file: &str, params: &str) -> Option<i32> {
    win::runas(file, params)
}

#[cfg(not(windows))]
pub fn run_elevated(_file: &str, _params: &str) -> Option<i32> {
    None
}

/// GUI subsystem 판이 인자를 받고 실행되면 부모 콘솔에 붙는다. 표준 출력이 이미 파이프·파일이면 두다 (FR-GUI-15).
#[cfg(windows)]
pub fn attach_parent_console() {
    win::attach_parent_console();
}

#[cfg(not(windows))]
pub fn attach_parent_console() {}

#[cfg(windows)]
mod win {
    use std::ptr::{null, null_mut};

    use windows_sys::Win32::Foundation::{
        CloseHandle, ERROR_CANCELLED, GENERIC_READ, GENERIC_WRITE, GetLastError, HANDLE,
        INVALID_HANDLE_VALUE, LocalFree,
    };
    use windows_sys::Win32::Security::Authorization::ConvertSidToStringSidW;
    use windows_sys::Win32::Security::{GetTokenInformation, TOKEN_QUERY, TOKEN_USER, TokenUser};
    use windows_sys::Win32::Storage::FileSystem::{
        CreateFileW, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
    };
    use windows_sys::Win32::System::Console::{
        ATTACH_PARENT_PROCESS, AttachConsole, GetStdHandle, STD_ERROR_HANDLE, STD_OUTPUT_HANDLE,
        SetStdHandle,
    };
    use windows_sys::Win32::System::Threading::{
        GetCurrentProcess, GetExitCodeProcess, INFINITE, OpenProcessToken, WaitForSingleObject,
    };
    use windows_sys::Win32::UI::Shell::{
        SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW, ShellExecuteExW,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn missing(h: HANDLE) -> bool {
        h.is_null() || h == INVALID_HANDLE_VALUE
    }

    pub(super) fn current_user_sid() -> Option<String> {
        // SAFETY: 받은 핸들과 버퍼는 이 함수 안에서만 쓰고 닫는다. TOKEN_USER 정렬을 위해 u64 버퍼를 쓴다.
        unsafe {
            let mut token: HANDLE = null_mut();
            if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token) == 0 {
                return None;
            }
            let mut len = 0u32;
            GetTokenInformation(token, TokenUser, null_mut(), 0, &mut len);
            let words = (len as usize).div_ceil(std::mem::size_of::<u64>());
            let mut buf = vec![0u64; words.max(1)];
            let ok = GetTokenInformation(token, TokenUser, buf.as_mut_ptr().cast(), len, &mut len);
            CloseHandle(token);
            if ok == 0 {
                return None;
            }
            let user = &*buf.as_ptr().cast::<TOKEN_USER>();
            let mut s = null_mut();
            if ConvertSidToStringSidW(user.User.Sid, &mut s) == 0 {
                return None;
            }
            let n = (0..).take_while(|&i| *s.add(i) != 0).count();
            let out = String::from_utf16_lossy(std::slice::from_raw_parts(s, n));
            LocalFree(s.cast());
            Some(out)
        }
    }

    pub(super) fn runas(file: &str, params: &str) -> Option<i32> {
        let (verb, file, params) = (wide("runas"), wide(file), wide(params));
        // SAFETY: 문자열 버퍼는 호출이 끝날 때까지 산다. 프로세스 핸들은 기다린 뒤 닫는다.
        unsafe {
            let mut info: SHELLEXECUTEINFOW = std::mem::zeroed();
            info.cbSize = std::mem::size_of::<SHELLEXECUTEINFOW>() as u32;
            info.fMask = SEE_MASK_NOCLOSEPROCESS;
            info.lpVerb = verb.as_ptr();
            info.lpFile = file.as_ptr();
            info.lpParameters = params.as_ptr();
            info.nShow = SW_SHOWNORMAL;
            if ShellExecuteExW(&mut info) == 0 {
                return if GetLastError() == ERROR_CANCELLED {
                    None
                } else {
                    Some(-1)
                };
            }
            WaitForSingleObject(info.hProcess, INFINITE);
            let mut code = 0u32;
            GetExitCodeProcess(info.hProcess, &mut code);
            CloseHandle(info.hProcess);
            Some(code as i32)
        }
    }

    pub(super) fn attach_parent_console() {
        // SAFETY: 표준 핸들을 읽고, 비어 있을 때만 부모 콘솔의 CONOUT$ 로 채운다.
        unsafe {
            let (out, err) = (
                GetStdHandle(STD_OUTPUT_HANDLE),
                GetStdHandle(STD_ERROR_HANDLE),
            );
            if !missing(out) && !missing(err) {
                return;
            }
            if AttachConsole(ATTACH_PARENT_PROCESS) == 0 {
                return;
            }
            let name = wide("CONOUT$");
            let con = CreateFileW(
                name.as_ptr(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                null(),
                OPEN_EXISTING,
                0,
                null_mut(),
            );
            if missing(con) {
                return;
            }
            if missing(out) {
                SetStdHandle(STD_OUTPUT_HANDLE, con);
            }
            if missing(err) {
                SetStdHandle(STD_ERROR_HANDLE, con);
            }
        }
    }
}
