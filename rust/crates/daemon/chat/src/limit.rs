use std::collections::HashMap;
use std::time::Duration;

use time::OffsetDateTime;

/// 키가 이만큼 쌓이면 창을 지난 키를 지우는 문턱이다. 받는 쪽의 키는 상대가 고른다.
const SWEEP_AT: usize = 1024;

/// 키마다 창(window) 안의 횟수를 센다 (FR-PCH-55). 잠금은 부르는 쪽이 쥔다.
pub(crate) struct Limiter {
    max: usize,
    window: Duration,
    hits: HashMap<String, Vec<OffsetDateTime>>,
}

impl Limiter {
    pub fn new(max: usize, window: Duration) -> Self {
        Self {
            max,
            window,
            hits: HashMap::new(),
        }
    }

    pub fn allow(&mut self, key: &str, now: OffsetDateTime) -> bool {
        let cut = now - self.window;
        if self.hits.len() >= SWEEP_AT {
            self.hits
                .retain(|_, ts| ts.last().is_some_and(|last| *last > cut));
        }
        let kept = self.hits.entry(key.to_string()).or_default();
        kept.retain(|t| *t > cut);
        if kept.len() >= self.max {
            return false;
        }
        kept.push(now);
        true
    }
}
