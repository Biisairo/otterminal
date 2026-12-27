use std::path::Path;
use std::sync::Arc;

use http_body_util::BodyExt;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_git_core as core;
use serde_json::{Value, json};

use super::actions::{BranchRepo, gt_branch_repo, gt_git, jreq};
use super::harness::{q, qe};
use super::wfake::job_done;
use crate::GitServer;
use crate::job::job_succeeded;
use crate::reply::git_error;

fn put(dir: &Path, name: &str, body: &str) {
    std::fs::write(dir.join(name), body).unwrap();
}

fn commit(dir: &Path, name: &str, body: &str) {
    put(dir, name, body);
    gt_git(dir, &["add", name]);
    gt_git(dir, &["commit", "-q", "-m", &format!("add {name}")]);
}

fn oid(dir: &Path, rev: &str) -> String {
    gt_git(dir, &["rev-parse", rev]).trim().to_owned()
}

fn fixture() -> Option<BranchRepo> {
    let g = gt_branch_repo()?;
    let dir = Path::new(&g.repo);
    gt_git(dir, &["config", "user.name", "t"]);
    gt_git(dir, &["config", "user.email", "t@example.invalid"]);
    Some(g)
}

fn diverged() -> Option<BranchRepo> {
    let g = fixture()?;
    let dir = Path::new(&g.repo);
    commit(dir, "theirs.txt", "1\n");
    gt_git(dir, &["push", "-q", "origin", "main"]);
    gt_git(dir, &["reset", "-q", "--hard", "HEAD~1"]);
    commit(dir, "ours.txt", "1\n");
    Some(g)
}

