#![cfg(unix)]

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use otter_shared_outbuf::Stream;
use otter_shared_platform::ProcSpec;
use otter_shared_termstate::{Mark, MarkState};
use otter_shared_toolhub::Tool;

const READY: &str = "READY>";
const WAIT: Duration = Duration::from_secs(20);
const TICK: Duration = Duration::from_millis(10);
const SETTLE: Duration = Duration::from_millis(80);

struct Shell {
    tool: Arc<Tool>,
    _home: tempfile::TempDir,
}

impl Drop for Shell {
    fn drop(&mut self) {
        self.tool.kill();
    }
}

fn hooks() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../runtime/assets/shellhooks/posix")
}

fn shells() -> Vec<String> {
    ["/bin/zsh", "/bin/bash"]
        .into_iter()
        .map(String::from)
        .chain(std::env::var("OTTER_TEST_BASH").ok())
        .filter(|p| Path::new(p).exists())
        .collect()
}

fn is_zsh(shell: &str) -> bool {
    shell.ends_with("zsh")
}

impl Shell {
    fn open(shell: &str, zshrc: &str, bashrc: &str) -> Self {
        let home = tempfile::tempdir().unwrap();
        std::fs::write(
            home.path().join(".zshrc"),
            format!("PS1='{READY} '\n{zshrc}\n"),
        )
        .unwrap();
        std::fs::write(
            home.path().join(".bash_profile"),
            format!("PS1='{READY} '\n{bashrc}\n"),
        )
        .unwrap();
        let dir = home.path().to_str().unwrap().to_string();
        let mut args = vec![shell.to_string()];
        let mut env = vec![
            format!("HOME={dir}"),
            format!("OTTERMINAL_HOME={dir}"),
            "PATH=/usr/bin:/bin:/usr/sbin:/sbin".to_string(),
            "TERM=xterm-256color".to_string(),
        ];
        if is_zsh(shell) {
            env.push(format!("ZDOTDIR={}", hooks().join("zdotdir").display()));
        } else {
            args.push("--rcfile".into());
            args.push(hooks().join("bash-hook.sh").display().to_string());
        }
        args.push("-i".into());
        let term = otter_shared_platform::current()
            .pty
            .start(
                ProcSpec {
                    path: shell.into(),
                    args,
                    env,
                    dir,
                },
                100,
                30,
            )
            .unwrap();
        let tool = Tool::on_term("t", "t", term, false, None, None, Stream::new(1 << 20));
        tool.spawn_reader();
        let s = Self { tool, _home: home };
        s.ready(1);
        s
    }

    fn text(&self) -> String {
        self.tool.screen_text(0).unwrap()
    }

    fn until(&self, what: &str, ok: impl Fn(&Self) -> bool) {
        let end = Instant::now() + WAIT;
        while !ok(self) {
            assert!(
                Instant::now() < end,
                "{what}\n{}\n{:?}",
                self.text(),
                self.tool.marks()
            );
            std::thread::sleep(TICK);
        }
    }

    fn prompts(&self) -> usize {
        self.text().matches(READY).count()
    }

    fn ready(&self, n: usize) {
        self.until("프롬프트가 오지 않았다", |s| {
            s.prompts() >= n && s.text().trim_end().ends_with(READY)
        });
        std::thread::sleep(SETTLE);
    }

    fn keys(&self, k: &str) {
        self.tool.write(k.as_bytes()).unwrap();
    }

    fn run(&self, line: &str) {
        let n = self.prompts();
        self.keys(&format!("{line}\r"));
        self.ready(n + 1);
    }

    fn start(&self, line: &str) -> usize {
        let n = self.prompts();
        let open = self.tool.marks().len();
        self.keys(&format!("{line}\r"));
        self.until("명령이 시작하지 않았다", |s| {
            s.tool.marks().len() > open
        });
        std::thread::sleep(3 * SETTLE);
        n
    }

    fn last(&self) -> Mark {
        self.tool.marks().last().unwrap().clone()
    }

    fn results(&self) -> Vec<(MarkState, Option<i32>)> {
        self.tool
            .marks()
            .iter()
            .map(|m| (m.state, m.code))
            .collect()
    }
}

fn each(f: impl Fn(&str, Shell)) {
    for sh in shells() {
        f(&sh, Shell::open(&sh, "", ""));
    }
}

