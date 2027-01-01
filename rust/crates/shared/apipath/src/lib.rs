//! Go 기준선 `otterminal/internal/shared/apipath` 의 Rust 포팅.
//!
//! 서버 로컬 API(`/api/*`)의 경로 한 벌이다 (FR-RGS-40). 쿼리(`?…`)와 경로 변수(`{id}`)는
//! 부르는 쪽이 붙인다.

// 기동·서버.
pub const PING: &str = "/api/ping";
pub const HEALTH: &str = "/api/health";
pub const STATS: &str = "/api/stats";
pub const STATE: &str = "/api/state";
pub const SETTINGS: &str = "/api/settings";
pub const WORKSPACE: &str = "/api/workspace";
pub const WHOAMI: &str = "/api/whoami";
pub const COMMANDS: &str = "/api/commands";
pub const SERVER_BIND: &str = "/api/server/bind";
pub const FILE_READ: &str = "/api/file/read";
pub const EDITORS_ADD: &str = "/api/editors/add";

// 도구.
pub const TOOLS: &str = "/api/tools";
/// `TOOLS_PREFIX` 는 `/api/tools/{id}/…` 의 앞부분이다.
pub const TOOLS_PREFIX: &str = "/api/tools/";
pub const TOOLS_INPUT: &str = "/api/tools/input";
pub const TOOLS_OUTPUT: &str = "/api/tools/output";
pub const TOOLS_MARK_OUTPUT: &str = "/api/tools/marks/output";
pub const TOOLS_MESSAGE: &str = "/api/tools/message";
pub const TOOLS_PROMPT_WAIT: &str = "/api/tools/prompt/wait";
pub const TOOLS_PROMPT_RESULT: &str = "/api/tools/prompt/result";
pub const TOOLS_CHAT_UNREAD: &str = "/api/tools/chat/unread";
pub const TOOLS_HEADLESS: &str = "/api/tools/headless";
pub const TOOLS_BACKGROUND: &str = "/api/tools/background";
pub const TOOLS_ACTIVITY_SET: &str = "/api/tools/activity/set";
pub const TOOLS_ACTIVITY_GET: &str = "/api/tools/activity/get";
pub const TOOLS_ACTIVITY_WAIT: &str = "/api/tools/activity/wait";
pub const TOOLS_ATTENTION_SET: &str = "/api/tools/attention/set";
pub const TOOLS_USAGE: &str = "/api/tools/usage";
pub const TOOLS_SUBAGENTS: &str = "/api/tools/subagents";
pub const TOOLS_MIGRATION_ADVICE: &str = "/api/tools/migration-advice";
pub const TOOLS_SESSION: &str = "/api/tools/session";
pub const TOOLS_SESSION_RESUME: &str = "/api/tools/session/resume";

pub const TODOS: &str = "/api/todos";
pub const TODOS_CHANGE: &str = "/api/todos/change";
pub const TODOS_HAND_OVER: &str = "/api/todos/hand-over";
pub const TODOS_AUTO: &str = "/api/todos/auto";
pub const TODOS_DELEGATE: &str = "/api/todos/delegate";

// Claude 계정.
pub const CLAUDE_ACCOUNTS: &str = "/api/claude-accounts";
pub const CLAUDE_ACCOUNTS_ADD: &str = "/api/claude-accounts/add";
pub const CLAUDE_ACCOUNTS_SWITCH: &str = "/api/claude-accounts/switch";
pub const CLAUDE_ACCOUNTS_REFRESH: &str = "/api/claude-accounts/refresh";
pub const CLAUDE_ACCOUNTS_RESET: &str = "/api/claude-accounts/reset";
pub const CLAUDE_ACCOUNTS_HISTORY: &str = "/api/claude-accounts/history";
pub const CLAUDE_ACCOUNTS_AUTOSWITCH: &str = "/api/claude-accounts/autoswitch";
pub const CLAUDE_ACCOUNTS_MAPPINGS: &str = "/api/claude-accounts/mappings";
pub const CLAUDE_ACCOUNTS_LAUNCH: &str = "/api/claude-accounts/launch";
pub const AGENT_ACCOUNTS: &str = "/api/agent-accounts";
pub const AGENT_ACCOUNTS_ADD: &str = "/api/agent-accounts/add";
pub const AGENT_ACCOUNTS_SWITCH: &str = "/api/agent-accounts/switch";
pub const AGENT_ACCOUNTS_REFRESH: &str = "/api/agent-accounts/refresh";
pub const AGENT_ACCOUNTS_HISTORY: &str = "/api/agent-accounts/history";
pub const AGENT_ACCOUNTS_AUTOSWITCH: &str = "/api/agent-accounts/autoswitch";
pub const AGENT_ACCOUNTS_MAPPINGS: &str = "/api/agent-accounts/mappings";
pub const AGENT_ACCOUNTS_LAUNCH: &str = "/api/agent-accounts/launch";
pub const GIT_ACCOUNTS: &str = "/api/git-accounts";
pub const GIT_ACCOUNTS_ADD: &str = "/api/git-accounts/add";
pub const GIT_ACCOUNTS_ITEM: &str = "/api/git-accounts/item";
pub const GIT_ACCOUNTS_REMOVE: &str = "/api/git-accounts/remove";
pub const GIT_ACCOUNTS_DEFAULT: &str = "/api/git-accounts/default";
pub const GIT_ACCOUNTS_DEFAULT_HOST: &str = "/api/git-accounts/default-host";
pub const GIT_ACCOUNTS_SECRET: &str = "/api/git-accounts/secret";
pub const GIT_ACCOUNTS_KEY: &str = "/api/git-accounts/key";
pub const GIT_ACCOUNTS_MAPPINGS: &str = "/api/git-accounts/mappings";
pub const GIT_ACCOUNTS_RESOLVE: &str = "/api/git-accounts/resolve";

