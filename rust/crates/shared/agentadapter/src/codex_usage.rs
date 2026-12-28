use std::collections::BTreeMap;
use std::fs::File;
use std::io::{self, Read, Seek, SeekFrom};
use std::path::Path;

use otter_gocompat::json;
use otter_shared_statusline::{ContextWindow, RateWindow, Usage};
use serde::Deserialize;

const TAIL_BYTES: u64 = 256 << 10;
const COUNT_TYPE: &str = "token_count";
const ACCOUNT_LIMIT: &str = "codex";
const START_EVENT: &str = "SessionStart";
const EVENTS_BEFORE_ANSWER: &[&str] = &[START_EVENT, "UserPromptSubmit"];

const HOUR_MIN: f64 = 60.0;
const DAY_MIN: f64 = 24.0 * HOUR_MIN;
const NAMED_WINDOWS: &[(&str, f64)] = &[
    (PRIMARY_WINDOW, 5.0 * HOUR_MIN),
    (SECONDARY_WINDOW, 7.0 * DAY_MIN),
];
const PRIMARY_WINDOW: &str = "five_hour";
const SECONDARY_WINDOW: &str = "seven_day";
const WINDOW_SLACK: f64 = 0.05;

#[derive(Deserialize, Default)]
#[serde(default)]
struct HookEvent {
    hook_event_name: String,
    transcript_path: Option<String>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Line {
    payload: Count,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Count {
    #[serde(rename = "type")]
    kind: String,
    info: Option<Info>,
    rate_limits: Option<Limits>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Info {
    last_token_usage: Tokens,
    model_context_window: Option<f64>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Tokens {
    total_tokens: f64,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Limits {
    limit_id: Option<String>,
    primary: Option<Window>,
    secondary: Option<Window>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Window {
    used_percent: Option<f64>,
    window_minutes: Option<f64>,
    resets_at: Option<f64>,
}

pub(crate) fn usage(data: &[u8]) -> Option<Usage> {
    let ev: HookEvent = json::unmarshal(data).ok()?;
    let tail = ev
        .transcript_path
        .and_then(|path| tail_of(Path::new(&path)).ok())
        .unwrap_or_default();
    let is_before_answer = EVENTS_BEFORE_ANSWER.contains(&ev.hook_event_name.as_str());
    let last = last_count(&tail).unwrap_or_default();
    let found = Usage {
        context_window: last.info.and_then(context_of),
        rate_limits: last
            .rate_limits
            .filter(|_| !is_before_answer)
            .and_then(account_windows),
        ..Usage::default()
    };
    (found != Usage::default() || ev.hook_event_name == START_EVENT).then_some(found)
}

pub(crate) fn tail_of(path: &Path) -> io::Result<String> {
    let mut file = File::open(path)?;
    let start = file.metadata()?.len().saturating_sub(TAIL_BYTES);
    file.seek(SeekFrom::Start(start))?;
    let mut raw = Vec::new();
    file.take(TAIL_BYTES).read_to_end(&mut raw)?;
    Ok(String::from_utf8_lossy(&raw).into_owned())
}

fn last_count(tail: &str) -> Option<Count> {
    tail.lines()
        .rev()
        .filter(|line| line.contains(COUNT_TYPE))
        .filter_map(|line| json::unmarshal::<Line>(line.as_bytes()).ok())
        .map(|line| line.payload)
        .find(|count| count.kind == COUNT_TYPE)
}

fn context_of(info: Info) -> Option<ContextWindow> {
    ContextWindow::of_tokens(
        info.last_token_usage.total_tokens,
        info.model_context_window?,
    )
}

fn account_windows(limits: Limits) -> Option<BTreeMap<String, RateWindow>> {
    if limits.limit_id.is_some_and(|id| id != ACCOUNT_LIMIT) {
        return None;
    }
    let windows: BTreeMap<_, _> = [
        (limits.primary, PRIMARY_WINDOW),
        (limits.secondary, SECONDARY_WINDOW),
    ]
    .into_iter()
    .filter_map(|(window, fallback)| {
        let window = window.filter(|w| w.used_percent.is_some())?;
        let name = window_name(window.window_minutes, fallback);
        let rate = RateWindow {
            used_pct: window.used_percent,
            resets_at: window.resets_at,
        };
        Some((name, rate))
    })
    .collect();
    (!windows.is_empty()).then_some(windows)
}

fn window_name(minutes: Option<f64>, fallback: &str) -> String {
    let Some(minutes) = minutes.filter(|m| *m > 0.0) else {
        return fallback.to_owned();
    };
    let is_near = |want: f64| (minutes - want).abs() <= want * WINDOW_SLACK;
    if let Some((name, _)) = NAMED_WINDOWS.iter().find(|(_, want)| is_near(*want)) {
        return (*name).to_owned();
    }
    let days = (minutes / DAY_MIN).round();
    if days >= 1.0 {
        format!("{days}d")
    } else {
        format!("{}h", (minutes / HOUR_MIN).round().max(1.0))
    }
}
