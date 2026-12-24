use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use otter_webserver_action as action;
use otter_webserver_apierr as apierr;
use serde_json::json;

use super::attnenv::{Env, tracked_tweaked};
use super::fsenv::{Res, get, upload};
use crate::term_attach::{ATTACH_KEEP, TermAttach, attach_answer, insert_text, safe_name};

struct Tabs {
    env: Env,
    root: PathBuf,
    _tmp: tempfile::TempDir,
}

fn tabs() -> Tabs {
    let tmp = tempfile::tempdir().unwrap();
    let attach = TermAttach::new(tmp.path(), Path::new("/data"));
    let root = attach.root().to_path_buf();
    let env = tracked_tweaked(&["p1", "p2"], |_| {}, |s| s.attach = attach);
    env.io.set_foreground("p1", "claude");
    env.io.set_foreground("p2", "claude");
    Tabs {
        env,
        root,
        _tmp: tmp,
    }
}

impl Tabs {
    async fn put(&self, query: &str, name: &str, values: &[(&str, &str)]) -> Res {
        let target = format!("/api/upload?{query}");
        upload(&self.env.srv, &target, name, b"PNG", values).await
    }

    fn batch(&self, tool: &str, batch: &str) -> PathBuf {
        self.root.join(tool).join(batch)
    }
}

fn text(p: &Path) -> String {
    p.to_string_lossy().into_owned()
}

fn set_age(p: &Path, age: Duration) {
    let f = std::fs::File::open(p).unwrap();
    f.set_modified(SystemTime::now() - age).unwrap();
}

#[tokio::test]
async fn only_a_tab_showing_an_agent_can_attach() {
    let t = tabs();
    for (shown, ok) in [
        ("claude", true),
        ("codex", true),
        ("omp", true),
        ("docker", false),
        ("vim", false),
        ("", false),
    ] {
        t.env.io.set_foreground("p1", shown);
        let r = get(&t.env.srv, "/api/cwd?tool=p1").await;
        let want = if ok {
            json!({"ok": true})
        } else {
            json!({"ok": false, "why": "upload_no_agent"})
        };
        assert_eq!(r.json()["actions"]["term.attach"], want, "{shown}");
    }
    for target in ["/api/cwd", "/api/cwd?tool=nope"] {
        let r = get(&t.env.srv, target).await;
        assert_eq!(r.json()["actions"]["term.attach"]["ok"], false, "{target}");
    }
}

#[test]
fn the_refusal_is_in_the_catalog() {
    assert!(attach_answer(true).ok);
    let no = attach_answer(false);
    assert_eq!(
        (no.ok, no.status, no.why.as_str()),
        (false, 409, apierr::CODE_UPLOAD_NO_AGENT)
    );
    assert!(action::may_give(
        &action::catalog(),
        action::TERM_ATTACH,
        &no.why
    ));
}

#[tokio::test]
async fn an_attached_file_lands_in_a_private_folder() {
    let t = tabs();
    let r = t.put("tool=p1&attach=b1", "image.png", &[]).await;
    assert_eq!(r.status, 200, "{}", r.text());
    let at = t.batch("p1", "b1").join("image.png");
    let out = r.json();
    assert_eq!(out["name"], "image.png");
    assert_eq!(out["size"], 3);
    assert_eq!(out["path"], text(&at));
    assert_eq!(out["insert"], text(&at));
    assert_eq!(std::fs::read(&at).unwrap(), b"PNG");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = |p: &Path| std::fs::metadata(p).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(&at), 0o600);
        for d in [t.batch("p1", "b1"), t.root.join("p1"), t.root.clone()] {
            assert_eq!(mode(&d), 0o700, "{}", d.display());
        }
    }
}

#[tokio::test]
async fn the_same_name_in_a_batch_gets_a_number() {
    let t = tabs();
    for (name, want) in [
        ("a b.png", "a_b.png"),
        ("a'b.png", "a_b-1.png"),
        ("a_b.png", "a_b-2.png"),
    ] {
        let r = t.put("tool=p1&attach=b1", name, &[]).await;
        assert_eq!(r.json()["name"], want, "{}", r.text());
    }
    let r = t.put("tool=p1&attach=b2", "a b.png", &[]).await;
    assert_eq!(r.json()["name"], "a_b.png");
}

