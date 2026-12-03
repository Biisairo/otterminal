use std::collections::BTreeMap;
use std::ffi::{CStr, CString, OsStr, OsString};
use std::fs::File;
use std::io;
use std::os::fd::AsRawFd;
use std::os::unix::ffi::OsStrExt;
use std::process::Command;

const POSIX_SPAWN_SETSID: libc::c_short = 0x0400;
const DEV_NULL: &CStr = c"/dev/null";
const NOFILE_SHELL: &str = "/bin/sh";
const NOFILE_SCRIPT: &str = "ulimit -S -n \"$0\" && exec \"$@\"";

unsafe extern "C" {
    fn responsibility_spawnattrs_setdisclaim(
        attrs: *mut libc::posix_spawnattr_t,
        disclaim: libc::c_int,
    ) -> libc::c_int;
}

struct Actions(libc::posix_spawn_file_actions_t);

impl Drop for Actions {
    fn drop(&mut self) {
        // SAFETY: init 이 성공한 값만 담긴다.
        unsafe { libc::posix_spawn_file_actions_destroy(&mut self.0) };
    }
}

struct Attrs(libc::posix_spawnattr_t);

impl Drop for Attrs {
    fn drop(&mut self) {
        // SAFETY: init 이 성공한 값만 담긴다.
        unsafe { libc::posix_spawnattr_destroy(&mut self.0) };
    }
}

fn check(rc: libc::c_int) -> io::Result<()> {
    if rc == 0 {
        Ok(())
    } else {
        Err(io::Error::from_raw_os_error(rc))
    }
}

fn cstring(s: &OsStr) -> io::Result<CString> {
    CString::new(s.as_bytes()).map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, e))
}

fn argv(cmd: &Command) -> Vec<OsString> {
    let mut v: Vec<OsString> = Vec::new();
    if let Some(soft) = crate::nofile::original_soft() {
        v.extend([
            NOFILE_SHELL.into(),
            "-c".into(),
            NOFILE_SCRIPT.into(),
            soft.to_string().into(),
        ]);
    }
    v.push(cmd.get_program().to_owned());
    v.extend(cmd.get_args().map(OsStr::to_owned));
    v
}

fn envp(cmd: &Command) -> Vec<OsString> {
    let mut env: BTreeMap<OsString, OsString> = std::env::vars_os().collect();
    for (k, v) in cmd.get_envs() {
        match v {
            Some(v) => {
                env.insert(k.to_owned(), v.to_owned());
            }
            None => {
                env.remove(k);
            }
        }
    }
    env.into_iter()
        .map(|(k, v)| {
            let mut s = k;
            s.push("=");
            s.push(v);
            s
        })
        .collect()
}

fn pointers(v: &[CString]) -> Vec<*mut libc::c_char> {
    v.iter()
        .map(|s| s.as_ptr().cast_mut())
        .chain(std::iter::once(std::ptr::null_mut()))
        .collect()
}

fn actions(out: Option<&File>, cwd: Option<&CStr>) -> io::Result<Actions> {
    let mut fa = Actions(std::ptr::null_mut());
    // SAFETY: fa 는 init 이 채울 자리다.
    check(unsafe { libc::posix_spawn_file_actions_init(&mut fa.0) })?;
    // SAFETY: fa 는 init 됐고, 경로는 NUL 로 끝나며, fd 는 이 호출 동안 열려 있다.
    unsafe {
        check(libc::posix_spawn_file_actions_addopen(
            &mut fa.0,
            0,
            DEV_NULL.as_ptr(),
            libc::O_RDONLY,
            0,
        ))?;
        match out {
            Some(f) => {
                check(libc::posix_spawn_file_actions_adddup2(
                    &mut fa.0,
                    f.as_raw_fd(),
                    1,
                ))?;
                check(libc::posix_spawn_file_actions_adddup2(
                    &mut fa.0,
                    f.as_raw_fd(),
                    2,
                ))?;
            }
            None => {
                for fd in [1, 2] {
                    check(libc::posix_spawn_file_actions_addopen(
                        &mut fa.0,
                        fd,
                        DEV_NULL.as_ptr(),
                        libc::O_WRONLY,
                        0,
                    ))?;
                }
            }
        }
        if let Some(dir) = cwd {
            check(libc::posix_spawn_file_actions_addchdir_np(
                &mut fa.0,
                dir.as_ptr(),
            ))?;
        }
    }
    Ok(fa)
}

fn attrs() -> io::Result<Attrs> {
    let mut at = Attrs(std::ptr::null_mut());
    // SAFETY: at 은 init 이 채울 자리다.
    check(unsafe { libc::posix_spawnattr_init(&mut at.0) })?;
    // SAFETY: at 은 init 됐고, 신호 집합은 이 함수의 지역값이다.
    unsafe {
        let mut empty: libc::sigset_t = std::mem::zeroed();
        libc::sigemptyset(&mut empty);
        let mut pipe: libc::sigset_t = std::mem::zeroed();
        libc::sigemptyset(&mut pipe);
        libc::sigaddset(&mut pipe, libc::SIGPIPE);
        let flags = POSIX_SPAWN_SETSID
            | libc::POSIX_SPAWN_SETSIGMASK as libc::c_short
            | libc::POSIX_SPAWN_SETSIGDEF as libc::c_short;
        check(libc::posix_spawnattr_setflags(&mut at.0, flags))?;
        check(libc::posix_spawnattr_setsigmask(&mut at.0, &empty))?;
        check(libc::posix_spawnattr_setsigdefault(&mut at.0, &pipe))?;
        check(responsibility_spawnattrs_setdisclaim(&mut at.0, 1))?;
    }
    Ok(at)
}

pub(crate) fn spawn(cmd: &Command, out: Option<&File>) -> io::Result<u32> {
    let args = argv(cmd)
        .iter()
        .map(|a| cstring(a))
        .collect::<io::Result<Vec<_>>>()?;
    let env = envp(cmd)
        .iter()
        .map(|e| cstring(e))
        .collect::<io::Result<Vec<_>>>()?;
    let cwd = cmd
        .get_current_dir()
        .map(|d| cstring(d.as_os_str()))
        .transpose()?;
    let fa = actions(out, cwd.as_deref())?;
    let at = attrs()?;
    let (argp, envp) = (pointers(&args), pointers(&env));
    let mut pid: libc::pid_t = 0;
    // SAFETY: 인자·환경 배열은 NULL 로 끝나고, 가리키는 CString 은 이 호출 동안 산다.
    check(unsafe {
        libc::posix_spawnp(
            &mut pid,
            args[0].as_ptr(),
            &fa.0,
            &at.0,
            argp.as_ptr(),
            envp.as_ptr(),
        )
    })?;
    u32::try_from(pid).map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e))
}
