#![cfg(unix)]

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use otter_shared_agentadapter::ext_file;
use otter_shared_otterenv as otterenv;
use tempfile::TempDir;

use super::{closed_port, env_at, run_with};
use crate::ctx::Env;
use crate::helper;

type Ran = (Vec<String>, Vec<String>);

struct Bench {
    root: TempDir,
    env: Env,
    ran: Arc<Mutex<Option<Ran>>>,
}

pub(super) fn exe(path: &Path, body: &str) {
    fs::write(path, format!("#!/bin/sh\n{body}\n")).unwrap();
    fs::set_permissions(path, fs::Permissions::from_mode(0o755)).unwrap();
}

fn bench(version_line: &str) -> Bench {
    let root = tempfile::tempdir().unwrap();
    let home = root.path().join("otter");
    let bin = home.join("bin");
    let shims = otterenv::agent_shims_dir_in(&bin);
    let hooks = otterenv::agent_hooks_dir_in(&bin);
    let real = root.path().join("real");
    let user = root.path().join("user");
    for d in [&shims, &hooks, &real, &user] {
        fs::create_dir_all(d).unwrap();
    }
    exe(&bin.join("otterctl"), "");
    for id in ["omp", "pi"] {
        fs::write(hooks.join(ext_file(id)), "").unwrap();
        exe(&real.join(id), "");
    }
    let asked = root.path().join("asked");
    exe(
        &real.join("codex"),
        &format!("echo x >> '{}'\n{version_line}", asked.display()),
    );
    let mut env = env_at(&home, closed_port());
    env.set(otterenv::ENV_HOME, home.to_str().unwrap());
    env.set("HOME", user.to_str().unwrap());
    env.set("PATH", &format!("{}:{}", shims.display(), real.display()));
    let ran = Arc::new(Mutex::new(None));
    let seen = ran.clone();
    env.shim_exec = Some(Arc::new(move |_, argv, environ| {
        *seen.lock().unwrap() = Some((argv.to_vec(), environ.to_vec()));
        7
    }));
    Bench { root, env, ran }
}

impl Bench {
    fn run(&self, cmd: &str, args: &[&str]) -> Ran {
        let (code, _, err) = run_with(&self.env, helper(cmd).unwrap(), args, b"");
        assert_eq!(code, 7, "{err}");
        self.ran.lock().unwrap().take().unwrap()
    }

    fn asked(&self) -> usize {
        fs::read_to_string(self.root.path().join("asked"))
            .unwrap_or_default()
            .lines()
            .count()
    }

    fn real(&self, cmd: &str) -> PathBuf {
        self.root.path().join("real").join(cmd)
    }
}

#[test]
fn user_args_come_last_and_unchanged() {
    let b = bench("echo codex-cli 0.180.0");
    for cmd in ["codex", "omp", "pi"] {
        let args = ["--model", "a b", "it's \"x\"", ""];
        let (argv, _) = b.run(cmd, &args);
        assert_eq!(argv[0], b.real(cmd).to_str().unwrap());
        assert_eq!(argv[argv.len() - args.len()..], args, "{cmd}");
        assert!(argv.len() > args.len() + 1, "{cmd}");
    }
}

#[test]
fn codex_gets_hooks_and_its_own_home() {
    let b = bench("echo codex-cli 0.180.0");
    let (argv, env) = b.run("codex", &[]);
    assert!(argv.iter().any(|a| a.starts_with("hooks.Stop=")));
    let home = env
        .iter()
        .rev()
        .find_map(|kv| kv.strip_prefix("CODEX_HOME="))
        .unwrap();
    assert!(Path::new(home).join("sessions").is_dir());
    assert!(b.root.path().join("user/.codex/sessions").is_dir());
}

#[test]
fn version_is_asked_once_until_the_file_changes() {
    let b = bench("echo codex-cli 0.180.0");
    b.run("codex", &[]);
    b.run("codex", &[]);
    assert_eq!(b.asked(), 1);
    let asked = b.root.path().join("asked");
    exe(
        &b.real("codex"),
        &format!("echo x >> '{}'\necho codex-cli 0.90.0 ", asked.display()),
    );
    let (argv, _) = b.run("codex", &[]);
    assert_eq!(b.asked(), 2);
    assert!(argv.iter().any(|a| a.starts_with("notify=")));
}

#[test]
fn unreadable_version_still_runs_and_is_not_remembered() {
    let b = bench("exit 3");
    for n in 1..=2 {
        let (argv, _) = b.run("codex", &["hi"]);
        assert!(argv.iter().any(|a| a.starts_with("notify=")));
        assert_eq!(argv.last().unwrap(), "hi");
        assert_eq!(b.asked(), n);
    }
}

#[test]
fn without_a_home_the_command_runs_as_typed() {
    let mut b = bench("echo codex-cli 0.180.0");
    b.env.set(otterenv::ENV_HOME, "");
    for cmd in ["codex", "omp", "pi"] {
        let (argv, _) = b.run(cmd, &["x y"]);
        assert_eq!(argv[1..], ["x y"], "{cmd}");
    }
}

fn path_of(env: &[String]) -> &str {
    env.iter()
        .rev()
        .find_map(|kv| kv.strip_prefix("PATH="))
        .unwrap()
}

#[test]
fn only_a_self_update_loses_the_shims_from_path() {
    let mut b = bench("echo codex-cli 0.180.0");
    exe(&b.real("claude"), "");
    let shims = otterenv::agent_shims_dir_in(&b.root.path().join("otter/bin"));
    let real = b.root.path().join("real");
    let full = format!(
        "/first:{0}/by-command/omp:{0}:{1}::/last",
        shims.display(),
        real.display()
    );
    b.env.set("PATH", &full);
    for cmd in ["claude", "codex", "omp", "pi"] {
        for word in ["update", "upgrade", "install"] {
            let (_, env) = b.run(cmd, &[word]);
            assert_eq!(
                path_of(&env),
                format!("/first:{}::/last", real.display()),
                "{cmd} {word}"
            );
        }
        for args in [&["hi"][..], &["-p", "update"], &[]] {
            let (_, env) = b.run(cmd, args);
            assert_eq!(path_of(&env), full, "{cmd} {args:?}");
        }
    }
    b.env.set(otterenv::ENV_HOME, "");
    let (_, env) = b.run("omp", &["update"]);
    assert_eq!(path_of(&env), full);
}

#[test]
fn a_shim_of_one_command_is_not_the_real_one() {
    let mut b = bench("echo codex-cli 0.180.0");
    let own = otterenv::agent_shims_dir_in(&b.root.path().join("otter/bin")).join("by-command/omp");
    fs::create_dir_all(&own).unwrap();
    exe(&own.join("omp"), "");
    b.env.set("PATH", own.to_str().unwrap());
    let (code, _, err) = run_with(&b.env, helper("omp").unwrap(), &[], b"");
    assert_eq!((code, err.as_str()), (127, "omp 를 찾을 수 없습니다\n"));
}
