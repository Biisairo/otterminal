use std::collections::hash_map::Entry;
use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, MutexGuard, PoisonError};

use otter_shared_agentadapter as agentadapter;
use otter_shared_cadence::{AGENT_CHECK_MAX, AGENT_CHECK_MIN};
use otter_shared_otterlog::{infof, warnf};
use otter_shared_toolhub::ShellState;

use crate::Server;
use crate::todos_api::AGENT_GONE;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Presence {
    Here,
    Gone,
    Unknown,
}

#[derive(Default)]
pub(crate) struct AgentWatch {
    asked_again: Mutex<HashMap<String, bool>>,
}

impl AgentWatch {
    fn lock(&self) -> MutexGuard<'_, HashMap<String, bool>> {
        self.asked_again
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    fn begin(&self, tool: &str) -> bool {
        match self.lock().entry(tool.to_owned()) {
            Entry::Occupied(mut e) => {
                e.insert(true);
                false
            }
            Entry::Vacant(e) => {
                e.insert(false);
                true
            }
        }
    }

    fn finish(&self, tool: &str) -> bool {
        let mut g = self.lock();
        if g.get(tool) == Some(&true) {
            g.insert(tool.to_owned(), false);
            return false;
        }
        g.remove(tool);
        true
    }
}

impl Server {
    pub(crate) fn agent_presence(&self, tool: &str) -> Presence {
        match self.agent_process(tool) {
            Presence::Here if self.inbox.session_ended(tool) => Presence::Unknown,
            p => p,
        }
    }

    fn agent_process(&self, tool: &str) -> Presence {
        if self.inbox.listening(tool) {
            return Presence::Here;
        }
        let last = self.sessions.get(tool).unwrap_or_default();
        let find = agentadapter::get(&last.agent)
            .ok()
            .and_then(|a| a.session_pids);
        let pids = match find.map(|f| f(&last.session_id, &self.agent_config_dirs())) {
            Some(None) => return Presence::Unknown,
            Some(found) => found,
            None => None,
        };
        let shell = match self.shell_state(tool, pids.as_deref()) {
            ShellState::Elsewhere => self.shell_state(tool, None),
            s => s,
        };
        match shell {
            ShellState::Here => Presence::Here,
            ShellState::Idle => Presence::Gone,
            ShellState::Busy if agentadapter::get(&self.foreground_of(tool)).is_ok() => {
                Presence::Here
            }
            _ => Presence::Unknown,
        }
    }

    pub(crate) fn settle_agent(&self, tool: &str) -> bool {
        match self.agent_presence(tool) {
            Presence::Here => true,
            Presence::Unknown => false,
            Presence::Gone => self.clear_left_tab(tool),
        }
    }

    fn clear_left_tab(&self, tool: &str) -> bool {
        if !self.lose_worker(tool, AGENT_GONE) {
            return false;
        }
        if let Err(e) = self.todos.prune(|t| t != tool) {
            warnf!(
                None,
                "[todo] 에이전트가 없는 탭의 Todo 를 지우지 못했다 tool={tool}: {e}"
            );
            return false;
        }
        self.inbox.prune(|t| t != tool, AGENT_GONE);
        infof!(None, "[agent] 탭을 정리했다 tool={tool} why=에이전트 없음");
        true
    }

    pub(crate) fn watch_agent(&self, tool: &str) {
        let Some(srv) = self.arc() else {
            return;
        };
        if !self.agent_watch.begin(tool) {
            return;
        }
        let srv = std::sync::Arc::downgrade(&srv);
        let tool = tool.to_owned();
        std::thread::spawn(move || {
            let mut every = AGENT_CHECK_MIN;
            loop {
                std::thread::sleep(every);
                let Some(s) = srv.upgrade() else {
                    return;
                };
                let settled = s.tool_dead(&tool) || s.settle_agent(&tool);
                if settled && s.agent_watch.finish(&tool) {
                    return;
                }
                every = if settled {
                    AGENT_CHECK_MIN
                } else {
                    (every * 2).min(AGENT_CHECK_MAX)
                };
            }
        });
    }

    pub fn watch_known_agents(&self) {
        let mut tools: BTreeSet<String> = self.todos.tools().into_iter().collect();
        tools.extend(self.inbox.tools());
        for tool in tools {
            if self.sessions.get(&tool).is_some() {
                self.watch_agent(&tool);
            }
        }
    }
}
