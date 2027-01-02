#![cfg(unix)]

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

const ZSH: &str = "/bin/zsh";
const FILES: [&str; 5] = [".zshenv", ".zprofile", ".zshrc", ".zlogin", ".zlogout"];
const LOGIN: [&str; 3] = ["-l", "-i", "-c"];

fn hook_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../runtime/assets/shellhooks/posix/zdotdir")
}

fn has_zsh() -> bool {
    Path::new(ZSH).exists()
}

struct Home(tempfile::TempDir);

impl Home {
    fn new() -> Self {
        Self(tempfile::tempdir().unwrap())
    }

    fn path(&self) -> &Path {
        self.0.path()
    }

    fn put(&self, rel: &str, text: &str) {
        let file = self.path().join(rel);
        fs::create_dir_all(file.parent().unwrap()).unwrap();
        fs::write(file, text).unwrap();
    }

    fn log_all(&self, dir: &str) {
        for name in FILES {
            self.put(
                &format!("{dir}{name}"),
                &format!("print -r -- \"{dir}{name} ${{ZDOTDIR-none}}\" >> \"$HOME/log\"\n"),
            );
        }
    }

    fn command(&self, args: &[&str], line: &str) -> Command {
        let mut cmd = Command::new(ZSH);
        cmd.args(args)
            .arg(line)
            .env_clear()
            .env("HOME", self.path())
            .env("PATH", "/usr/bin:/bin")
            .env("TERM", "dumb");
        cmd
    }

    fn plain(&self, args: &[&str], line: &str) -> Output {
        self.command(args, line).output().unwrap()
    }

    fn tab(&self, args: &[&str], line: &str) -> Output {
        self.command(args, line)
            .env("ZDOTDIR", hook_dir())
            .env("OTTERMINAL_HOME", self.path().join("otter"))
            .env("OTTERMINAL_HISTFILE", self.path().join("own-history"))
            .output()
            .unwrap()
    }

    fn take_log(&self) -> String {
        let file = self.path().join("log");
        let text = fs::read_to_string(&file).unwrap_or_default();
        let _ = fs::remove_file(file);
        text
    }

    fn same_files_as_a_plain_shell(&self) {
        for args in [&LOGIN[..], &["-i", "-c"], &["-l", "-c"], &["-c"]] {
            self.plain(args, "exit 0");
            let want = self.take_log();
            assert!(want.contains(".zshenv"), "{args:?}: {want}");
            self.tab(args, "exit 0");
            assert_eq!(self.take_log(), want, "{args:?}");
        }
    }
}

fn stdout(out: &Output) -> String {
    String::from_utf8_lossy(&out.stdout).trim().to_owned()
}

#[test]
fn a_tab_reads_what_a_plain_zsh_reads() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    home.log_all("");
    home.same_files_as_a_plain_shell();
}

#[test]
fn a_moved_zdotdir_is_followed_and_the_hooks_stay() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    home.log_all("conf/");
    home.put(
        ".zshenv",
        "print -r -- \".zshenv ${ZDOTDIR-none}\" >> \"$HOME/log\"\n: ${ZDOTDIR:=$HOME/conf}\nexport ZDOTDIR\n",
    );
    home.same_files_as_a_plain_shell();
    let out = home.tab(&LOGIN, "whence -w _otter_shim_front; print -r -- $ZDOTDIR");
    assert_eq!(
        stdout(&out),
        format!("_otter_shim_front: function\n{}", hook_dir().display())
    );
}

#[test]
fn a_nested_zsh_reads_the_files_again() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    home.log_all("");
    home.tab(&["-c"], &format!("{ZSH} -c 'exit 0'"));
    assert_eq!(home.take_log(), ".zshenv none\n.zshenv none\n");
}

#[test]
fn typeset_in_a_user_file_stays() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    for (i, name) in FILES[..4].iter().enumerate() {
        home.put(name, &format!("typeset -A m{i}\nm{i}[k]=v{i}\n"));
    }
    let out = home.tab(&LOGIN, "print -r -- $m0[k] $m1[k] $m2[k] $m3[k]");
    assert_eq!(stdout(&out), "v0 v1 v2 v3");
}

#[test]
fn missing_and_failing_files_leave_a_working_shell() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    let check = "print -r -- \"$?\"; whence -w _otter_shim_front";
    let out = home.tab(&LOGIN, check);
    assert_eq!(stdout(&out), "0\n_otter_shim_front: function");
    assert_eq!(String::from_utf8_lossy(&out.stderr), "");
    for name in &FILES[..4] {
        home.put(name, "return 3\n");
    }
    let out = home.tab(&LOGIN, "whence -w _otter_shim_front");
    assert_eq!(stdout(&out), "_otter_shim_front: function");
}

#[test]
fn the_last_user_file_does_not_take_the_history_or_the_shims() {
    if !has_zsh() {
        return;
    }
    let home = Home::new();
    home.put(
        ".zlogin",
        "export HISTFILE=/elsewhere\nexport PATH=/late:$PATH\n",
    );
    home.put("bin/omp", "");
    home.put("otter/bin/agent-shims/by-command/omp/omp", "");
    let out = home.tab(
        &LOGIN,
        "chmod +x $HOME/bin/omp; path+=($HOME/bin); for f in $precmd_functions; do [[ $f = _otter_shim_front ]] && $f; done; print -r -- $HISTFILE; print -r -- $path[1,2]",
    );
    let at = |rel: &str| home.path().join(rel).display().to_string();
    assert_eq!(
        stdout(&out),
        format!(
            "{}\n{} /late",
            at("own-history"),
            at("otter/bin/agent-shims/by-command/omp")
        )
    );
}
