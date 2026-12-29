use std::time::{Duration, SystemTime};

use tokio_util::sync::CancellationToken;

use crate::Server;
use crate::tools_api::off_thread;
use crate::usage::lock;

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
            let mut due = srv.expire_attached().await;
            loop {
                tokio::select! {
                    _ = stop.cancelled() => return,
                    _ = srv.tool_prune.kick.notified() => {}
                    _ = sleep_for(due) => {}
                }
                #[cfg(test)]
                srv.tool_prune
                    .runs
                    .fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                let s = srv.clone();
                let _ = off_thread(move || s.prune_dead_tools()).await;
                due = srv.expire_attached().await;
            }
        });
    }

    pub fn kick_tool_prune(&self) {
        self.tool_prune.kick.notify_one();
    }

    async fn expire_attached(&self) -> Option<Duration> {
        let srv = self.arc()?;
        off_thread(move || srv.attach.expire(SystemTime::now()))
            .await
            .flatten()
    }

    fn prune_dead_tools(&self) {
        let live = |id: &str| self.tool_not_dead(id);
        self.agents.usage.prune(live);
        self.agents.subagents.prune(live);
        self.agents.sub_acts.prune(live);
        lock(&self.agents.commands).retain(|id, _| live(id));
        lock(&self.agents.homes).retain(|id, _| live(id));
        self.prune_todos(&live);
        self.agent_watch.prune_left(live);
        self.inbox.prune(live, "탭 사라짐");
        self.prune_sessions(&live);
        self.attach.drop_dead(live);
    }
}

async fn sleep_for(due: Option<Duration>) {
    match due {
        Some(left) => tokio::time::sleep(left).await,
        None => std::future::pending().await,
    }
}
