//! 저장된 workspace 의 탭을 서버가 고치는 자리다.

use otter_gocompat::json;
use otter_shared_otterlog::{errorf, infof};
use otter_shared_workspace::retarget_todo_tabs;
use serde_json::{Map, Value};

use crate::Server;

/// 동시 편집으로 stale 이 났을 때 다시 해 보는 횟수다.
const MARK_ATTEMPTS: usize = 3;

impl Server {
    pub(crate) fn retarget_todo_tabs(&self, from: &str, to: &str) {
        if let Some(work) = self.work() {
            self.edit_workspace(work, "[todo] 화면 탭의 대상", |tree| {
                retarget_todo_tabs(tree, from, to)
            });
        }
    }

    fn edit_workspace(
        &self,
        work: &dyn crate::WorkspaceStore,
        what: &str,
        change: impl Fn(&mut Map<String, Value>) -> bool,
    ) {
        for _ in 0..MARK_ATTEMPTS {
            let (blob, rev) = work.snapshot();
            if blob.is_empty() {
                return;
            }
            let mut tree: Map<String, Value> =
                match json::unmarshal::<Option<Map<String, Value>>>(&blob) {
                    Ok(t) => t.unwrap_or_default(),
                    Err(e) => {
                        errorf!(None, "{what} 생략 — 파싱 실패: {e}");
                        return;
                    }
                };
            if !change(&mut tree) {
                return; // 바꿀 것이 없다
            }
            let out = match json::marshal(&tree) {
                Ok(b) => b,
                Err(e) => {
                    errorf!(None, "{what} 생략 — 직렬화 실패: {e}");
                    return;
                }
            };
            match work.save(&out, &rev.to_string()) {
                Ok(_) => {
                    self.refresh_full_topic("workspace");
                    return;
                }
                Err(e) if e.is_stale() => {}
                Err(e) => {
                    errorf!(None, "{what} 실패: {e}");
                    return;
                }
            }
        }
        infof!(None, "{what} 포기 — 동시 편집으로 3회 stale");
    }
}