#[tokio::test]
async fn a_dropped_folder_keeps_its_inside_and_inserts_only_its_own_path() {
    let t = tabs();
    let top = t.batch("p1", "b1").join("my_dir");
    for (rel, at) in [
        ("my dir/a b.txt", "a b.txt"),
        ("my dir/sub dir/c.txt", "sub dir/c.txt"),
    ] {
        let r = t
            .put("tool=p1&attach=b1", "x.txt", &[("relPath", rel)])
            .await;
        assert_eq!(r.status, 200, "{}", r.text());
        assert_eq!(r.json()["insert"], text(&top));
        assert_eq!(std::fs::read(top.join(at)).unwrap(), b"PNG");
    }
    let r = t
        .put("tool=p1&attach=b1", "x.txt", &[("relPath", "one file.txt")])
        .await;
    let one = t.batch("p1", "b1").join("one_file.txt");
    assert_eq!(r.json()["insert"], text(&one));
    assert!(one.is_file());
}

#[tokio::test]
async fn a_path_out_of_the_batch_is_refused() {
    let t = tabs();
    let r = t
        .put(
            "tool=p1&attach=b1",
            "x.txt",
            &[("relPath", "top/../../../out.txt")],
        )
        .await;
    assert_eq!(r.status, 400, "{}", r.text());
    assert!(!t.root.join("out.txt").exists());
}

#[tokio::test]
async fn a_bad_batch_or_a_shell_tab_leaves_nothing() {
    let t = tabs();
    let long = "a".repeat(33);
    for batch in ["..", "a%2Fb", "a.b", "%20", long.as_str()] {
        let r = t
            .put(&format!("tool=p1&attach={batch}"), "a.png", &[])
            .await;
        assert_eq!(r.status, 400, "{batch}");
    }
    t.env.io.set_foreground("p1", "vim");
    for tool in ["p1", "nope", ""] {
        let r = t.put(&format!("tool={tool}&attach=b1"), "a.png", &[]).await;
        assert_eq!(r.status, 409, "{tool}");
        assert_eq!(r.header("X-Error-Code"), apierr::CODE_UPLOAD_NO_AGENT);
    }
    assert!(!t.root.exists());
}

#[tokio::test]
async fn an_upload_without_attach_has_no_insert() {
    let t = tabs();
    let dir = tempfile::tempdir().unwrap();
    let query = format!("dir={}", super::fsenv::qe(&text(dir.path())));
    let r = t.put(&query, "a.txt", &[]).await;
    assert_eq!(r.status, 200, "{}", r.text());
    assert!(r.json().get("insert").is_none());
    assert!(!t.root.exists());
}

#[cfg(unix)]
#[tokio::test]
async fn a_folder_someone_else_prepared_is_not_used() {
    use std::os::unix::fs::PermissionsExt;
    let loose = |p: &Path| {
        std::fs::create_dir(p).unwrap();
        std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o755)).unwrap();
    };
    let link = |p: &Path| {
        let to = p.with_file_name("elsewhere");
        std::fs::create_dir(&to).unwrap();
        std::fs::set_permissions(&to, std::fs::Permissions::from_mode(0o700)).unwrap();
        std::fs::create_dir(to.join("gone")).unwrap();
        std::os::unix::fs::symlink(&to, p).unwrap();
    };
    let plain = |p: &Path| std::fs::write(p, b"").unwrap();
    let makes: [&dyn Fn(&Path); 3] = [&loose, &link, &plain];
    for (i, make) in makes.iter().enumerate() {
        let t = tabs();
        make(&t.root);
        let r = t.put("tool=p1&attach=b1", "a.png", &[]).await;
        assert_eq!(r.status, 403, "{i}: {}", r.text());
        assert!(!t.root.join("p1").exists(), "{i}");
        t.env.srv.attach.drop_dead(|_| false);
        t.env.srv.attach.expire(SystemTime::now() + ATTACH_KEEP * 2);
        if i == 1 {
            assert!(t.root.join("gone").exists());
        }
    }
}

