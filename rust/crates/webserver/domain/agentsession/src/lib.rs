mod store;

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};

pub use store::Store;

pub const FILE_NAME: &str = otter_shared_otterenv::AGENT_SESSIONS_FILE;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Session {
    pub tool_id: String,
    pub agent: String,
    pub session_id: String,
    pub closed: bool,
}
