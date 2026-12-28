use otter_shared_termstate::{Mark, MarkState};

const QUIET_MS: i64 = 5_000;
pub const REASON_CMD_DONE: &str = "cmd_done";
pub const REASON_CMD_FAILED: &str = "cmd_failed";

pub(crate) fn reason(m: &Mark, min_ms: i64, last_input: i64) -> Option<String> {
    let word = match m.state {
        MarkState::Done => REASON_CMD_DONE,
        MarkState::Failed => REASON_CMD_FAILED,
        _ => return None,
    };
    let ended = m.ended?;
    let took = m.took();
    let typed = last_input > m.began && ended - last_input < QUIET_MS;
    let quiet = m.depth == 0 && !m.alt && !m.interrupt_key && !typed;
    (min_ms > 0 && took >= min_ms && quiet).then(|| format!("{word}:{took}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    const MIN: i64 = 10_000;
    const BEGAN: i64 = 1_000_000;

    fn mark(state: MarkState, took: i64) -> Mark {
        Mark {
            id: 0,
            aid: Some("7".into()),
            n: Some(1),
            depth: 0,
            state,
            code: Some(0),
            start: None,
            out: None,
            end: None,
            began: BEGAN,
            ended: Some(BEGAN + took),
            interrupt_key: false,
            alt: false,
        }
    }

    fn done(f: impl FnOnce(&mut Mark)) -> Mark {
        let mut m = mark(MarkState::Done, 20_000);
        f(&mut m);
        m
    }

    #[test]
    fn long_command_alarms_with_result_and_time() {
        let ok = reason(&mark(MarkState::Done, 20_000), MIN, 0);
        assert_eq!(ok.as_deref(), Some("cmd_done:20000"));
        let bad = reason(&mark(MarkState::Failed, 10_000), MIN, 0);
        assert_eq!(bad.as_deref(), Some("cmd_failed:10000"));
    }

    #[test]
    fn short_or_disabled_is_silent() {
        assert_eq!(reason(&mark(MarkState::Done, 9_999), MIN, 0), None);
        assert_eq!(reason(&mark(MarkState::Done, 20_000), 0, 0), None);
    }

    #[test]
    fn states_other_than_result_are_silent() {
        for s in [
            MarkState::Running,
            MarkState::Interrupted,
            MarkState::Paused,
            MarkState::Unknown,
        ] {
            assert_eq!(reason(&mark(s, 20_000), MIN, 0), None, "{s:?}");
        }
    }

    #[test]
    fn nested_alt_and_interrupted_input_are_silent() {
        assert_eq!(reason(&done(|m| m.depth = 1), MIN, 0), None);
        assert_eq!(reason(&done(|m| m.alt = true), MIN, 0), None);
        assert_eq!(reason(&done(|m| m.interrupt_key = true), MIN, 0), None);
        assert_eq!(reason(&done(|m| m.ended = None), MIN, 0), None);
    }

    #[test]
    fn input_just_before_the_end_is_silent() {
        let m = done(|_| {});
        let end = BEGAN + 20_000;
        assert_eq!(reason(&m, MIN, end - 4_999), None);
        assert!(reason(&m, MIN, end - 5_000).is_some());
    }

    #[test]
    fn enter_that_started_the_command_does_not_count() {
        let m = mark(MarkState::Done, 2_000);
        assert!(reason(&m, 1_000, BEGAN).is_some());
        assert_eq!(reason(&m, 1_000, BEGAN + 1), None);
    }
}
