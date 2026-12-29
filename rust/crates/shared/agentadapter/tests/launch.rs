use std::cell::Cell;
use std::fs;
use std::path::{Path, PathBuf};

use otter_shared_agentadapter::{LaunchCtx, LaunchPlan, Version, get, parse_version};
use otter_shared_otterenv::ENV_TOOL_ID;
use tempfile::TempDir;

const QUEUE: Version = (0, 149, 0);
const LATEST: Version = (0, 180, 0);

struct Box_ {
    _root: TempDir,
    home: PathBuf,
    user: PathBuf,
    env: Vec<(String, String)>,
}

fn boxed() -> Box_ {
    let root = tempfile::tempdir().unwrap();
    let base = root.path().canonicalize().unwrap();
    let home = base.join("otter");
    let user = base.join("user");
    let suffix = std::env::consts::EXE_SUFFIX;
    for (dir, files) in [
        (home.join("bin"), vec![format!("otterctl{suffix}")]),
        (
            home.join("bin/agent-hooks"),
            vec![
                "omp-ext.mjs".to_owned(),
                "pi-ext.mjs".to_owned(),
                "omp-config.yml".to_owned(),
            ],
        ),
        (home.join("bin/agent-plugin"), vec![]),
        (user.join(".codex"), vec![]),
    ] {
        fs::create_dir_all(&dir).unwrap();
        for f in files {
            fs::write(dir.join(f), "x").unwrap();
        }
    }
    Box_ {
        _root: root,
        home,
        user,
        env: Vec::new(),
    }
}

impl Box_ {
    fn plan(&self, agent: &str, version: Option<Version>, args: &[&str]) -> LaunchPlan {
        self.plan_asked(agent, version, args).0
    }

    fn plan_asked(
        &self,
        agent: &str,
        version: Option<Version>,
        args: &[&str],
    ) -> (LaunchPlan, bool) {
        let args: Vec<String> = args.iter().map(|a| (*a).to_owned()).collect();
        let asked = Cell::new(false);
        let env = |k: &str| {
            self.env
                .iter()
                .find(|(n, _)| n == k)
                .map(|(_, v)| v.clone())
                .unwrap_or_default()
        };
        let ask = || {
            asked.set(true);
            version
        };
        let plan = (get(agent).unwrap().launch_plan.unwrap())(&LaunchCtx {
            home: &self.home,
            real: Path::new("/x/codex"),
            user_home: &self.user,
            args: &args,
            env: &env,
            version: &ask,
            account: None,
        })
        .unwrap();
        (plan, asked.get())
    }
}

fn joined(plan: &LaunchPlan) -> String {
    plan.args.join("\n")
}

#[test]
fn version_is_read_from_noisy_output() {
    assert_eq!(
        parse_version("WARNING: proceeding 1\ncodex-cli 0.180.0\n"),
        Some(LATEST)
    );
    assert_eq!(parse_version("codex-cli 0.149.0-alpha.3"), Some(QUEUE));
    assert_eq!(parse_version("codex-cli"), None);
    assert_eq!(parse_version(""), None);
}

#[test]
fn claude_keeps_its_own_launch() {
    assert!(get("claude").unwrap().launch_plan.is_none());
}

#[test]
fn codex_injects_every_hook_with_its_trust() {
    let b = boxed();
    let plan = b.plan("codex", Some(LATEST), &["hello"]);
    let all = joined(&plan);
    for ev in [
        "SessionStart",
        "SessionEnd",
        "UserPromptSubmit",
        "PreToolUse",
        "PostToolUse",
        "PermissionRequest",
        "PreCompact",
        "PostCompact",
        "SubagentStart",
        "SubagentStop",
        "Stop",
        "Interrupt",
    ] {
        assert!(all.contains(&format!("hooks.{ev}=")), "{ev}\n{all}");
    }
    assert_eq!(all.matches("trusted_hash=\"sha256:").count(), 15);
    for (event, index, call) in [
        ("SessionStart", "session_start:0:1", "agent-context codex"),
        ("PostToolUse", "post_tool_use:0:1", "ctx-hook codex"),
        (
            "UserPromptSubmit",
            "user_prompt_submit:0:1",
            "ctx-hook codex",
        ),
    ] {
        let hook = plan
            .args
            .iter()
            .find(|a| a.starts_with(&format!("hooks.{event}=")))
            .unwrap();
        assert!(hook.contains(call), "{hook}");
        assert_eq!(
            hook.contains("additionalContextLimit=0"),
            event == "SessionStart",
            "{hook}"
        );
        assert!(all.contains(index), "{index}");
    }
    assert!(!all.contains("notify="));
    assert!(!all.contains("bypass"));
    assert!(all.contains("--no-daemon"));
}

