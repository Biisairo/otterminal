//! `GET /api/whoami` (Go `handlers_whoami.go`, OTTERCTL_WHO_AM_I_SRS FR-API-WAI-1).
//!
//! 호출자의 TCP 출발 포트 → clientPID → 도구(부모 사슬)를 주입된 해석기로 찾고, 워크스페이스 항목과
//! 터미널 크기를 덧붙인다. `?toolId=` 가 오면(데몬 모드) 그 도구가 있는지만 본다.

use http::StatusCode;
use otter_shared_httpresp::{self as httpresp, Response};
use otter_shared_workspace as workspace;
use otter_webserver_apierr as apierr;
use serde::Serialize;

use crate::Server;
use crate::httperr::{http_err, write_tool_io_error};
use crate::req::Req;
use crate::tools_api::off_thread;

/// Go 의 `map[string]any` 응답이다 — 키는 바이트 순이다.
#[derive(Serialize, Default)]
struct WhoAmI {
    focused: bool,
    label: String,
    #[serde(rename = "paneUuid")]
    pane_uuid: String,
    #[serde(rename = "shellPid")]
    shell_pid: i64,
    short: String,
    #[serde(rename = "sizeCols")]
    size_cols: i64,
    #[serde(rename = "sizeRows")]
    size_rows: i64,
    tab: String,
    #[serde(rename = "toolId")]
    tool_id: String,
    uuid: String,
    window: String,
    #[serde(rename = "windowUuid")]
    window_uuid: String,
}

impl Server {
    /// GET /api/whoami.
    pub(crate) async fn api_who_am_i(&self, r: &mut Req) -> Response {
        let mut tool_id = r.q("toolId");
        let mut shell_pid = 0;
        if !tool_id.is_empty() {
            if let Some(t) = self.tools(Some(r)) {
                let id = tool_id.clone();
                if off_thread(move || t.get(&id)).await.flatten().is_none() {
                    return write_tool_io_error(
                        StatusCode::NOT_FOUND,
                        &format!("tool not found: {tool_id}"),
                    );
                }
            }
        } else if let Some(who) = self.deps.who_am_i.clone() {
            let addr = r.remote_addr.clone();
            let res = off_thread(move || who.resolve_client_pane(&addr).map_err(|e| e.to_string()))
                .await
                .unwrap_or_else(|| Err("whoami canceled".to_owned()));
            match res {
                Ok((id, pid)) => (tool_id, shell_pid) = (id, pid),
                Err(e) => {
                    return write_tool_io_error(
                        StatusCode::NOT_FOUND,
                        &format!("{e} — otterminal 터미널 탭 안에서 부르세요"),
                    );
                }
            }
        } else {
            return http_err(
                "whoami unavailable",
                StatusCode::INTERNAL_SERVER_ERROR,
                apierr::CODE_INTERNAL,
            );
        }
        let mut resp = WhoAmI {
            tool_id,
            shell_pid,
            ..WhoAmI::default()
        };
        let hub = self.tools(Some(r));
        let work = self.deps.work.clone();
        let id = resp.tool_id.clone();
        let found = off_thread(move || {
            let size = hub.and_then(|t| t.list().into_iter().find(|p| p.id == id));
            let entry = work.and_then(|w| w.entries().into_iter().find(|e| e.tool_id == id));
            (size, entry)
        })
        .await;
        if let Some((size, entry)) = found {
            let mut fg_name = String::new();
            if let Some(p) = size {
                resp.size_cols = p.cols;
                resp.size_rows = p.rows;
                resp.shell_pid = if p.pid == 0 { resp.shell_pid } else { p.pid };
                fg_name = p.fg_name;
            }
            if let Some(e) = entry {
                resp.tab = workspace::tab_display_name(&e.tab_name, e.auto_name, &fg_name, || {
                    self.deps.settings.as_ref().is_none_or(|s| s.fg_tab_names())
                })
                .to_owned();
                resp.focused = !e.tab_uuid.is_empty() && e.tab_uuid == self.focus.focused_tab();
                resp.label = e.label;
                resp.uuid = e.tab_uuid;
                resp.short = e.short_code;
                resp.window = e.window_name;
                resp.window_uuid = e.window_uuid;
                resp.pane_uuid = e.pane_uuid;
            } else if let Some(name) = self.home_name(&resp.tool_id) {
                resp.tab = name;
            }
        }
        httpresp::json(StatusCode::OK, &resp)
    }
}
