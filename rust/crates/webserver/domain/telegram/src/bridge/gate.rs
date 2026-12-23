use std::sync::Arc;
use std::time::Duration;

use tokio::sync::watch;

use super::{ALARM_RETRY_AFTER_MAX, Bridge, HTTP_TOO_MANY};
use crate::client::Error;
use crate::config::Config;

const TURNED_OFF: &str = "telegram: 기다리는 동안 설정이 바뀌었다";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Lane {
    Alarm,
    Chat,
}

#[derive(Default)]
struct Load {
    limits: usize,
    alarms: usize,
}

#[derive(Clone)]
pub(crate) struct Gate(Arc<watch::Sender<Load>>);

impl Gate {
    pub(crate) fn new() -> Gate {
        Gate(Arc::new(watch::Sender::new(Load::default())))
    }

    async fn pass(&self, lane: Lane) {
        let mut rx = self.0.subscribe();
        let _ = rx
            .wait_for(|l| l.limits == 0 && (lane == Lane::Alarm || l.alarms == 0))
            .await;
    }

    pub(crate) fn add_alarm(&self) {
        self.0.send_modify(|l| l.alarms += 1);
    }

    pub(crate) fn end_alarm(&self) {
        self.0
            .send_modify(|l| l.alarms = l.alarms.saturating_sub(1));
    }

    pub(crate) fn forget_alarms(&self) {
        self.0.send_modify(|l| l.alarms = 0);
    }

    fn close_during(&self, wait: impl Future<Output = ()> + Send + 'static) {
        self.0.send_modify(|l| l.limits += 1);
        let gate = self.clone();
        tokio::spawn(async move {
            wait.await;
            gate.0.send_modify(|l| l.limits -= 1);
        });
    }
}

impl Bridge {
    pub(crate) async fn enter(&self, c: &Config, lane: Lane) -> Result<(), Error> {
        self.gate.pass(lane).await;
        match self.active() {
            Some(now) if now.token == c.token && now.user_id == c.user_id => Ok(()),
            _ => Err(Error::Other(TURNED_OFF.to_owned())),
        }
    }

    pub(crate) fn heed_limit<T>(&self, res: Result<T, Error>) -> Result<T, Error> {
        if let Err(e) = &res
            && let Some(a) = e.api()
            && a.code == HTTP_TOO_MANY
        {
            let d = Duration::from_secs(a.retry_after.max(0) as u64).min(ALARM_RETRY_AFTER_MAX);
            let sleep = Arc::clone(&self.sleep.lock().unwrap_or_else(|x| x.into_inner()));
            self.gate.close_during(sleep(d));
        }
        res
    }
}

#[cfg(test)]
mod tests;
