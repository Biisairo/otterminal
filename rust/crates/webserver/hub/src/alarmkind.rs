use otter_shared_activity as activity;
use otter_shared_agentadapter as agentadapter;
use otter_shared_toolhub::{ActivityState, REASON_CMD_DONE, REASON_CMD_FAILED, REASON_TURN_FAILED};

const DONE: &str = "done";
const ERROR: &str = "error";
const QUESTION: &str = "question";
const PERMISSION: &str = "permission";
const WAITING: &str = "waiting";

pub(crate) fn alarm_kind(reason: &str, now: Option<&ActivityState>) -> Option<&'static str> {
    match reason {
        activity::DONE => return Some(DONE),
        REASON_TURN_FAILED => return Some(ERROR),
        activity::WAITING => return Some(waiting_kind(now)),
        _ => {}
    }
    match reason.split_once(':')?.0 {
        REASON_CMD_DONE => Some(DONE),
        REASON_CMD_FAILED => Some(ERROR),
        _ => None,
    }
}

fn waiting_kind(now: Option<&ActivityState>) -> &'static str {
    match now {
        Some(a) if a.state == activity::WAITING && !a.tool.is_empty() => {
            if agentadapter::is_ask_tool(&a.tool) {
                QUESTION
            } else {
                PERMISSION
            }
        }
        _ => WAITING,
    }
}
