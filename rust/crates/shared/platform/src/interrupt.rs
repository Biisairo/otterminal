use std::io;

pub struct InterruptHold {
    #[cfg(unix)]
    before: libc::sigaction,
}

#[cfg(unix)]
pub fn hold_interrupt() -> io::Result<InterruptHold> {
    let mut before = std::mem::MaybeUninit::<libc::sigaction>::zeroed();
    let mut quiet: libc::sigaction = unsafe { std::mem::zeroed() };
    quiet.sa_sigaction = swallow as *const () as libc::sighandler_t;
    quiet.sa_flags = libc::SA_RESTART;
    let rc = unsafe {
        libc::sigemptyset(&mut quiet.sa_mask);
        libc::sigaction(libc::SIGINT, &quiet, before.as_mut_ptr())
    };
    if rc != 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(InterruptHold {
        before: unsafe { before.assume_init() },
    })
}

#[cfg(unix)]
extern "C" fn swallow(_signal: libc::c_int) {}

#[cfg(unix)]
impl Drop for InterruptHold {
    fn drop(&mut self) {
        unsafe { libc::sigaction(libc::SIGINT, &self.before, std::ptr::null_mut()) };
    }
}

#[cfg(windows)]
pub fn hold_interrupt() -> io::Result<InterruptHold> {
    use windows_sys::Win32::System::Console::SetConsoleCtrlHandler;
    if unsafe { SetConsoleCtrlHandler(Some(swallow), 1) } == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(InterruptHold {})
}

#[cfg(windows)]
unsafe extern "system" fn swallow(event: u32) -> windows_sys::core::BOOL {
    use windows_sys::Win32::System::Console::{CTRL_BREAK_EVENT, CTRL_C_EVENT};
    i32::from(event == CTRL_C_EVENT || event == CTRL_BREAK_EVENT)
}

#[cfg(windows)]
impl Drop for InterruptHold {
    fn drop(&mut self) {
        use windows_sys::Win32::System::Console::SetConsoleCtrlHandler;
        unsafe { SetConsoleCtrlHandler(Some(swallow), 0) };
    }
}

#[cfg(all(test, unix))]
mod tests;
