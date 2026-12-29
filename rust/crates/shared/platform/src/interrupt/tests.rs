use std::os::unix::process::ExitStatusExt;
use std::process::Command;

use super::*;

const CHILD_ENV: &str = "OTTER_PLATFORM_INTERRUPT_CHILD";
const CHILD_TEST: &str = "interrupt::tests::only_the_child_ends_on_an_interrupt";

fn handler() -> libc::sighandler_t {
    let mut now = std::mem::MaybeUninit::<libc::sigaction>::zeroed();
    let rc = unsafe { libc::sigaction(libc::SIGINT, std::ptr::null(), now.as_mut_ptr()) };
    assert_eq!(rc, 0);
    unsafe { now.assume_init() }.sa_sigaction
}

#[test]
fn only_the_child_ends_on_an_interrupt() {
    if std::env::var_os(CHILD_ENV).is_none() {
        let out = Command::new(std::env::current_exe().unwrap())
            .args(["--exact", CHILD_TEST, "--test-threads=1"])
            .env(CHILD_ENV, "1")
            .output()
            .unwrap();
        assert!(out.status.success(), "{out:?}");
        assert!(String::from_utf8_lossy(&out.stdout).contains("1 passed"));
        return;
    }
    let before = handler();
    let hold = hold_interrupt().unwrap();
    assert_eq!(unsafe { libc::raise(libc::SIGINT) }, 0);
    let child = Command::new("/bin/sh")
        .args(["-c", "kill -INT $$; sleep 1"])
        .status()
        .unwrap();
    assert_eq!(child.signal(), Some(libc::SIGINT));
    drop(hold);
    assert_eq!(handler(), before);
}
