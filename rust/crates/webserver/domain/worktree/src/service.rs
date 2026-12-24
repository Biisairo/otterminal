//! Worktrees 탭이 관리자에 요구하는 표면이다 (M8 GO-44). 핸들러 시험은 이것을
//! 가짜로 채워 git 없이 돈다.

use std::future::Future;
use std::pin::Pin;

use otter_webserver_domain_git_core::Ctx;

use crate::error::Error;
use crate::manager::{ExecSpec, Manager, Spec};
use crate::parse::Entry;
use crate::remove::{RemoveResult, RemoveSpec};

pub type Fut<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

pub trait Service: Send + Sync {
    fn root(&self) -> &str;
    fn path(&self, bucket: &str, leaf: &str) -> String;
    fn remove_listed<'a>(&'a self, ctx: &'a Ctx, s: &'a RemoveSpec) -> Fut<'a, RemoveResult>;
    fn branch_exists<'a>(&'a self, ctx: &'a Ctx, repo: &'a str, branch: &'a str) -> Fut<'a, bool>;
    fn list<'a>(&'a self, ctx: &'a Ctx, repo: &'a str) -> Fut<'a, Result<Vec<Entry>, Error>>;
    /// worktree add 를 잡으로 돌리는 호출자의 두 절반 — 검증·argv 와 완료 뒤 설정. 잠금은
    /// 호출자가 쥔다.
    fn add_spec(&self, s: &Spec) -> Result<ExecSpec, Error>;
    fn configure<'a>(&'a self, ctx: &'a Ctx, s: &'a Spec) -> Fut<'a, ()>;
}

impl Service for Manager {
    fn root(&self) -> &str {
        Manager::root(self)
    }
    fn path(&self, bucket: &str, leaf: &str) -> String {
        Manager::path(self, bucket, leaf)
    }
    fn remove_listed<'a>(&'a self, ctx: &'a Ctx, s: &'a RemoveSpec) -> Fut<'a, RemoveResult> {
        Box::pin(Manager::remove_listed(self, ctx, s))
    }
    fn branch_exists<'a>(&'a self, ctx: &'a Ctx, repo: &'a str, branch: &'a str) -> Fut<'a, bool> {
        Box::pin(Manager::branch_exists(self, ctx, repo, branch))
    }
    fn list<'a>(&'a self, ctx: &'a Ctx, repo: &'a str) -> Fut<'a, Result<Vec<Entry>, Error>> {
        Box::pin(Manager::list(self, ctx, repo))
    }
    fn add_spec(&self, s: &Spec) -> Result<ExecSpec, Error> {
        Manager::add_spec(self, s)
    }
    fn configure<'a>(&'a self, ctx: &'a Ctx, s: &'a Spec) -> Fut<'a, ()> {
        Box::pin(Manager::configure(self, ctx, s))
    }
}
