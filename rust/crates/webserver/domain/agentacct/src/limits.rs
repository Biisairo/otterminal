use otter_webserver_domain_claudeacct::{Error, ScopedWindow, Usage, Window, span_name};
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::Value;

const FIVE_HOURS_S: i64 = 5 * 3600;
const WEEK_S: i64 = 7 * 24 * 3600;

#[derive(Deserialize)]
struct Answer {
    #[serde(default)]
    rate_limit: Value,
    #[serde(default)]
    additional_rate_limits: Value,
}

#[derive(Deserialize)]
struct Pair {
    #[serde(default)]
    primary_window: Value,
    #[serde(default)]
    secondary_window: Value,
}

#[derive(Deserialize)]
struct Extra {
    limit_name: String,
    rate_limit: Value,
}

#[derive(Deserialize)]
struct Span {
    used_percent: f64,
    limit_window_seconds: i64,
    #[serde(default)]
    reset_at: Option<i64>,
}

impl Span {
    fn window(&self) -> Window {
        Window {
            pct: self.used_percent,
            resets_at: self.reset_at.unwrap_or_default(),
        }
    }

    fn named(&self, name: String) -> ScopedWindow {
        let Window { pct, resets_at } = self.window();
        ScopedWindow {
            name,
            pct,
            resets_at,
        }
    }
}

fn known<T: DeserializeOwned>(v: Value) -> Option<T> {
    serde_json::from_value(v).ok()
}

fn spans(rate_limit: Value) -> Vec<Span> {
    let Some(pair) = known::<Pair>(rate_limit) else {
        return Vec::new();
    };
    [pair.primary_window, pair.secondary_window]
        .into_iter()
        .filter_map(known::<Span>)
        .filter(|s| s.limit_window_seconds > 0)
        .collect()
}

pub(crate) fn read_limits(raw: &[u8]) -> Result<Usage, Error> {
    let unknown = || Error::new("한도 응답에서 창을 찾지 못했습니다");
    let answer: Answer = serde_json::from_slice(raw).map_err(|_| unknown())?;
    let mut usage = Usage::default();
    for span in spans(answer.rate_limit) {
        let place = match span.limit_window_seconds {
            FIVE_HOURS_S => Some(&mut usage.five_hour),
            WEEK_S => Some(&mut usage.seven_day),
            _ => None,
        };
        match place {
            Some(place) if place.is_none() => *place = Some(span.window()),
            _ => usage
                .scoped
                .push(span.named(span_name(span.limit_window_seconds))),
        }
    }
    let extras: Vec<Value> = known(answer.additional_rate_limits).unwrap_or_default();
    for extra in extras.into_iter().filter_map(known::<Extra>) {
        for span in spans(extra.rate_limit) {
            let length = span_name(span.limit_window_seconds);
            let name = format!("{} {length}", extra.limit_name);
            usage.scoped.push(span.named(name));
        }
    }
    if usage == Usage::default() {
        return Err(unknown());
    }
    Ok(usage)
}
