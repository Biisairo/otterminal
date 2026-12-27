//! 탭 없이 도는 백그라운드 도구를 만든다 (RUN_HEADLESS_SRS FR-HLM-1).

use http::StatusCode;
use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use otter_shared_toolhub::{DEFAULT_COLS, DEFAULT_ROWS, Placement};
use otter_shared_toolipc::RECORD_COMMAND;
use otter_webserver_apierr as apierr;
use serde::Deserialize;
use sha2::{Digest, Sha256};

use crate::Server;
use crate::go_embed::{Obj, raw};
use crate::httperr::{decode_json_body, write_json, write_tool_io_error, write_tool_io_error_code};
use crate::req::Req;
use crate::tools_api::off_thread;
use crate::usage::lock;

/// 헤드리스 도구의 화면 크기다 — 그리는 쪽이 없으므로 기본값을 쓴다.
const HEADLESS_COLS: u16 = DEFAULT_COLS;
const HEADLESS_ROWS: u16 = DEFAULT_ROWS;

#[derive(Deserialize, Default)]
#[serde(default)]
struct HeadlessBody {
    cwd: String,
    /// 셸 대신 띄울 명령. 로그에는 길이와 해시만 남긴다.
    command: String,
}

/// Go `redactCmdForLog`: 명령 본문은 비밀을 담을 수 있다.
fn redact_cmd_for_log(command: &str) -> String {
    if command.is_empty() {
        return "none".to_owned();
    }
    let sum = hex::encode(Sha256::digest(command.as_bytes()));
    format!("len:{} sha256:{}", command.len(), &sum[..12])
}

impl Server {
    /// POST /api/tools/headless (FR-HLM-1).
    pub(crate) async fn api_tools_headless(&self, r: &mut Req) -> Response {
        if self.deps.tools.is_none() {
            return write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, "tool hub unavailable");
        }
        let body: HeadlessBody = match decode_json_body(r, 0).await {
            Ok(b) => b,
            Err(res) => return res,
        };
        let folder = std::path::Path::new(&body.cwd);
        if !body.cwd.is_empty() && (folder.is_relative() || !folder.is_dir()) {
            return write_tool_io_error_code(
                StatusCode::BAD_REQUEST,
                apierr::CODE_TOOL_CWD_MISSING,
                &format!("폴더가 없거나 절대 경로가 아닙니다: {}", body.cwd),
            );
        }
        let Some(srv) = self.arc() else {
            return write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, "server gone");
        };
        let (cwd, command) = (body.cwd.clone(), body.command.clone());
        let created = off_thread(move || srv.create_headless_tool(&cwd, &command)).await;
        let tool_id = match created {
            Some(Ok(id)) => id,
            Some(Err(e)) => return write_tool_io_error(StatusCode::INTERNAL_SERVER_ERROR, &e),
            None => return write_tool_io_error(StatusCode::SERVICE_UNAVAILABLE, "server gone"),
        };
        let mut out = Obj::new();
        out.insert("toolId", raw(&tool_id));
        out.insert("cwd", raw(&body.cwd));
        out.insert("command", raw(&body.command));
        out.insert("cols", raw(&HEADLESS_COLS));
        out.insert("rows", raw(&HEADLESS_ROWS));
        out.insert("headless", raw(&true));
        write_json(&out)
    }

    /// Go `createHeadlessTool`: 배경 도구로 만든다 — 탭이 없다.
    fn create_headless_tool(&self, cwd: &str, command: &str) -> Result<String, String> {
        let Some(hub) = self.tools(None) else {
            return Err("tool hub unavailable".to_owned());
        };
        let place = Placement {
            command: command.to_owned(),
            ..Placement::default()
        };
        let tool = hub
            .create(cwd, HEADLESS_COLS, HEADLESS_ROWS, &place)
            .map_err(|e| e.to_string())?;
        if !command.is_empty() {
            lock(&self.agents.commands).insert(tool.id.clone(), command.to_owned());
            self.put_record(RECORD_COMMAND, &tool.id, Some(command));
        }
        hub.set_background(&tool.id, true);
        infof!(
            None,
            "[headless] tool={} cwd={cwd} cmd={} {HEADLESS_COLS}x{HEADLESS_ROWS}",
            tool.id,
            redact_cmd_for_log(command)
        );
        self.broadcast_layout("tools_background_changed", None);
        Ok(tool.id)
    }
}
