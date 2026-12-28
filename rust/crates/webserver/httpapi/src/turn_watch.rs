use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use otter_shared_activity as activity;
use otter_shared_agentadapter::{self as agentadapter, TurnEnd};
use otter_shared_agentrec::{ActivityReport, HOOK_STOP_FAILURE};
use otter_shared_cadence::TURN_CHECK_EVERY;
use otter_shared_otterlog::warnf;

use crate::Server;

const INTERRUPT_HOOK: &str = "Interrupt";
const INTERRUPT_BY_UNKNOWN: &str = "other";

#[derive(Default)]
pub(crate) struct TurnWatch(Mutex<HashMap<String, String>>);

impl TurnWatch {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, String>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn begin(&self, tool: &str, turn: &str) -> bool {
        self.lock()
            .insert(tool.to_owned(), turn.to_owned())
            .is_none_or(|last| last != turn)
    }

    fn is_on(&self, tool: &str, turn: &str) -> bool {
        self.lock().get(tool).is_some_and(|t| t == turn)
    }

    fn end(&self, tool: &str) {
        self.lock().remove(tool);
    }
}

fn put_end(report: &mut ActivityReport, end: TurnEnd) {
    match end {
        TurnEnd::Failed(why) => {
            report.state = activity::DONE.to_owned();
            report.hook = HOOK_STOP_FAILURE.to_owned();
            report.detail = why;
        }
        TurnEnd::Interrupted => {
            report.state = activity::IDLE.to_owned();
            report.hook = INTERRUPT_HOOK.to_owned();
            report.interrupt_source = INTERRUPT_BY_UNKNOWN.to_owned();
        }
    }
}

impl Server {
    pub(crate) fn watch_turn(&self, req: &ActivityReport) {
        if !matches!(req.state.as_str(), activity::WORKING | activity::WAITING) {
            self.turn_watch.end(&req.tool_id);
            return;
        }
        let find = agentadapter::get(&req.agent)
            .ok()
            .and_then(|a| a.unreported_end);
        let (Some(find), Some(srv)) = (find, self.arc()) else {
            return;
        };
        if req.prompt_id.is_empty()
            || req.transcript.is_empty()
            || !self.turn_watch.begin(&req.tool_id, &req.prompt_id)
        {
            return;
        }
        let srv = Arc::downgrade(&srv);
        let record = PathBuf::from(&req.transcript);
        let mut ended = ActivityReport {
            tool_id: req.tool_id.clone(),
            agent: req.agent.clone(),
            session_id: req.session_id.clone(),
            transcript: req.transcript.clone(),
            prompt_id: req.prompt_id.clone(),
            ..ActivityReport::default()
        };
        std::thread::spawn(move || {
            let mut seen = None;
            loop {
                std::thread::sleep(TURN_CHECK_EVERY);
                let Some(s) = srv.upgrade() else {
                    return;
                };
                let tool = &ended.tool_id;
                if !s.turn_watch.is_on(tool, &ended.prompt_id) {
                    return;
                }
                if s.tool_dead(tool) {
                    s.turn_watch.end(tool);
                    return;
                }
                let size = std::fs::metadata(&record).ok().map(|m| m.len());
                if size == seen {
                    continue;
                }
                seen = size;
                let Some(end) = find(&record, &ended.prompt_id) else {
                    continue;
                };
                put_end(&mut ended, end);
                match s.submit_report(&ended) {
                    Ok(()) => {
                        s.turn_watch.end(&ended.tool_id);
                        return;
                    }
                    Err(e) => {
                        seen = None;
                        warnf!(
                            None,
                            "[agent] 끝난 턴을 알리지 못했다 tool={}: {e}",
                            ended.tool_id
                        );
                    }
                }
            }
        });
    }
}
