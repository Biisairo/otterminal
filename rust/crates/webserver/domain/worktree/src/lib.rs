//! Go 기준선 `otterminal/internal/webserver/domain/worktree` 의 Rust 포팅. RUST_PORT_SRS 참고.
//!
//! 사용자 worktree 의 파일시스템 쪽이다. 저장소에서 파일시스템을 파괴할
//! 수 있는 유일한 경로다 — dirty 트리를 지우지 않고 (FR-WKT-8), 등록 범위 밖을 건드리지 않으며
//! (FR-WKT-9/10), 지우지 못한 것을 조용히 넘기지 않는다 (FR-WKT-12).

#![forbid(unsafe_code)]

mod error;
mod lock;
mod manager;
mod naming;
mod parse;
mod remove;
mod service;

pub use error::{Error, Failure, Kind};
pub use lock::{RepoLock, lock_repo};
pub use manager::{ExecSpec, Manager, Runner, Spec, UNGUARDED_REASON, exec_git};
pub use naming::{check_name, repo_bucket};
pub use parse::Entry;
pub use remove::{
    RESIDUE_BRANCH_RETAINED, RESIDUE_DIRTY, RESIDUE_REMOVE_FAILED, RESIDUE_UNSAFE_PATH,
    RemoveResult, RemoveSpec,
};
pub use service::{Fut, Service};

#[cfg(test)]
mod tests;
