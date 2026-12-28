use std::path::Path;

use otter_gocompat::json::{self, RawMessage};
use serde::Deserialize;

use crate::codex_usage::tail_of;
use crate::{TurnEnd, spoken};

const END_TYPE: &str = "task_complete";
const ABORT_TYPE: &str = "turn_aborted";
const USER_ABORT: &str = "interrupted";
const CITATION_OPEN: &str = "<oai-mem-citation>";
const CITATION_CLOSE: &str = "</oai-mem-citation>";

#[derive(Deserialize, Default)]
#[serde(default)]
struct Line {
    #[serde(rename = "type")]
    kind: String,
    payload: Payload,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Payload {
    #[serde(rename = "type")]
    kind: String,
    role: String,
    content: RawMessage,
    turn_id: String,
    reason: String,
    error: Option<TurnError>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct TurnError {
    message: String,
}

pub(crate) fn reply_line(line: &[u8]) -> Option<String> {
    let line: Line = json::unmarshal(line).ok()?;
    let p = line.payload;
    if line.kind != "response_item" || p.kind != "message" || p.role != "assistant" {
        return None;
    }
    let text = without_citations(&spoken(&p.content, "output_text")?);
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

fn without_citations(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((before, after)) = rest.split_once(CITATION_OPEN) {
        out.push_str(before);
        rest = after.split_once(CITATION_CLOSE).map_or("", |(_, r)| r);
    }
    out.push_str(rest);
    out
}

pub(crate) fn unreported_end(record: &Path, turn: &str) -> Option<TurnEnd> {
    let tail = tail_of(record).ok()?;
    let end = tail
        .lines()
        .rev()
        .filter(|line| line.contains(END_TYPE) || line.contains(ABORT_TYPE))
        .filter_map(|line| json::unmarshal::<Line>(line.as_bytes()).ok())
        .map(|line| line.payload)
        .find(|p| [END_TYPE, ABORT_TYPE].contains(&p.kind.as_str()) && p.turn_id == turn)?;
    if end.kind == ABORT_TYPE {
        return (end.reason == USER_ABORT).then_some(TurnEnd::Interrupted);
    }
    end.error.map(|e| TurnEnd::Failed(e.message))
}
