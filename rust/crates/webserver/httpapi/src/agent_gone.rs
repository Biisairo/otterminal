use std::collections::hash_map::Entry;
use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, MutexGuard, PoisonError};

use otter_gocompat::json;
use otter_shared_activity as activity;
use otter_shared_agentadapter as agentadapter;
use otter_shared_agentrec::{ActivityReport, METHOD_ACTIVITY};
use otter_shared_cadence::{AGENT_CHECK_MAX, AGENT_CHECK_MIN};
use otter_shared_otterlog::{infof, warnf};
use otter_shared_toolhub::ShellState;
use otter_shared_toolipc::CODE_NOT_FOUND;
use otter_webserver_domain_todo::Item;

use crate::Server;
use crate::attention::DaemonCallError;
use crate::todos_api::AGENT_GONE;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Presence {
    Here,
    Gone,
    Unknown,
}

#[derive(Default)]
pub(crate) struct AgentWatch {
    pub(crate) after_reports: bool,
    asked_again: Mutex<HashMap<String, bool>>,
    left: Mutex<HashMap<String, Vec<Item>>>,
}

impl AgentWatch {
    pub(crate) fn new(after_reports: bool) -> Self {
        Self {
            after_reports,
            ..Self::default()
        }
    }

    fn lock(&self) -> MutexGuard<'_, HashMap<String, bool>> {
        self.asked_again
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    fn left_lists(&self) -> MutexGuard<'_, HashMap<String, Vec<Item>>> {
        self.left.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(crate) fn left(&self, tool: &str) -> Option<Vec<Item>> {
        self.left_lists().get(tool).cloned()
    }

    pub(crate) fn forget_left(&self, tool: &str) {
        self.left_lists().remove(tool);
    }

    pub(crate) fn prune_left(&self, live: impl Fn(&str) -> bool) {
        self.left_lists().retain(|tool, _| live(tool));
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
            Presence::Gone => self.end_left_card(tool) && self.clear_left_tab(tool),
        }
    }

    fn end_left_card(&self, tool: &str) -> bool {
        if self.attention().activity(tool).is_none() {
            return true;
        }
        let ended = ActivityReport {
            tool_id: tool.to_owned(),
            state: activity::ENDED.to_owned(),
            gone: true,
            ..ActivityReport::default()
        };
        match self.submit_report(&ended) {
            Ok(()) => true,
            Err(e) => {
                warnf!(
                    None,
                    "[agent] 에이전트가 없는 탭의 카드를 끝내지 못했다 tool={tool}: {e}"
                );
                false
            }
        }
    }

    pub(crate) fn submit_report(&self, report: &ActivityReport) -> Result<(), DaemonCallError> {
        let Some(d) = self.deps.attn_daemon.as_ref().filter(|d| d.judges()) else {
            self.apply_activity_report(report);
            return Ok(());
        };
        let body = json::marshal(report).unwrap_or_default();
        match d.report(METHOD_ACTIVITY, &body) {
            Err(DaemonCallError::Rpc(e)) if e.code == CODE_NOT_FOUND => Ok(()),
            sent => sent,
        }
    }

    fn clear_left_tab(&self, tool: &str) -> bool {
        if !self.lose_worker(tool, AGENT_GONE) {
            return false;
        }
        if let Some(t) = self.todos.get(tool).filter(|t| !t.items.is_empty()) {
            self.agent_watch
                .left_lists()
                .insert(tool.to_owned(), t.items);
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

    pub(crate) fn watch_left_card(&self, tool: &str) {
        if self.sessions.get(tool).is_some() && self.attention().activity(tool).is_some() {
            self.watch_agent(tool);
        }
    }

    pub fn watch_known_agents(&self) {
        let mut tools: BTreeSet<String> = self.todos.tools().into_iter().collect();
        tools.extend(self.inbox.tools());
        for tool in &tools {
            if self.sessions.get(tool).is_some() {
                self.watch_agent(tool);
            }
        }
        for s in self.sessions.all() {
            if !tools.contains(&s.tool_id) {
                self.watch_left_card(&s.tool_id);
            }
        }
    }
}