async fn post(g: &BranchRepo, path: &str, extra: &str) -> (u16, Value) {
    jreq(
        &g.s,
        "POST",
        path,
        &format!(r#"{{"repo":{}{extra}}}"#, q(&g.repo)),
    )
    .await
}

fn parents(dir: &Path) -> usize {
    gt_git(dir, &["log", "-1", "--pretty=%P"])
        .split_whitespace()
        .count()
}

#[tokio::test]
async fn pull_merges_diverged_branch_without_config() {
    for extra in ["", r#","mode":"merge""#] {
        let Some(g) = diverged() else { return };
        let (code, out) = post(&g, "/api/git/pull", extra).await;
        assert_eq!(code, 200, "{extra}: {out}");
        let jb = job_done(&g.s, &out).await;
        assert!(job_succeeded(&jb), "{extra}: {jb:?}");
        let dir = Path::new(&g.repo);
        assert_eq!(parents(dir), 2, "{extra}: 머지 커밋이 아니다");
        assert!(dir.join("theirs.txt").exists() && dir.join("ours.txt").exists());
    }
}

#[tokio::test]
async fn pull_keeps_configured_rebase() {
    for (key, val) in [("pull.rebase", "true"), ("branch.main.rebase", "true")] {
        let Some(g) = diverged() else { return };
        let dir = Path::new(&g.repo);
        gt_git(dir, &["config", key, val]);
        let (_, out) = post(&g, "/api/git/pull", "").await;
        let jb = job_done(&g.s, &out).await;
        assert!(job_succeeded(&jb), "{key}: {jb:?}");
        assert_eq!(parents(dir), 1, "{key}: 설정한 rebase 를 따르지 않았다");
    }
    let Some(g) = diverged() else { return };
    let dir = Path::new(&g.repo);
    gt_git(dir, &["config", "branch.other.rebase", "true"]);
    let (_, out) = post(&g, "/api/git/pull", "").await;
    let jb = job_done(&g.s, &out).await;
    assert!(job_succeeded(&jb), "{jb:?}");
    assert_eq!(parents(dir), 2, "다른 브랜치의 설정을 따랐다");
}

#[tokio::test]
async fn pull_ff_only_offers_rebase_and_merge() {
    let Some(g) = diverged() else { return };
    let dir = Path::new(&g.repo);
    gt_git(dir, &["config", "pull.ff", "only"]);
    let (_, out) = post(&g, "/api/git/pull", "").await;
    let jb = serde_json::to_value(job_done(&g.s, &out).await).unwrap();
    assert_eq!(jb["diverged"], true, "{jb}");
    assert_eq!(jb["rejected"], false, "{jb}");
    let fixes = jb["fixes"].as_array().cloned().unwrap_or_default();
    let ids: Vec<&str> = fixes.iter().filter_map(|f| f["id"].as_str()).collect();
    assert_eq!(ids, ["fetch_rebase", "fetch_merge"], "{jb}");
    let mode = fixes[1]["body"]["mode"].as_str().unwrap_or_default();
    let (_, out) = post(&g, "/api/git/pull", &format!(r#","mode":{}"#, q(mode))).await;
    let jb = job_done(&g.s, &out).await;
    assert!(job_succeeded(&jb), "{jb:?}");
    assert_eq!(parents(dir), 2);
}

async fn stashes(s: &Arc<GitServer>, repo: &str) -> Vec<String> {
    let (_, out) = jreq(s, "GET", &format!("/api/git/stash?repo={}", qe(repo)), "").await;
    out["stashes"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| x["oid"].as_str().map(str::to_owned))
        .collect()
}

async fn show(g: &BranchRepo, oid: &str) -> Vec<(String, String, bool)> {
    let path = format!("/api/git/stash/show?repo={}&oid={oid}", qe(&g.repo));
    let (code, out) = jreq(&g.s, "GET", &path, "").await;
    assert_eq!(code, 200, "{out}");
    out["files"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|f| {
            (
                f["status"].as_str().unwrap_or_default().to_owned(),
                f["path"].as_str().unwrap_or_default().to_owned(),
                f["untracked"] == true,
            )
        })
        .collect()
}

fn row(st: &str, path: &str, untracked: bool) -> (String, String, bool) {
    (st.to_owned(), path.to_owned(), untracked)
}

#[tokio::test]
async fn stash_preview_lists_untracked_files() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    commit(dir, "f.txt", "1\n");
    std::fs::create_dir(dir.join("d")).unwrap();
    put(dir, "d/새 파일.txt", "n\n");
    gt_git(dir, &["stash", "push", "-q", "-u"]);
    put(dir, "f.txt", "2\n");
    put(dir, "new.txt", "n\n");
    gt_git(dir, &["stash", "push", "-q", "-u"]);
    put(dir, "f.txt", "3\n");
    gt_git(dir, &["stash", "push", "-q"]);
    let ids = stashes(&g.s, &g.repo).await;
    assert_eq!(show(&g, &ids[0]).await, [row("M", "f.txt", false)]);
    let mixed = [row("M", "f.txt", false), row("A", "new.txt", true)];
    assert_eq!(show(&g, &ids[1]).await, mixed);
    assert_eq!(show(&g, &ids[2]).await, [row("A", "d/새 파일.txt", true)]);
    gt_git(dir, &["config", "stash.showIncludeUntracked", "true"]);
    assert_eq!(show(&g, &ids[1]).await, mixed, "같은 파일이 두 번 나왔다");
}

async fn pop(g: &BranchRepo) -> (u16, Value) {
    let ids = stashes(&g.s, &g.repo).await;
    post(
        g,
        "/api/git/stash/pop",
        &format!(r#","oid":{}"#, q(&ids[0])),
    )
    .await
}

#[tokio::test]
async fn stash_pop_names_what_blocked_it() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    commit(dir, "f.txt", "1\n");
    commit(dir, "g.txt", "1\n");
    put(dir, "f.txt", "2\n");
    put(dir, "g.txt", "2\n");
    gt_git(dir, &["stash", "push", "-q"]);
    put(dir, "f.txt", "3\n");
    put(dir, "g.txt", "3\n");
    let (code, out) = pop(&g).await;
    assert_eq!(code, 409, "{out}");
    assert_eq!(out["stashKept"], true, "{out}");
    assert_eq!(out["stashConflict"], false, "{out}");
    assert_eq!(out["stashBlocked"], json!(["f.txt", "g.txt"]), "{out}");
    assert!(!out["stashKeptReason"].as_str().unwrap().contains("drop"));
    assert_eq!(std::fs::read_to_string(dir.join("f.txt")).unwrap(), "3\n");
}

#[tokio::test]
async fn stash_pop_names_existing_untracked_file() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    commit(dir, "f.txt", "1\n");
    put(dir, "f.txt", "2\n");
    put(dir, "new.txt", "stashed\n");
    gt_git(dir, &["stash", "push", "-q", "-u"]);
    put(dir, "new.txt", "mine\n");
    let (code, out) = pop(&g).await;
    assert_eq!(code, 409, "{out}");
    assert_eq!(out["stashConflict"], false, "{out}");
    assert_eq!(out["stashBlocked"], json!(["new.txt"]), "{out}");
    assert_eq!(
        out["partial"], true,
        "추적 파일만 돌아온 것을 알리지 않는다: {out}"
    );
    assert_eq!(
        std::fs::read_to_string(dir.join("new.txt")).unwrap(),
        "mine\n"
    );
}

#[tokio::test]
async fn stash_pop_conflict_is_a_conflict() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    commit(dir, "f.txt", "1\n");
    put(dir, "f.txt", "2\n");
    gt_git(dir, &["stash", "push", "-q"]);
    commit(dir, "f.txt", "3\n");
    let (code, out) = pop(&g).await;
    assert_eq!(code, 409, "{out}");
    assert_eq!(out["stashConflict"], true, "{out}");
    assert_eq!(out["stashBlocked"], json!([]), "{out}");
    assert_eq!(stashes(&g.s, &g.repo).await.len(), 1);
}