#[test]
fn exit_codes_become_states() {
    each(|sh, s| {
        for l in ["true", "false", "no_such_command_x"] {
            s.run(l);
        }
        assert_eq!(
            s.results(),
            [
                (MarkState::Done, Some(0)),
                (MarkState::Failed, Some(1)),
                (MarkState::Failed, Some(127)),
            ],
            "{sh}"
        );
    });
}

#[test]
fn job_notice_moves_the_next_command_to_its_new_prompt() {
    for sh in shells().iter().filter(|s| is_zsh(s)) {
        let s = Shell::open(sh, "", "");
        s.run("sleep 0.6 &");
        let n = s.prompts();
        s.keys("tr");
        s.until("작업 완료 알림이 오지 않았다", |s| {
            s.text().contains("done") && s.prompts() > n
        });
        std::thread::sleep(SETTLE);
        s.keys("ue\r");
        s.ready(n + 2);
        let start = s.last().start.unwrap();
        let text = s.text();
        let line = text.lines().nth(start.line as usize).unwrap();
        assert_eq!(line.trim_end(), format!("{READY} true"), "{text}");
        assert!(
            !text
                .lines()
                .skip(start.line as usize)
                .any(|l| l.contains("done")),
            "{text}"
        );
    }
}

#[test]
fn prompts_without_command_leave_no_mark() {
    each(|sh, s| {
        s.run("");
        for typed in ["abc", "echo 'open\r"] {
            let n = s.prompts();
            s.keys(typed);
            std::thread::sleep(3 * SETTLE);
            s.keys("\x03");
            s.ready(n + 1);
        }
        s.run(")");
        assert_eq!(s.results(), [], "{sh}\n{}", s.text());
        s.run("true");
        assert_eq!(s.results(), [(MarkState::Done, Some(0))], "{sh}");
    });
}

#[test]
fn signals_become_interrupted() {
    each(|sh, s| {
        for (key, code) in [("\x03", 130), ("\x1c", 131)] {
            let n = s.start("sleep 30");
            s.keys(key);
            s.ready(n + 1);
            let m = s.last();
            assert_eq!(
                (m.state, m.code),
                (MarkState::Interrupted, Some(code)),
                "{sh}"
            );
            assert_eq!(m.interrupt_key, key == "\x03", "{sh}");
        }
    });
}

#[test]
fn suspended_and_resumed_are_two_marks() {
    each(|sh, s| {
        let n = s.start("sleep 30");
        s.keys("\x1a");
        s.ready(n + 1);
        assert_eq!(s.last().state, MarkState::Paused, "{sh}");
        let n = s.start("fg");
        s.keys("\x03");
        s.ready(n + 1);
        let states: Vec<_> = s.tool.marks().iter().map(|m| m.state).collect();
        assert_eq!(states, [MarkState::Paused, MarkState::Interrupted], "{sh}");
    });
}

#[test]
fn program_that_handles_interrupt_is_done() {
    each(|sh, s| {
        let n = s.start("sh -c 'trap \"exit 0\" INT; sleep 30 & wait'");
        s.keys("\x03");
        s.ready(n + 1);
        let m = s.last();
        assert_eq!((m.state, m.interrupt_key), (MarkState::Done, true), "{sh}");
    });
}

#[test]
fn escape_and_arrows_do_not_change_state() {
    each(|sh, s| {
        let n = s.start("sleep 2");
        s.keys("\x1b");
        s.keys("\x1b[A");
        s.keys("\x15");
        s.until("끝나지 않았다", |s| {
            s.last().state != MarkState::Running
        });
        let m = s.last();
        assert_eq!((m.state, m.interrupt_key), (MarkState::Done, false), "{sh}");
        s.until("프롬프트", |s| s.prompts() > n);
    });
}

#[test]
fn plain_nested_shell_is_one_command() {
    each(|sh, s| {
        s.keys("PS1='in: ' ENV= /bin/sh\r");
        s.until("안쪽 셸", |s| s.text().trim_end().ends_with("in:"));
        s.keys("false\r");
        std::thread::sleep(3 * SETTLE);
        assert_eq!(s.results(), [(MarkState::Running, None)], "{sh}");
        let n = s.prompts();
        s.keys("exit 0\r");
        s.ready(n + 1);
        assert_eq!(s.results(), [(MarkState::Done, Some(0))], "{sh}");
    });
}

