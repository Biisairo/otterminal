use tokio_util::sync::CancellationToken;

use crate::Server;
use crate::tools_api::off_thread;

#[derive(Default)]
pub(crate) struct ToolPrune {
    kick: tokio::sync::Notify,
    #[cfg(test)]
    pub(crate) runs: std::sync::atomic::AtomicU64,
}

impl Server {
    pub fn start_tool_prune(&self, stop: CancellationToken) {
        let Some(srv) = self.arc() else {
            return;
        };
        srv.watch_known_agents();
        tokio::spawn(async move {
            loop {
                tokio::select! {
                    _ = stop.cancelled() => return,
                    _ = srv.tool_prune.kick.notified() => {}
                }
                #[cfg(test)]
                srv.tool_prune
                    .runs
                    .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let s = srv.clone();
                let _ = off_thread(move || s.prune_dead_tools()).await;
            }
        });
    }

    pub fn kick_tool_prune(&self) {
        self.tool_prune.kick.notify_one();
    }

    fn prune_dead_tools(&self) {
        let live = |id: &str| self.tool_not_dead(id);
        self.agents.usage.prune(live);
        self.agents.subagents.prune(live);
        self.agents.sub_acts.prune(live);
        self.prune_todos(&live);
        self.inbox.prune(live, "탭 사라짐");
        self.prune_sessions(&live);
    }
}
