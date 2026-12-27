use std::collections::BTreeSet;
use std::time::Duration;

use http::StatusCode;
use otter_gocompat::filepath;
use otter_shared_httpresp::Response;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_git_core::{self as core, PRE_PHASE_TIMEOUT};
use otter_webserver_domain_git_query as query;

use crate::GitServer;
use crate::reply::{git_error, git_fail, git_json, obj};
use crate::req::Req;
use crate::worktree::git_worktrees_unavailable;

const REMOTE_HEAD_TIMEOUT: Duration = Duration::from_secs(10);
const BRANCH_REF_PREFIX: &str = "refs/heads/";
const IGNORED_ARGS: [&str; 6] = [
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--directory",
    "-z",
];

impl GitServer {
    pub(crate) async fn api_git_worktree_loss(&self, r: &mut Req) -> Response {
        let Some(wt) = self.user_worktrees.clone() else {
            return git_worktrees_unavailable();
        };
        let (git, root, requested) = match self.git_repo_param(r).await {
            Ok(v) => v,
            Err(res) => return res,
        };
        let ctx = r.ctx.with_timeout(PRE_PHASE_TIMEOUT);
        let entries = match wt.list(&ctx, &root).await {
            Ok(v) => v,
            Err(e) => return git_error(&e),
        };
        let path = r.q("path");
        let target = filepath::clean(&path);
        if !entries.iter().any(|e| e.path == target && !e.main) {
            return git_fail(
                StatusCode::NOT_FOUND,
                apierr::CODE_NOT_FOUND,
                &format!("이 저장소의 worktree 가 아니다: {path}"),
            );
        }
        let st = match query::status_of(git.service(), &ctx, &target).await {
            Ok(v) => v,
            Err(e) => return git_error(&e),
        };
        let out = match git.service().exec(&ctx, &target, &IGNORED_ARGS).await {
            Ok(v) => v,
            Err(e) => return git_error(&e),
        };
        let changed: BTreeSet<&str> = [&st.staged, &st.changes, &st.untracked, &st.conflicts]
            .into_iter()
            .flatten()
            .map(|e| e.path.as_str())
            .collect();
        let text = out.stdout_str();
        let ignored: Vec<&str> = text.split('\0').filter(|p| !p.is_empty()).collect();
        git_json(
            StatusCode::OK,
            &obj! {
                "requested" => obj! {"repo" => requested, "path" => path},
                "repo" => root, "path" => target,
                "changed" => changed, "ignored" => ignored,
            },
        )
    }

    pub(crate) async fn api_git_push_head(&self, r: &mut Req) -> Response {
        let (git, root, requested) = match self.git_repo_param(r).await {
            Ok(v) => v,
            Err(res) => return res,
        };
        let svc = git.service();
        let (mut remote, branch) = (r.q("remote"), r.q("branch"));
        let mut full = format!("{BRANCH_REF_PREFIX}{branch}");
        let mut local = full.clone();
        if remote.is_empty() || branch.is_empty() {
            let st = match query::tracked_status_of(svc, &r.ctx, &root).await {
                Ok(v) => v,
                Err(e) => return git_error(&e),
            };
            let up = match query::branch_upstream_target(svc, &r.ctx, &root, &st.branch).await {
                Ok(v) => v,
                Err(e) => return git_error(&e),
            };
            (remote, full, local) = (up.remote, up.r#ref, "HEAD".to_owned());
        }
        let ctx = r.ctx.with_timeout(REMOTE_HEAD_TIMEOUT);
        let args = ["ls-remote", remote.as_str(), full.as_str()];
        let out = match svc.exec(&ctx, &root, &args).await {
            Ok(v) => v,
            Err(e) => return git_error(&e),
        };
        let text = out.stdout_str();
        let oid = text
            .lines()
            .filter_map(|l| l.split_once('\t'))
            .find(|(oid, name)| *name == full && core::is_oid(oid))
            .map(|(oid, _)| oid.to_owned())
            .unwrap_or_default();
        let mut lost: Option<i64> = None;
        if oid.is_empty() {
            lost = Some(0);
        } else {
            let range = format!("{local}..{oid}");
            let args = ["rev-list", "--count", range.as_str()];
            if let Ok(n) = svc.exec(&r.ctx, &root, &args).await {
                lost = n.stdout_str().trim().parse().ok();
            }
        }
        git_json(
            StatusCode::OK,
            &obj! {
                "requested" => obj! {"repo" => requested},
                "repo" => root, "remote" => remote,
                "branch" => full.strip_prefix(BRANCH_REF_PREFIX).unwrap_or(&full),
                "oid" => oid, "lost" => lost,
            },
        )
    }
}