const BOTH: &str = "/api/git/branch/delete-both";
const FEAT: &str = r#","ref":"refs/heads/feat","confirm":true"#;

#[tokio::test]
async fn delete_both_asks_before_losing_commits() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    gt_git(dir, &["checkout", "-q", "feat"]);
    commit(dir, "a.txt", "1\n");
    gt_git(dir, &["push", "-q", "origin", "feat"]);
    commit(dir, "b.txt", "1\n");
    gt_git(dir, &["push", "-q", "origin", "feat"]);
    gt_git(dir, &["checkout", "-q", "main"]);
    let tip = oid(dir, "feat");
    let (code, out) = post(&g, BOTH, FEAT).await;
    assert_eq!(
        (code, out["error"].as_str()),
        (409, Some(apierr::CODE_BRANCH_NOT_MERGED)),
        "{out}"
    );
    assert_eq!(out["lost"], 2, "{out}");
    assert_eq!(out["branch"], "feat", "{out}");
    assert_eq!(out["options"], json!(["force_delete", "cancel"]), "{out}");
    assert_eq!(oid(dir, "feat"), tip);
    assert_eq!(oid(&g.bare, "feat"), tip);
    let (code, out) = post(&g, BOTH, &format!(r#"{FEAT},"force":true"#)).await;
    assert_eq!(code, 200, "{out}");
    assert!(job_succeeded(&job_done(&g.s, &out).await));
    assert!(gt_git(&g.bare, &["branch", "--list", "feat"]).is_empty());
}

#[tokio::test]
async fn delete_both_counts_commits_only_on_remote() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    gt_git(dir, &["checkout", "-q", "feat"]);
    commit(dir, "a.txt", "1\n");
    gt_git(dir, &["push", "-q", "origin", "feat"]);
    gt_git(dir, &["reset", "-q", "--hard", "main"]);
    gt_git(dir, &["checkout", "-q", "main"]);
    let (code, out) = post(&g, BOTH, FEAT).await;
    assert_eq!((code, &out["lost"]), (409, &json!(1)), "{out}");
}

#[tokio::test]
async fn delete_both_passes_when_default_branch_has_the_commits() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    let base = oid(dir, "main");
    gt_git(dir, &["checkout", "-q", "feat"]);
    commit(dir, "a.txt", "1\n");
    gt_git(dir, &["push", "-q", "origin", "feat"]);
    gt_git(dir, &["push", "-q", "origin", "feat:main"]);
    gt_git(dir, &["fetch", "-q", "origin"]);
    gt_git(dir, &["remote", "set-head", "origin", "main"]);
    gt_git(dir, &["checkout", "-q", "--detach", &base]);
    let (code, out) = post(&g, BOTH, FEAT).await;
    assert_eq!(code, 200, "{out}");
    assert!(job_succeeded(&job_done(&g.s, &out).await));
}

