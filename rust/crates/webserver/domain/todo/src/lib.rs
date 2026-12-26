mod delegate;
mod notice;
mod ops;
mod overview;
mod store;

#[cfg(test)]
mod tests;

use std::fmt;

use serde::{Deserialize, Serialize};

pub use notice::GO_ON;
pub use overview::{Brief, Overview};
pub use store::Store;

pub const FILE_NAME: &str = otter_shared_otterenv::TODOS_FILE;
pub const TITLE_MAX: usize = 200;
pub const BY_USER: &str = "user";

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum State {
    #[default]
    Todo,
    Doing,
    Blocked,
    Done,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Wait {
    #[default]
    User,
    Other,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub rev: u64,
    pub title: String,
    pub memo: String,
    pub state: State,
    pub reason: String,
    #[serde(skip_serializing_if = "is_user")]
    pub wait: Wait,
    pub assignee: String,
    pub result: String,
    pub after: Vec<String>,
    #[serde(skip_serializing_if = "is_zero")]
    pub since: u64,
    #[serde(skip_serializing_if = "is_zero")]
    pub spent: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub origin: Option<Origin>,
}

#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_user(w: &Wait) -> bool {
    *w == Wait::User
}

#[allow(clippy::trivially_copy_pass_by_ref)]
fn is_zero(n: &u64) -> bool {
    *n == 0
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Origin {
    pub tool: String,
    pub item: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ChangeKind {
    Added,
    Edited,
    Moved,
    Removed,
    HandedOver,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Change {
    pub item: String,
    pub kind: ChangeKind,
    pub title: String,
    pub by: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Todo {
    pub tool_id: String,
    pub items: Vec<Item>,
    pub pending: Vec<Change>,
    pub sent: Vec<Change>,
    pub auto_off: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum By {
    Owner,
    User,
    Agent(String),
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct Patch {
    pub title: Option<String>,
    pub memo: Option<String>,
    pub state: Option<State>,
    pub reason: Option<String>,
    pub wait: Option<Wait>,
    pub assignee: Option<String>,
    pub result: Option<String>,
    pub after: Option<Vec<String>>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Op {
    Add {
        title: String,
        memo: String,
        after: Vec<String>,
        before: Option<String>,
    },
    Edit {
        id: String,
        rev: u64,
        patch: Patch,
    },
    Move {
        id: String,
        before: Option<String>,
    },
    Remove {
        id: String,
        rev: u64,
    },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Error {
    UnknownItem,
    StaleItem,
    NotReady,
    Cycle,
    ReasonRequired,
    BadTitle,
    Delegated,
    Received,
    Write(String),
}

impl Error {
    pub fn code(&self) -> &'static str {
        match self {
            Self::UnknownItem => "unknown_item",
            Self::StaleItem => "stale_item",
            Self::NotReady => "item_not_ready",
            Self::Cycle => "dependency_cycle",
            Self::ReasonRequired => "reason_required",
            Self::BadTitle => "bad_title",
            Self::Delegated => "already_delegated",
            Self::Received => "delegated_item",
            Self::Write(_) => "write_failed",
        }
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Write(e) => write!(f, "write_failed: {e}"),
            e => f.write_str(e.code()),
        }
    }
}

impl std::error::Error for Error {}