// 간선.
pub const EDGES: &str = "/api/edges";
pub const EDGES_ADD: &str = "/api/edges/add";
pub const EDGES_REMOVE: &str = "/api/edges/remove";
pub const EDGES_INVITE: &str = "/api/edges/invite";
pub const EDGES_NOTIFY: &str = "/api/edges/notify";

// git.
/// `GIT_PREFIX` 는 `/api/git/{종단}` 의 앞부분이다.
pub const GIT_PREFIX: &str = "/api/git/";
pub const GIT_POLICY: &str = "/api/git/policy";
pub const GIT_JOBS: &str = "/api/git/jobs";

/// 이 crate 의 상수 전부다 (이름, 값). 시험과 정합 검사가 쓴다.
pub const ALL: &[(&str, &str)] = &[
    ("PING", PING),
    ("HEALTH", HEALTH),
    ("STATS", STATS),
    ("STATE", STATE),
    ("SETTINGS", SETTINGS),
    ("WORKSPACE", WORKSPACE),
    ("WHOAMI", WHOAMI),
    ("COMMANDS", COMMANDS),
    ("SERVER_BIND", SERVER_BIND),
    ("FILE_READ", FILE_READ),
    ("EDITORS_ADD", EDITORS_ADD),
    ("TOOLS", TOOLS),
    ("TOOLS_PREFIX", TOOLS_PREFIX),
    ("TOOLS_INPUT", TOOLS_INPUT),
    ("TOOLS_OUTPUT", TOOLS_OUTPUT),
    ("TOOLS_MESSAGE", TOOLS_MESSAGE),
    ("TOOLS_PROMPT_WAIT", TOOLS_PROMPT_WAIT),
    ("TOOLS_PROMPT_RESULT", TOOLS_PROMPT_RESULT),
    ("TOOLS_CHAT_UNREAD", TOOLS_CHAT_UNREAD),
    ("TOOLS_HEADLESS", TOOLS_HEADLESS),
    ("TOOLS_BACKGROUND", TOOLS_BACKGROUND),
    ("TOOLS_ACTIVITY_SET", TOOLS_ACTIVITY_SET),
    ("TOOLS_ACTIVITY_GET", TOOLS_ACTIVITY_GET),
    ("TOOLS_ACTIVITY_WAIT", TOOLS_ACTIVITY_WAIT),
    ("TOOLS_ATTENTION_SET", TOOLS_ATTENTION_SET),
    ("TOOLS_USAGE", TOOLS_USAGE),
    ("TOOLS_SUBAGENTS", TOOLS_SUBAGENTS),
    ("TOOLS_MIGRATION_ADVICE", TOOLS_MIGRATION_ADVICE),
    ("TODOS", TODOS),
    ("TODOS_CHANGE", TODOS_CHANGE),
    ("TODOS_HAND_OVER", TODOS_HAND_OVER),
    ("TODOS_AUTO", TODOS_AUTO),
    ("TODOS_DELEGATE", TODOS_DELEGATE),
    ("CLAUDE_ACCOUNTS", CLAUDE_ACCOUNTS),
    ("CLAUDE_ACCOUNTS_ADD", CLAUDE_ACCOUNTS_ADD),
    ("CLAUDE_ACCOUNTS_SWITCH", CLAUDE_ACCOUNTS_SWITCH),
    ("CLAUDE_ACCOUNTS_REFRESH", CLAUDE_ACCOUNTS_REFRESH),
    ("CLAUDE_ACCOUNTS_RESET", CLAUDE_ACCOUNTS_RESET),
    ("CLAUDE_ACCOUNTS_HISTORY", CLAUDE_ACCOUNTS_HISTORY),
    ("CLAUDE_ACCOUNTS_AUTOSWITCH", CLAUDE_ACCOUNTS_AUTOSWITCH),
    ("CLAUDE_ACCOUNTS_MAPPINGS", CLAUDE_ACCOUNTS_MAPPINGS),
    ("CLAUDE_ACCOUNTS_LAUNCH", CLAUDE_ACCOUNTS_LAUNCH),
    ("AGENT_ACCOUNTS", AGENT_ACCOUNTS),
    ("AGENT_ACCOUNTS_ADD", AGENT_ACCOUNTS_ADD),
    ("AGENT_ACCOUNTS_SWITCH", AGENT_ACCOUNTS_SWITCH),
    ("AGENT_ACCOUNTS_REFRESH", AGENT_ACCOUNTS_REFRESH),
    ("AGENT_ACCOUNTS_HISTORY", AGENT_ACCOUNTS_HISTORY),
    ("AGENT_ACCOUNTS_AUTOSWITCH", AGENT_ACCOUNTS_AUTOSWITCH),
    ("AGENT_ACCOUNTS_MAPPINGS", AGENT_ACCOUNTS_MAPPINGS),
    ("AGENT_ACCOUNTS_LAUNCH", AGENT_ACCOUNTS_LAUNCH),
    ("GIT_ACCOUNTS", GIT_ACCOUNTS),
    ("GIT_ACCOUNTS_ADD", GIT_ACCOUNTS_ADD),
    ("GIT_ACCOUNTS_ITEM", GIT_ACCOUNTS_ITEM),
    ("GIT_ACCOUNTS_REMOVE", GIT_ACCOUNTS_REMOVE),
    ("GIT_ACCOUNTS_DEFAULT", GIT_ACCOUNTS_DEFAULT),
    ("GIT_ACCOUNTS_DEFAULT_HOST", GIT_ACCOUNTS_DEFAULT_HOST),
    ("GIT_ACCOUNTS_SECRET", GIT_ACCOUNTS_SECRET),
    ("GIT_ACCOUNTS_KEY", GIT_ACCOUNTS_KEY),
    ("GIT_ACCOUNTS_MAPPINGS", GIT_ACCOUNTS_MAPPINGS),
    ("GIT_ACCOUNTS_RESOLVE", GIT_ACCOUNTS_RESOLVE),
    ("EDGES", EDGES),
    ("EDGES_ADD", EDGES_ADD),
    ("EDGES_REMOVE", EDGES_REMOVE),
    ("EDGES_INVITE", EDGES_INVITE),
    ("EDGES_NOTIFY", EDGES_NOTIFY),
    ("GIT_PREFIX", GIT_PREFIX),
    ("GIT_POLICY", GIT_POLICY),
    ("GIT_JOBS", GIT_JOBS),
];

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;
    use std::path::{Path, PathBuf};

    fn crates_root() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
    }

    /// 소스 한 파일의 `"/api/…"` 문자열 리터럴 전부다.
    fn api_literals(src: &str, out: &mut BTreeSet<String>) {
        let mut rest = src;
        while let Some(i) = rest.find("\"/api/") {
            let tail = &rest[i + 1..];
            let Some(j) = tail.find('"') else { break };
            out.insert(tail[..j].to_owned());
            rest = &tail[j..];
        }
    }

    /// `dir` 아래 시험이 아닌 `.rs` 의 리터럴을 모은다. `tests` 디렉터리와 `tests.rs` 는 뺀다.
    fn collect_routes(dir: &Path, out: &mut BTreeSet<String>) {
        for e in std::fs::read_dir(dir).expect("서버 소스") {
            let p = e.expect("dir entry").path();
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            if p.is_dir() {
                if name != "tests" {
                    collect_routes(&p, out);
                }
            } else if name.ends_with(".rs") && name != "tests.rs" {
                api_literals(&std::fs::read_to_string(&p).expect("소스"), out);
            }
        }
    }

    /// TestPathsMatchServerRoutes: 상수마다 서버가 같은 문자열로 라우트를 둔다 (FR-RGS-40).
    #[test]
    fn paths_match_server_routes() {
        let mut routes = BTreeSet::new();
        for dir in ["webserver/httpapi/src", "webserver/gitapi/src"] {
            collect_routes(&crates_root().join(dir), &mut routes);
        }
        assert!(
            !routes.is_empty(),
            "서버 라우트 리터럴을 하나도 읽지 못했다"
        );
        for (name, v) in ALL {
            assert!(routes.contains(*v), "{name} = {v:?} — 서버 라우트에 없다");
        }
    }

    #[test]
    fn all_values_are_unique() {
        let set: BTreeSet<&str> = ALL.iter().map(|(_, v)| *v).collect();
        assert_eq!(set.len(), ALL.len());
    }
}
