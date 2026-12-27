use otter_gocompat::json;
use otter_shared_activity as activity;
use serde::{Deserialize, Serialize};

use crate::ActivityState;

pub const INTERRUPT_USER: &str = "user";
pub const REASON_INTERRUPTED: &str = "interrupted";
pub const REASON_TURN_FAILED: &str = "turn_failed";

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename = "toolhub.Interrupt")]
pub struct Interrupt {
    pub source: String,
    #[serde(skip_serializing_if = "json::is_empty")]
    pub reason: String,
    #[serde(rename = "promptId", skip_serializing_if = "json::is_empty")]
    pub prompt_id: String,
    pub at: i64,
}

impl Interrupt {
    pub fn by_user(&self) -> bool {
        self.source == INTERRUPT_USER
    }

    pub fn note(&self) -> TurnNote<'_> {
        TurnNote {
            prompt_id: &self.prompt_id,
            source: &self.source,
            reason: &self.reason,
            failed: false,
        }
    }
}

#[derive(Clone, Copy, Debug, Default)]
pub struct TurnNote<'a> {
    pub prompt_id: &'a str,
    pub source: &'a str,
    pub reason: &'a str,
    pub failed: bool,
}

impl TurnNote<'_> {
    pub fn interrupted(&self) -> bool {
        !self.source.is_empty()
    }

    pub fn by_user(&self) -> bool {
        self.source == INTERRUPT_USER
    }

    pub fn alarm_reason<'s>(&self, state: &'s str) -> &'s str {
        if self.failed && state == activity::DONE {
            REASON_TURN_FAILED
        } else {
            state
        }
    }

    pub fn is_late(&self, state: &str, stopped_prompt: &str) -> bool {
        !self.interrupted()
            && !self.prompt_id.is_empty()
            && self.prompt_id == stopped_prompt
            && matches!(
                state,
                activity::WORKING | activity::WAITING | activity::DONE
            )
    }
}

pub struct ActivityStep {
    pub activity: Option<ActivityState>,
    pub unseen_turn: bool,
}

pub fn next_activity(
    prev: Option<&ActivityState>,
    state: &str,
    tool: &str,
    detail: &str,
    note: &TurnNote<'_>,
    now: i64,
) -> Option<ActivityStep> {
    let stopped = prev.and_then(|a| a.interrupt.as_ref());
    if stopped.is_some_and(|i| note.is_late(state, &i.prompt_id)) {
        return None;
    }
    let asked = prev.filter(|a| {
        state == activity::WAITING
            && tool.is_empty()
            && a.state == activity::WAITING
            && !a.tool.is_empty()
    });
    let (tool, detail) = asked.map_or((tool, detail), |a| (&a.tool, &a.detail));
    let interrupt = note.interrupted().then(|| Interrupt {
        source: note.source.to_owned(),
        reason: note.reason.to_owned(),
        prompt_id: note.prompt_id.to_owned(),
        at: now,
    });
    Some(ActivityStep {
        activity: (state != activity::ENDED).then(|| ActivityState {
            state: state.to_owned(),
            tool: tool.to_owned(),
            detail: detail.to_owned(),
            updated_at: now,
            interrupt,
            failed: note.failed,
        }),
        unseen_turn: stopped.is_some() && state == activity::DONE && !note.prompt_id.is_empty(),
    })
}
