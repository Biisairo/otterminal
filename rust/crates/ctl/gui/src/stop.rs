//! 서버 콘솔의 정지 (FR-GUI-52·53, D-GUI-4). `stop` 을 먼저 쓰고 유예가 지나면 강제로 끝낸다.

use std::time::{Duration, Instant};

use crate::form::{ActionId, CommonInput, Forms};

/// 서버가 `stop` 뒤 스스로 끝나기를 기다리는 시간이다. 서버의 정리(세션 기록·소켓 정리)가 이 안에 끝난다.
pub const SERVER_STOP_GRACE: Duration = Duration::from_secs(10);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum StopStep {
    Wait,
    Kill,
    Done,
}

#[derive(Clone, Copy, Debug)]
pub struct StopPlan {
    started: Instant,
    grace: Duration,
}

impl StopPlan {
    pub fn new(now: Instant, grace: Duration) -> Self {
        Self {
            started: now,
            grace,
        }
    }

    pub fn step(&self, now: Instant, server_exited: bool) -> StopStep {
        if server_exited {
            StopStep::Done
        } else if now >= self.started + self.grace {
            StopStep::Kill
        } else {
            StopStep::Wait
        }
    }

    /// 강제 종료까지 남은 시간이다. 화면은 이만큼 뒤에 다시 그린다.
    pub fn remaining(&self, now: Instant) -> Duration {
        (self.started + self.grace).saturating_duration_since(now)
    }
}

/// 서버 콘솔을 띄운 것과 같은 포트·홈의 `stop` 인자다.
pub fn stop_args(c: &CommonInput) -> Vec<String> {
    Forms::default().args(ActionId::Stop, c)
}

#[cfg(test)]
#[path = "tests/stop.rs"]
mod tests;
