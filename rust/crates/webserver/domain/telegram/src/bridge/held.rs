use std::collections::VecDeque;
use std::time::Duration;

use tokio::time::Instant;

use super::{Bridge, Item};

const REPORT_WAIT: Duration = Duration::from_secs(2);

#[derive(Default)]
pub(crate) struct Held(VecDeque<(Instant, Item)>);

impl Held {
    pub(crate) fn put(&mut self, it: Item) {
        self.0.push_back((Instant::now() + REPORT_WAIT, it));
    }

    pub(crate) async fn overdue(&mut self) -> Item {
        if let Some((at, _)) = self.0.front() {
            tokio::time::sleep_until(*at).await;
        }
        match self.0.pop_front() {
            Some((_, it)) => it,
            None => std::future::pending().await,
        }
    }

    pub(crate) fn next_told(&mut self, b: &Bridge) -> Option<Item> {
        let at = self.0.iter().position(|(_, it)| !b.awaits_report(it))?;
        self.0.remove(at).map(|(_, it)| it)
    }

    pub(crate) fn next_of(&mut self, tool_id: &str) -> Option<Item> {
        let is_of = |it: &Item| matches!(it, Item::Attention { tool, .. } if tool == tool_id);
        let at = self.0.iter().position(|(_, it)| is_of(it))?;
        self.0.remove(at).map(|(_, it)| it)
    }
}
