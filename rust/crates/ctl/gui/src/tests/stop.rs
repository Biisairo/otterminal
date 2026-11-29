use super::*;
use std::time::{Duration, Instant};

#[test]
fn waits_until_grace_then_kills() {
    let t0 = Instant::now();
    let plan = StopPlan::new(t0, Duration::from_secs(10));
    assert_eq!(plan.step(t0, false), StopStep::Wait);
    assert_eq!(
        plan.step(t0 + Duration::from_secs(9), false),
        StopStep::Wait
    );
    assert_eq!(
        plan.step(t0 + Duration::from_secs(10), false),
        StopStep::Kill
    );
    assert_eq!(
        plan.remaining(t0 + Duration::from_secs(4)),
        Duration::from_secs(6)
    );
    assert_eq!(plan.remaining(t0 + Duration::from_secs(40)), Duration::ZERO);
}

#[test]
fn exited_server_is_done_even_after_grace() {
    let t0 = Instant::now();
    let plan = StopPlan::new(t0, SERVER_STOP_GRACE);
    assert_eq!(plan.step(t0, true), StopStep::Done);
    assert_eq!(plan.step(t0 + SERVER_STOP_GRACE * 2, true), StopStep::Done);
}

#[test]
fn stop_args_carry_port_and_home() {
    let c = crate::form::CommonInput {
        port: "9000".into(),
        home: "/h".into(),
    };
    assert_eq!(
        stop_args(&c),
        vec!["stop", "--port", "9000", "--home", "/h"]
    );
    assert_eq!(
        stop_args(&crate::form::CommonInput::default()),
        vec!["stop"]
    );
}