#[test]
fn names_keep_only_safe_letters() {
    let long = format!("{}.{}", "가".repeat(100), "x".repeat(40));
    let cut = format!("{}.{}", "가".repeat(60), "x".repeat(16));
    for (name, want) in [
        ("image.png", "image.png"),
        (
            "스크린샷 2026-12-25 오후 3.04.png",
            "스크린샷_2026-12-25_오후_3.04.png",
        ),
        ("it's \"q\" $(x);\n.png", "it_s__q____x___.png"),
        (".env", "env"),
        ("..", "file"),
        ("", "file"),
        ("a.", "a"),
        ("Makefile", "Makefile"),
        (long.as_str(), cut.as_str()),
    ] {
        assert_eq!(safe_name(name), want, "{name}");
    }
}

#[test]
fn a_path_with_a_space_is_quoted() {
    let base = Path::new("base");
    let out = |p: &Path| insert_text(base, &text(p));
    assert_eq!(out(&base.join("a.png")), text(&base.join("a.png")));
    assert_eq!(
        out(&base.join("top").join("in side").join("c.txt")),
        text(&base.join("top"))
    );
    let spaced = Path::new("John Smith");
    assert_eq!(
        insert_text(spaced, &text(&spaced.join("a.png"))),
        format!("\"{}\"", text(&spaced.join("a.png")))
    );
}

#[test]
fn each_data_folder_has_its_own_place() {
    let tmp = tempfile::tempdir().unwrap();
    let root = |d: &str| {
        TermAttach::new(tmp.path(), Path::new(d))
            .root()
            .to_path_buf()
    };
    assert_eq!(root("/a"), root("/a"));
    assert_ne!(root("/a"), root("/b"));
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn a_gone_tab_takes_its_files_with_it() {
    let t = tabs();
    for tool in ["p1", "p2"] {
        let r = t.put(&format!("tool={tool}&attach=b1"), "a.png", &[]).await;
        assert_eq!(r.status, 200, "{}", r.text());
    }
    let stop = tokio_util::sync::CancellationToken::new();
    t.env.srv.start_tool_prune(stop.clone());
    t.env.io.set_has("p1", false);
    t.env.srv.kick_tool_prune();
    assert!(gone_in_time(&t.root.join("p1")).await);
    stop.cancel();
    assert!(t.batch("p2", "b1").join("a.png").exists());
}

async fn gone_in_time(p: &Path) -> bool {
    for _ in 0..400 {
        if !p.exists() {
            return true;
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
    false
}

#[tokio::test]
async fn a_batch_lives_seven_days() {
    let t = tabs();
    let day = Duration::from_secs(24 * 60 * 60);
    assert_eq!(ATTACH_KEEP, day * 7);
    assert_eq!(t.env.srv.attach.expire(SystemTime::now()), None);
    for batch in ["old", "new"] {
        t.put(&format!("tool=p1&attach={batch}"), "a.png", &[])
            .await;
    }
    set_age(&t.batch("p1", "old"), day * 7);
    set_age(&t.batch("p1", "new"), day * 5);
    let due = t.env.srv.attach.expire(SystemTime::now()).unwrap();
    assert!(!t.batch("p1", "old").exists());
    assert!(t.batch("p1", "new").exists());
    assert!(due <= day * 2 && due > day, "{due:?}");
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
async fn the_server_wakes_when_a_batch_is_due() {
    let t = tabs();
    t.put("tool=p1&attach=b1", "a.png", &[]).await;
    let left = Duration::from_millis(500);
    set_age(&t.batch("p1", "b1"), ATTACH_KEEP - left);
    let stop = tokio_util::sync::CancellationToken::new();
    t.env.srv.start_tool_prune(stop.clone());
    assert!(gone_in_time(&t.batch("p1", "b1")).await);
    stop.cancel();
}