#[tokio::test]
async fn date_order_keeps_children_above_parents() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    let now = "2026-01-01T00:00:00Z";
    let at = |args: &[&str]| {
        otter_shared_gittest::run_env(
            dir,
            args,
            [("GIT_AUTHOR_DATE", now), ("GIT_COMMITTER_DATE", now)],
        );
    };
    at(&["checkout", "-q", "-b", "stack1"]);
    at(&["commit", "-q", "--allow-empty", "-m", "s1"]);
    at(&["checkout", "-q", "-b", "stack2"]);
    at(&["commit", "-q", "--allow-empty", "-m", "s2"]);
    at(&["commit", "-q", "--allow-empty", "-m", "s3"]);
    for order in ["", "&order=date"] {
        let path = format!("/api/git/log?repo={}{order}", qe(&g.repo));
        let (code, out) = jreq(&g.s, "GET", &path, "").await;
        assert_eq!(code, 200, "{out}");
        let names: Vec<&str> = out["commits"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|c| c["subject"].as_str())
            .filter(|s| s.starts_with('s'))
            .collect();
        assert_eq!(names, ["s3", "s2", "s1"], "{order:?}");
    }
}

#[tokio::test]
async fn missing_remote_path_is_not_an_auth_failure() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    gt_git(
        dir,
        &["remote", "set-url", "origin", "/nonexistent/otter.git"],
    );
    for path in ["/api/git/pull", "/api/git/push", "/api/git/fetch"] {
        let (_, out) = post(&g, path, "").await;
        let jb = job_done(&g.s, &out).await;
        assert!(!job_succeeded(&jb), "{path}: {jb:?}");
        assert!(!jb.auth_required, "{path}: {jb:?}");
        assert_eq!(jb.error_code, "remote_not_found", "{path}: {jb:?}");
    }
}

async fn push_head(g: &BranchRepo, extra: &str) -> (u16, Value) {
    let path = format!("/api/git/push/head?repo={}{extra}", qe(&g.repo));
    jreq(&g.s, "GET", &path, "").await
}

#[tokio::test]
async fn push_head_reads_the_real_remote_commit() {
    let Some(g) = diverged() else { return };
    let dir = Path::new(&g.repo);
    for extra in ["", "&remote=origin&branch=main"] {
        let (code, out) = push_head(&g, extra).await;
        assert_eq!(code, 200, "{extra}: {out}");
        assert_eq!(out["oid"], json!(oid(&g.bare, "main")), "{extra}: {out}");
        assert_eq!(
            (&out["remote"], &out["branch"], &out["lost"]),
            (&json!("origin"), &json!("main"), &json!(1)),
            "{extra}"
        );
    }
    let tip = gt_git(
        &g.bare,
        &["commit-tree", "-p", "main", "-m", "unseen", "main^{tree}"],
    );
    gt_git(&g.bare, &["update-ref", "refs/heads/main", tip.trim()]);
    let (_, out) = push_head(&g, "").await;
    assert_eq!(out["oid"], json!(tip.trim()), "{out}");
    assert_eq!(
        out["lost"],
        Value::Null,
        "가져온 적 없는 커밋을 셌다: {out}"
    );
    assert_ne!(oid(dir, "refs/remotes/origin/main"), tip.trim());
}

#[tokio::test]
async fn push_head_without_remote_branch_or_remote() {
    let Some(g) = fixture() else { return };
    let (code, out) = push_head(&g, "&remote=origin&branch=lone").await;
    assert_eq!(code, 200, "{out}");
    assert_eq!((&out["oid"], &out["lost"]), (&json!(""), &json!(0)));
    let (code, _) = push_head(&g, "&remote=nope&branch=main").await;
    assert_ne!(code, 200, "없는 원격을 읽었다");
    let (code, _) = push_head(&g, "&remote=ext%3A%3Aid&branch=main").await;
    assert_eq!(code, 400);
}