#[test]
fn nested_hooked_shell_stacks() {
    each(|sh, s| {
        let inner = if is_zsh(sh) {
            "/bin/zsh -i".to_string()
        } else {
            format!(
                "{sh} --rcfile {} -i",
                hooks().join("bash-hook.sh").display()
            )
        };
        s.run(&inner);
        s.run("false");
        s.run("exit 0");
        let got: Vec<_> = s.tool.marks().iter().map(|m| (m.depth, m.state)).collect();
        assert_eq!(
            got[..2],
            [(0, MarkState::Done), (1, MarkState::Failed)],
            "{sh}"
        );
    });
}

#[test]
fn killed_shell_leaves_unknown() {
    each(|sh, s| {
        s.keys("kill -9 $$\r");
        s.until("닫히지 않았다", |s| {
            s.tool
                .marks()
                .last()
                .is_some_and(|m| m.state == MarkState::Unknown)
        });
        assert_eq!(s.results(), [(MarkState::Unknown, None)], "{sh}");
    });
}

#[test]
fn mark_covers_prompt_and_output() {
    each(|sh, s| {
        s.run("printf 'one\\ntwo\\n'");
        let m = s.last();
        let (start, out, end) = (m.start.unwrap(), m.out.unwrap(), m.end.unwrap());
        let text = s.text();
        let lines: Vec<&str> = text.lines().collect();
        let at = |l: u64| lines[usize::try_from(l).unwrap()];
        assert!(at(start.line).starts_with(READY), "{sh}: {m:?}\n{text}");
        assert_eq!((at(out.line), at(out.line + 1)), ("one", "two"), "{sh}");
        assert_eq!(end.line, out.line + 2, "{sh}");
        assert!(at(end.line).starts_with(READY), "{sh}");
    });
}

#[test]
fn user_prompt_hook_sees_real_status() {
    for sh in shells() {
        let s = Shell::open(
            &sh,
            "precmd() { print -r -- \"S=$?\" }",
            "PROMPT_COMMAND='echo \"S=$?\";'",
        );
        s.run("false");
        assert!(s.text().contains("S=1"), "{sh}\n{}", s.text());
        s.run("sh -c 'exit 7'");
        assert!(s.text().contains("S=7"), "{sh}\n{}", s.text());
        assert_eq!(s.last().code, Some(7), "{sh}");
    }
}

#[test]
fn prompt_status_escape_is_kept() {
    for sh in shells().into_iter().filter(|s| !is_zsh(s)) {
        let s = Shell::open(&sh, "", "PS1='<$?> READY> '");
        s.run("(exit 7)");
        assert!(s.text().contains("<7> READY>"), "{sh}\n{}", s.text());
    }
}

#[test]
fn user_debug_trap_is_kept() {
    for sh in shells().into_iter().filter(|s| !is_zsh(s)) {
        let s = Shell::open(&sh, "", "trap 'SEEN=yes' DEBUG");
        s.run("true");
        s.run("echo \"seen=$SEEN\"");
        assert!(s.text().contains("seen=yes"), "{sh}\n{}", s.text());
        let old = std::process::Command::new(&sh)
            .args(["-c", "[ ${BASH_VERSINFO[0]}${BASH_VERSINFO[1]} -lt 44 ]"])
            .status()
            .unwrap()
            .success();
        assert_eq!(s.results().is_empty(), old, "{sh}");
    }
}

#[test]
fn last_argument_variable_is_kept() {
    each(|sh, s| {
        s.run("true one two; echo \"last=$_\"");
        assert!(s.text().contains("\nlast=two"), "{sh}\n{}", s.text());
    });
}

#[test]
fn command_text_is_not_sent() {
    each(|sh, s| {
        s.run("true SECRET_TOKEN");
        let raw = String::from_utf8_lossy(&s.tool.stream().unwrap().snapshot().0).into_owned();
        for part in raw.split("\x1b]133;").skip(1) {
            let body = part.split('\x07').next().unwrap();
            assert!(!body.contains("SECRET"), "{sh}: {body}");
        }
    });
}

#[test]
fn every_start_signal_has_its_own_number() {
    each(|sh, s| {
        for _ in 0..3 {
            s.run("true");
        }
        let n: Vec<_> = s.tool.marks().iter().map(|m| m.n).collect();
        assert_eq!(n, [Some(1), Some(2), Some(3)], "{sh}");
    });
}
