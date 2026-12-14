use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use otter_webserver_domain_run::{self as run, Member};
use serde::Deserialize;

use crate::Server;
use crate::go_embed::{Obj, raw};
use crate::httperr::{decode_json_body, write_json};
use crate::req::Req;
use crate::runs::{Rt, RunFail, invalid, settled_state, write_run_error};
use crate::runs_close::{ClosedTab, close_tab_args};

#[derive(Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
struct BranchCloseReq {
    member_id: String,
}

impl Server {
    pub(crate) async fn api_run_branch_close(&self, r: &mut Req) -> Response {
        let st = match self.runs_ready() {
            Ok(st) => st,
            Err(res) => return res,
        };
        let body: BranchCloseReq = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        self.run_sync(r, move |s, _| s.run_branch_close(&st, &body.member_id))
            .await
    }

    fn run_branch_close(&self, st: &run::Store, member_id: &str) -> Response {
        let (rec, m) = match self.run_member(st, member_id) {
            Ok(v) => v,
            Err(res) => return res,
        };
        if rec.state != run::OPEN {
            return write_run_error(&RunFail::of(run::Error::RunClosed), Obj::new());
        }
        let branch = m.assign.as_ref().is_some_and(|a| a.branch);
        let Some(wt) = m.worktree.clone().filter(|w| branch && !w.path.is_empty()) else {
            return write_run_error(
                &invalid("가지 멤버가 아니다 — run member --branch 로 선 멤버만 정리한다"),
                Obj::new(),
            );
        };
        let users: Vec<Member> = rec
            .members
            .iter()
            .filter(|x| x.worktree.as_ref().is_some_and(|w| w.path == wt.path))
            .cloned()
            .collect();
        let pending: Vec<Member> = users
            .iter()
            .filter(|x| !settled_state(&x.state))
            .cloned()
            .collect();
        if !pending.is_empty() {
            return write_run_error(
                &RunFail::of(run::Error::UnreportedMembers),
                self.unreported_extra(&pending),
            );
        }
        let rt = Rt::background();
        let tree = self
            .remove_worktrees(&rt, &rec, std::slice::from_ref(&wt), false)
            .into_iter()
            .next()
            .unwrap_or_default();
        let mut out = Obj::new();
        out.insert("memberId", raw(&m.id));
        out.insert("worktree", raw(&tree));
        let (closed, window) = if tree.removed {
            self.close_branch_tabs(&rt, &rec.window_id, &m, &users)
        } else {
            (Vec::new(), String::new())
        };
        infof!(
            None,
            "[run] close-branch run={} member={} removed={} residue={} window={window}",
            rec.short,
            m.id,
            tree.removed,
            tree.residue
        );
        out.insert("closedTabs", raw(&closed));
        out.insert("closedWindow", raw(&window));
        if let Some(cur) = st.get(&rec.id) {
            self.broadcast_run_changed(&cur);
        }
        write_json(&out)
    }

    fn close_branch_tabs(
        &self,
        rt: &Rt,
        run_window: &str,
        m: &Member,
        users: &[Member],
    ) -> (Vec<ClosedTab>, String) {
        if self.commands().is_none() {
            return (Vec::new(), String::new());
        }
        let window = self.window_of_tab(&m.tab_id).filter(|w| w != run_window);
        let exited = self.exit_member_agents(rt, users);
        let Some(window) = window else {
            let closed = exited
                .into_iter()
                .map(|(x, done)| self.close_member_tab(x, done))
                .collect();
            return (closed, String::new());
        };
        let n = self.broadcast_layout("closeWindow", Some(&close_tab_args(&m.tab_id)));
        let closed = exited
            .into_iter()
            .map(|(x, done)| ClosedTab::member(x, done, n))
            .collect();
        let window = if n > 0 { window } else { String::new() };
        (closed, window)
    }

    fn window_of_tab(&self, tab_id: &str) -> Option<String> {
        let idx = self.deps.work_index.as_ref()?;
        idx.entries()
            .into_iter()
            .find(|e| !tab_id.is_empty() && e.tab_uuid == tab_id)
            .map(|e| e.window_uuid)
            .filter(|w| !w.is_empty())
    }
}
