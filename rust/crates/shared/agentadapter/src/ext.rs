use std::io;

use otter_gocompat::json;
use otter_shared_activity as activity;
use otter_shared_platform::write_file_if_changed;
use otter_shared_statusline::{ContextWindow, Usage};
use serde::Deserialize;

use crate::install::InstallSpec;
use crate::launch::LaunchCtx;
use crate::{Adapter, InterruptReport, Report, SubReport};

const SOURCE: &str = include_str!("../assets/agent-ext.mjs");
const RETIRED_FILE: &str = "omp-activity.mjs";
const INTERRUPT_SOURCE_UNKNOWN: &str = "other";

pub fn ext_file(id: &str) -> String {
    format!("{id}-ext.mjs")
}

pub(crate) fn ext_args(c: &LaunchCtx<'_>, id: &str) -> Vec<String> {
    c.asset(&ext_file(id))
        .map(|path| vec!["-e".to_owned(), path])
        .unwrap_or_default()
}

pub(crate) fn install(s: &InstallSpec, a: &Adapter) -> io::Result<()> {
    let _ = std::fs::remove_file(s.dir.join(RETIRED_FILE));
    let source = SOURCE
        .replace("__OTTERCTL__", &js_string(&s.otterctl))
        .replace("__AGENT__", &js_string(a.id))
        .replace(
            "__HANDOFF__",
            &js_string(&a.handoff_doc(&s.dir).to_string_lossy()),
        );
    a.install_handoff(s)?;
    write_file_if_changed(&s.dir.join(ext_file(a.id)), source.as_bytes(), 0o644)
}

fn js_string(s: &str) -> String {
    format!("\"{}\"", s.replace('\\', r"\\").replace('"', "\\\""))
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ExtEvent {
    event: String,
    tool: String,
    detail: String,
    #[serde(rename = "sessionId")]
    session_id: String,
    transcript: String,
    #[serde(rename = "agentId")]
    agent_id: String,
    #[serde(rename = "agentType")]
    agent_type: String,
    status: String,
    usage: Option<ExtUsage>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ExtUsage {
    tokens: Option<f64>,
    #[serde(rename = "contextWindow")]
    window: Option<f64>,
}

pub(crate) fn parse_hook(data: &[u8]) -> Option<Report> {
    let ev: ExtEvent = json::unmarshal(data).ok()?;
    if ev.event == "subagent" {
        return subagent(ev);
    }
    let state = match ev.event.as_str() {
        "session_start" | "interrupted" => activity::IDLE,
        "agent_start" | "turn_start" | "turn_end" | "tool_call" | "tool_result" | "compaction" => {
            activity::WORKING
        }
        "waiting" => activity::WAITING,
        "agent_end" => activity::DONE,
        "session_shutdown" => activity::ENDED,
        _ => return None,
    };
    Some(Report {
        state: state.to_owned(),
        interrupt: (ev.event == "interrupted").then(|| InterruptReport {
            source: INTERRUPT_SOURCE_UNKNOWN.to_owned(),
            ..InterruptReport::default()
        }),
        tool: ev.tool,
        detail: ev.detail,
        session_id: ev.session_id,
        transcript: ev.transcript,
        ..Report::default()
    })
}

pub(crate) fn usage(data: &[u8]) -> Option<Usage> {
    let ev: ExtEvent = json::unmarshal(data).ok()?;
    ev.usage.map(|u| Usage {
        context_window: u
            .tokens
            .zip(u.window)
            .and_then(|(tokens, window)| ContextWindow::of_tokens(tokens, window)),
        ..Usage::default()
    })
}

fn subagent(ev: ExtEvent) -> Option<Report> {
    if ev.agent_id.is_empty() {
        return None;
    }
    let state = if ev.status == "started" {
        activity::WORKING
    } else {
        activity::DONE
    };
    Some(Report {
        sub: Some(SubReport {
            agent_id: ev.agent_id,
            agent_type: ev.agent_type,
            state: state.to_owned(),
            detail: ev.detail,
            ..SubReport::default()
        }),
        session_id: ev.session_id,
        transcript: ev.transcript,
        ..Report::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn js_string_escapes_backslash_and_quote() {
        assert_eq!(js_string(r#"C:\a "b""#), r#""C:\\a \"b\"""#);
    }
}