#[tokio::test]
async fn git_errors_hide_the_userinfo_of_a_remote() {
    let err = core::Error::new(
        core::Kind::UnsafeArgument,
        "fatal: unable to access 'https://u:sekrit@h/x.git/'",
    );
    let bytes = git_error(&err).into_body().collect().await.unwrap();
    let body = String::from_utf8_lossy(&bytes.to_bytes()).into_owned();
    assert!(!body.contains("sekrit") && body.contains("***@h"), "{body}");
}

#[tokio::test]
async fn commit_range_lists_changed_files() {
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    commit(dir, "a.txt", "a\n");
    let from = oid(dir, "HEAD");
    commit(dir, "b.txt", "b\n");
    gt_git(dir, &["mv", "a.txt", "c.txt"]);
    gt_git(dir, &["commit", "-q", "-m", "rename"]);
    let ask = async |from: &str, extra: &str| {
        let path = format!(
            "/api/git/commit-range?repo={}&from={from}&to=HEAD{extra}",
            qe(&g.repo)
        );
        jreq(&g.s, "GET", &path, "").await.1
    };
    let out = ask(&from, "&files=1").await;
    let got: Vec<(&str, &str)> = out["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|f| {
            (
                f["path"].as_str().unwrap(),
                f["origPath"].as_str().unwrap_or(""),
            )
        })
        .collect();
    assert_eq!(got, [("b.txt", ""), ("c.txt", "a.txt")], "{out}");
    assert_eq!(ask("HEAD", "&files=1").await["files"], json!([]));
    assert!(ask(&from, "").await.get("files").is_none());
}

async fn status_why(g: &BranchRepo, id: &str) -> Value {
    let path = format!("/api/git/status?repo={}", qe(&g.repo));
    let (code, out) = jreq(&g.s, "GET", &path, "").await;
    assert_eq!(code, 200, "{out}");
    out["actions"][id]["why"].clone()
}

#[tokio::test]
async fn remote_actions_need_a_remote() {
    let Some(g) = fixture() else { return };
    let kinds = ["fetch", "pull", "push"];
    for kind in kinds {
        assert_ne!(
            status_why(&g, &format!("git.{kind}")).await,
            json!(apierr::CODE_NO_REMOTE)
        );
    }
    let Some(g) = fixture() else { return };
    let dir = Path::new(&g.repo);
    gt_git(dir, &["checkout", "-q", "-b", "alone"]);
    assert_eq!(status_why(&g, "git.fetch").await, Value::Null);
    let Some(g) = fixture() else { return };
    gt_git(Path::new(&g.repo), &["remote", "remove", "origin"]);
    for kind in kinds {
        assert_eq!(
            status_why(&g, &format!("git.{kind}")).await,
            json!(apierr::CODE_NO_REMOTE),
            "{kind}"
        );
        let (code, out) = post(&g, &format!("/api/git/{kind}"), "").await;
        assert_eq!(
            (code, &out["error"]),
            (409, &json!(apierr::CODE_NO_REMOTE)),
            "{kind}: {out}"
        );
    }
}

#[tokio::test]
async fn messages_do_not_start_with_the_code() {
    let Some(g) = fixture() else { return };
    let path = format!(
        "/api/git/branch/validate?repo={}&name=bad%20name",
        qe(&g.repo)
    );
    let (_, out) = jreq(&g.s, "GET", &path, "").await;
    let reason = out["reason"].as_str().unwrap();
    assert!(
        reason.contains("bad name") && !reason.contains("ref_name_invalid"),
        "{reason}"
    );
    let (code, out) = post(&g, "/api/git/branch", r#","name":"bad name""#).await;
    assert_eq!(
        (code, &out["error"]),
        (400, &json!("ref_name_invalid")),
        "{out}"
    );
    assert!(
        !out["message"]
            .as_str()
            .unwrap()
            .contains("ref_name_invalid"),
        "{out}"
    );
}

#[test]
fn only_the_leading_codes_are_dropped() {
    for (msg, want) in [
        (
            "push_target_invalid: ref_name_invalid: branch 는",
            "branch 는",
        ),
        ("fatal: no_remote: x", "fatal: no_remote: x"),
        ("error: f.txt", "error: f.txt"),
        ("git_canceled", "git_canceled"),
        ("my_file: x", "my_file: x"),
    ] {
        assert_eq!(crate::reply::git_tail(msg), want);
    }
}