fn mcp_of(plan: &LaunchPlan) -> Option<&str> {
    plan.args
        .iter()
        .find_map(|a| a.strip_prefix("mcp_servers.otterminal="))
}

#[test]
fn codex_gets_the_tools_and_the_queue() {
    let mut b = boxed();
    assert_eq!(mcp_of(&b.plan("codex", Some(LATEST), &[])), None);
    b.env.push((ENV_TOOL_ID.to_owned(), "t\"1".to_owned()));
    let plan = b.plan("codex", Some(LATEST), &["hello"]);
    let mcp = mcp_of(&plan).unwrap();
    assert!(
        mcp.contains(r#"args=["chat-mcp","--queue","codex","/x/codex"]"#),
        "{mcp}"
    );
    assert!(mcp.contains(r#"default_tools_approval_mode="approve""#));
    assert!(mcp.contains(r#""OTTERMINAL_TOOL_ID"="t\"1""#), "{mcp}");
    let origin = serde_json::json!(b.user.join(".codex")).to_string();
    assert!(mcp.contains(&format!(r#""CODEX_HOME"={origin}"#)), "{mcp}");
    assert!(mcp_of(&b.plan("codex", Some((0, 148, 0)), &[])).is_none());
}

#[test]
fn own_todo_is_off_only_where_ours_is_there() {
    let mut b = boxed();
    let off = "tools.update_plan.enabled=false";
    let config = format!(
        "--config={}",
        b.home.join("bin/agent-hooks/omp-config.yml").display()
    );
    assert!(!joined(&b.plan("codex", Some(LATEST), &[])).contains(off));
    assert!(!b.plan("omp", None, &[]).args.contains(&config));
    b.env.push((ENV_TOOL_ID.to_owned(), "t1".to_owned()));
    assert!(joined(&b.plan("codex", Some(LATEST), &[])).contains(off));
    assert!(b.plan("omp", None, &[]).args.contains(&config));
    fs::remove_file(b.home.join("bin/agent-hooks/omp-config.yml")).unwrap();
    assert!(!joined(&b.plan("omp", None, &[])).contains("--config"));
}

#[test]
fn codex_queue_command() {
    let queue = get("codex").unwrap().queue.unwrap();
    assert_eq!(
        queue(Path::new("/x/codex"), "s1", "-하나\n둘"),
        ["/x/codex", "queue", "--thread=s1", "--message=-하나\n둘"]
    );
    let dir = tempfile::tempdir().unwrap();
    let cmd = dir.path().join("codex.cmd");
    let text = |p: &Path| p.to_string_lossy().into_owned();
    assert_eq!(queue(&cmd, "s", "t")[0], text(&cmd));
    let script = dir.path().join("node_modules/@openai/codex/bin/codex.js");
    fs::create_dir_all(script.parent().unwrap()).unwrap();
    fs::write(&script, "").unwrap();
    let got = queue(&cmd, "s", "t");
    assert_eq!(got[0], "node");
    assert_eq!(Path::new(&got[1]), script);
    assert_eq!(got[2], "queue");
}

#[test]
fn codex_no_daemon_only_where_it_is_known_and_unset() {
    let b = boxed();
    for (v, args, want) in [
        (QUEUE, vec![], false),
        ((0, 160, 0), vec![], true),
        (LATEST, vec!["--no-daemon"], false),
        (LATEST, vec!["--remote", "unix://"], false),
        (LATEST, vec!["--remote=unix://"], false),
        (LATEST, vec!["--cloud"], false),
    ] {
        let plan = b.plan("codex", Some(v), &args);
        assert_eq!(
            plan.args.iter().any(|a| a == "--no-daemon"),
            want,
            "{v:?} {args:?}"
        );
    }
}

#[test]
fn old_or_unknown_codex_falls_back_to_notify() {
    let b = boxed();
    for v in [Some((0, 148, 0)), Some((0, 50, 0)), None] {
        let plan = b.plan("codex", v, &[]);
        assert_eq!(plan.args.len(), 2, "{v:?}");
        assert_eq!(plan.args[0], "-c");
        assert!(plan.args[1].starts_with("notify=["), "{v:?}");
        assert!(plan.args[1].ends_with(r#","notify","codex"]"#), "{v:?}");
        assert!(plan.env.is_empty(), "{v:?}");
    }
}

#[test]
fn codex_subcommands_are_left_alone() {
    let b = boxed();
    for args in [
        vec!["login", "status"],
        vec!["exec", "hi"],
        vec!["e", "hi"],
        vec!["review"],
        vec!["mcp", "list"],
        vec!["-m", "gpt", "exec", "hi"],
        vec!["--model=gpt", "exec"],
        vec!["queue", "--thread", "x"],
        vec!["--version"],
        vec!["-h"],
        vec!["resume", "--help"],
    ] {
        let (plan, asked) = b.plan_asked("codex", Some(LATEST), &args);
        assert_eq!(plan, LaunchPlan::default(), "{args:?}");
        assert!(!asked, "{args:?}");
    }
    for args in [
        vec![],
        vec!["fix exec"],
        vec!["resume", "id"],
        vec!["fork", "--last"],
        vec!["-m", "exec"],
        vec!["--", "exec"],
    ] {
        assert!(
            !b.plan("codex", Some(LATEST), &args).args.is_empty(),
            "{args:?}"
        );
    }
}

#[test]
fn missing_otterctl_injects_nothing() {
    let b = boxed();
    fs::remove_file(
        b.home
            .join("bin")
            .join(format!("otterctl{}", std::env::consts::EXE_SUFFIX)),
    )
    .unwrap();
    assert_eq!(b.plan("codex", Some(LATEST), &[]), LaunchPlan::default());
}

#[test]
fn extension_agents_get_their_file() {
    let b = boxed();
    for agent in ["omp", "pi"] {
        let file = b.home.join(format!("bin/agent-hooks/{agent}-ext.mjs"));
        let plan = b.plan(agent, None, &["hello there"]);
        assert_eq!(plan.args[0], "-e");
        assert_eq!(Path::new(&plan.args[1]), file);
        assert!(!joined(&plan).contains("--hook"));
        fs::remove_file(&file).unwrap();
        assert!(!joined(&b.plan(agent, None, &[])).contains("-e"), "{agent}");
    }
    for agent in ["omp", "pi"] {
        assert!(!joined(&b.plan(agent, None, &[])).contains("--plugin-dir"));
    }
}

#[test]
fn pi_words_that_look_like_subcommands_are_left_alone() {
    let b = boxed();
    for args in [
        vec!["list"],
        vec!["auth", "check"],
        vec!["mcp"],
        vec!["new-thing"],
    ] {
        assert_eq!(b.plan("pi", None, &args), LaunchPlan::default(), "{args:?}");
    }
    for args in [
        vec![],
        vec!["Fix it"],
        vec!["fix it"],
        vec!["@a.md"],
        vec!["--session", "x"],
    ] {
        assert!(!b.plan("pi", None, &args).args.is_empty(), "{args:?}");
    }
}

#[test]
fn omp_help_and_subcommands_are_left_alone() {
    let b = boxed();
    for args in [
        vec!["--version"],
        vec!["-h"],
        vec!["config", "list"],
        vec!["usage"],
    ] {
        assert_eq!(
            b.plan("omp", None, &args),
            LaunchPlan::default(),
            "{args:?}"
        );
    }
}

#[cfg(unix)]
mod overlay {
    use super::*;
    use std::os::unix::fs::symlink;

    fn var<'p>(plan: &'p LaunchPlan, key: &str) -> Option<&'p str> {
        plan.env
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.as_str())
    }

    impl Box_ {
        fn codex(&self) -> PathBuf {
            self.user.join(".codex")
        }

        fn overlay(&self) -> PathBuf {
            let plan = self.plan("codex", Some(LATEST), &[]);
            PathBuf::from(var(&plan, "CODEX_HOME").expect("CODEX_HOME"))
        }
    }

    #[test]
    fn links_everything_but_skills() {
        let b = boxed();
        let o = b.codex();
        fs::write(o.join("config.toml"), "model = \"x\"\n").unwrap();
        fs::write(o.join("notes.txt"), "mine").unwrap();
        fs::create_dir_all(o.join("skills/mine")).unwrap();
        let v = b.overlay();
        assert!(v.starts_with(&b.home));
        for name in [
            "auth.json",
            "auth.lock",
            "config.toml",
            "history.jsonl",
            "installation_id",
            "session_index.jsonl",
            "AGENTS.md",
            "sessions",
            "archived_sessions",
            "thread-writer-locks",
            "session_index.jsonl.lock",
            "tui-thread-reference-capabilities",
            "notes.txt",
            "skills/mine",
        ] {
            assert_eq!(fs::read_link(v.join(name)).unwrap(), o.join(name), "{name}");
        }
        assert!(!fs::symlink_metadata(v.join("skills")).unwrap().is_symlink());
        for dir in ["sessions", "archived_sessions", "thread-writer-locks"] {
            assert!(o.join(dir).is_dir(), "{dir}");
        }
        assert_eq!(fs::read(o.join("config.toml")).unwrap(), b"model = \"x\"\n");
        assert!(!o.join("auth.json").exists());
    }

    fn our_skill(b: &Box_) -> PathBuf {
        let dir = b
            .home
            .join("bin/agent-hooks/codex-skills/otterminal-migration");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("SKILL.md"), "ours").unwrap();
        dir
    }

    #[test]
    fn handoff_skill_is_added_and_yields_to_the_users_own() {
        let b = boxed();
        let ours = our_skill(&b);
        let at = b.overlay().join("skills/otterminal-migration");
        assert_eq!(fs::read_link(&at).unwrap(), ours);
        assert!(!joined(&b.plan("codex", Some(LATEST), &[])).contains("--no-skill"));
        let mine = b.codex().join("skills/otterminal-migration");
        fs::create_dir_all(&mine).unwrap();
        b.overlay();
        assert_eq!(fs::read_link(&at).unwrap(), mine);
        assert!(joined(&b.plan("codex", Some(LATEST), &[])).contains("--no-skill"));
        fs::remove_dir(&mine).unwrap();
        b.overlay();
        assert_eq!(fs::read_link(&at).unwrap(), ours);
        assert!(!b.codex().join("skills/otterminal-migration").exists());
    }

    #[test]
    fn without_an_overlay_the_hooks_know_there_is_no_skill() {
        let b = boxed();
        our_skill(&b);
        fs::write(
            b.codex().join("config.toml"),
            "cli_auth_credentials_store = \"keyring\"\n",
        )
        .unwrap();
        let all = joined(&b.plan("codex", Some(LATEST), &[]));
        assert!(all.contains("agent-context codex --no-skill"), "{all}");
        assert!(all.contains("ctx-hook codex --no-skill"), "{all}");
    }

    #[test]
    fn sqlite_home_stays_with_the_user() {
        let mut b = boxed();
        let plan = b.plan("codex", Some(LATEST), &[]);
        assert_eq!(var(&plan, "CODEX_SQLITE_HOME"), b.codex().to_str());
        b.env.push(("CODEX_SQLITE_HOME".into(), "/db".into()));
        let plan = b.plan("codex", Some(LATEST), &[]);
        assert_eq!(var(&plan, "CODEX_SQLITE_HOME"), None);
    }

    #[test]
    fn second_launch_follows_changes() {
        let b = boxed();
        let o = b.codex();
        fs::create_dir_all(o.join("skills/gone")).unwrap();
        fs::write(o.join("old.txt"), "").unwrap();
        let v = b.overlay();
        fs::remove_dir(o.join("skills/gone")).unwrap();
        fs::remove_file(o.join("old.txt")).unwrap();
        fs::create_dir_all(o.join("skills/new")).unwrap();
        fs::write(o.join("later.txt"), "").unwrap();
        assert_eq!(b.overlay(), v);
        assert!(fs::symlink_metadata(v.join("skills/gone")).is_err());
        assert!(fs::symlink_metadata(v.join("old.txt")).is_err());
        assert!(v.join("skills/new").is_dir());
        assert!(v.join("later.txt").is_file());
    }

    #[test]
    fn keyring_login_keeps_the_original_folder() {
        for (text, want) in [
            ("cli_auth_credentials_store = \"keyring\"\n", false),
            ("  cli_auth_credentials_store='auto' # x\n", false),
            ("cli_auth_credentials_store = \"file\"\n", true),
            ("# cli_auth_credentials_store = \"keyring\"\n", true),
        ] {
            let b = boxed();
            fs::write(b.codex().join("config.toml"), text).unwrap();
            let plan = b.plan("codex", Some(LATEST), &[]);
            assert_eq!(var(&plan, "CODEX_HOME").is_some(), want, "{text}");
            assert!(joined(&plan).contains("hooks.Stop="), "{text}");
        }
        let b = boxed();
        let arg = "cli_auth_credentials_store=\"keyring\"";
        let plan = b.plan("codex", Some(LATEST), &["-c", arg]);
        assert_eq!(var(&plan, "CODEX_HOME"), None);
    }

    #[test]
    fn blocked_link_keeps_the_original_folder() {
        let b = boxed();
        let v = b.overlay();
        fs::remove_file(v.join("auth.json")).unwrap();
        fs::write(v.join("auth.json"), "stray").unwrap();
        let plan = b.plan("codex", Some(LATEST), &[]);
        assert_eq!(var(&plan, "CODEX_HOME"), None);
        assert_eq!(fs::read(v.join("auth.json")).unwrap(), b"stray");
    }

    #[test]
    fn nested_launch_finds_the_original_folder() {
        let mut b = boxed();
        let v = b.overlay();
        b.env
            .push(("CODEX_HOME".into(), v.to_str().unwrap().into()));
        assert_eq!(b.overlay(), v);
        assert_eq!(
            fs::read_link(v.join("auth.json")).unwrap(),
            b.codex().join("auth.json")
        );
    }

    #[test]
    fn each_original_folder_has_its_own_overlay() {
        let mut b = boxed();
        let first = b.overlay();
        let other = b.user.join("other");
        fs::create_dir_all(&other).unwrap();
        b.env
            .push(("CODEX_HOME".into(), other.to_str().unwrap().into()));
        let second = b.overlay();
        assert_ne!(first, second);
        assert_eq!(
            fs::read_link(second.join("auth.json")).unwrap(),
            other.join("auth.json")
        );
    }

    #[test]
    fn concurrent_launches_agree() {
        let b = boxed();
        for i in 0..40 {
            fs::create_dir_all(b.codex().join(format!("skills/s{i}"))).unwrap();
        }
        let (home, user) = (b.home.clone(), b.user.clone());
        let dirs: Vec<_> = (0..8)
            .map(|_| {
                let (home, user) = (home.clone(), user.clone());
                std::thread::spawn(move || {
                    let none = |_: &str| String::new();
                    let ver = || Some(LATEST);
                    let plan = (get("codex").unwrap().launch_plan.unwrap())(&LaunchCtx {
                        home: &home,
                        real: Path::new("/x/codex"),
                        user_home: &user,
                        args: &[],
                        env: &none,
                        version: &ver,
                        account: None,
                    })
                    .unwrap();
                    var(&plan, "CODEX_HOME").map(str::to_owned)
                })
            })
            .collect::<Vec<_>>()
            .into_iter()
            .map(|t| t.join().unwrap())
            .collect();
        assert!(
            dirs.iter().all(|d| d.is_some() && *d == dirs[0]),
            "{dirs:?}"
        );
        let v = PathBuf::from(dirs[0].as_ref().unwrap());
        assert_eq!(fs::read_dir(v.join("skills")).unwrap().count(), 40);
    }

    #[test]
    fn linked_skills_folder_is_followed() {
        let b = boxed();
        let dot = b.user.join("dotfiles/skills/a");
        fs::create_dir_all(&dot).unwrap();
        symlink(b.user.join("dotfiles/skills"), b.codex().join("skills")).unwrap();
        assert!(b.overlay().join("skills/a").is_dir());
    }
}
