//! Go 기준선 `otterminal/internal/shared/runwait` 의 Rust 포팅.
//!
//! 활동 대기 종단이 요청을 붙잡는 **상한**이다 (M8_UNIFIED_SRS D-A-1). 서버와 `otterctl` 이
//! 같은 수를 읽는다.

use std::time::Duration;

/// `GET /api/tools/activity/wait` 의 기본 상한이다 (FR-STA-2).
pub const ACTIVITY_WAIT_DEFAULT: Duration = Duration::from_secs(5 * 60);
/// `GET /api/tools/activity/wait` 의 최대 상한이다 (FR-STA-2).
pub const ACTIVITY_WAIT_MAX: Duration = Duration::from_secs(30 * 60);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn values_match_go() {
        assert_eq!(ACTIVITY_WAIT_DEFAULT.as_millis(), 300_000);
        assert_eq!(ACTIVITY_WAIT_MAX.as_millis(), 1_800_000);
    }
}
