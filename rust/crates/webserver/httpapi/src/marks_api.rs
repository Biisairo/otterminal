use http::StatusCode;
use otter_shared_httpresp::Response;
use otter_shared_toolhub::{Mark, MarkOutput, MarkState};
use serde::Serialize;

use crate::Server;
use crate::httperr::{write_json, write_tool_io_error};
use crate::req::Req;
use crate::toolhub::ToolError;

const NO_MARK: &str = "끝난 명령의 표식이 없다";

#[derive(Serialize)]
struct MarksBody {
    marks: Vec<Mark>,
    supported: bool,
}

#[derive(Serialize)]
struct MarkOutputBody {
    cut: bool,
    mark: Mark,
    text: String,
}

fn refuse(e: ToolError) -> Response {
    let status = match e {
        ToolError::NotFound(_) => StatusCode::NOT_FOUND,
        _ => StatusCode::BAD_GATEWAY,
    };
    write_tool_io_error(status, &e.to_string())
}

fn tail(mut o: MarkOutput, bytes: usize) -> MarkOutput {
    if bytes == 0 || o.text.len() <= bytes {
        return o;
    }
    let mut at = o.text.len() - bytes;
    while !o.text.is_char_boundary(at) {
        at += 1;
    }
    o.text.drain(..at);
    o.cut = true;
    o
}

fn number<T: std::str::FromStr>(name: &str, v: &str) -> Result<Option<T>, Response> {
    if v.is_empty() {
        return Ok(None);
    }
    v.parse().map(Some).map_err(|_| {
        write_tool_io_error(
            StatusCode::BAD_REQUEST,
            &format!("{name} 는 0 이상의 정수여야 한다: {v}"),
        )
    })
}

impl Server {
    async fn marks_of(&self, r: &Req, tool: &str) -> Result<Option<Vec<Mark>>, Response> {
        let Some(hub) = self.tools(Some(r)) else {
            return Ok(None);
        };
        let id = tool.to_owned();
        tokio::task::spawn_blocking(move || hub.marks_tool(&id))
            .await
            .unwrap_or_else(|e| Err(ToolError::Other(e.to_string())))
            .map_err(refuse)
    }

    fn marks_target(&self, r: &Req) -> Result<String, Response> {
        self.tool_io_ready()?;
        self.resolve_tool_id(&r.query().get_or_empty("id"))
    }

    pub(crate) async fn api_tool_marks(&self, r: &mut Req) -> Response {
        self.mark_list(r).await.unwrap_or_else(|res| res)
    }

    async fn mark_list(&self, r: &Req) -> Result<Response, Response> {
        let tool = self.marks_target(r)?;
        let from: u64 = number("from", &r.query().get_or_empty("from"))?.unwrap_or(0);
        let marks = self.marks_of(r, &tool).await?;
        Ok(write_json(&MarksBody {
            supported: marks.is_some(),
            marks: marks
                .unwrap_or_default()
                .into_iter()
                .filter(|m| m.id >= from)
                .collect(),
        }))
    }

    pub(crate) async fn api_tool_mark_output(&self, r: &mut Req) -> Response {
        self.mark_output(r).await.unwrap_or_else(|res| res)
    }

    async fn mark_output(&self, r: &Req) -> Result<Response, Response> {
        let tool = self.marks_target(r)?;
        let q = r.query();
        let want: Option<u64> = number("mark", &q.get_or_empty("mark"))?;
        let bytes: usize = number("bytes", &q.get_or_empty("bytes"))?.unwrap_or(0);
        let marks = self.marks_of(r, &tool).await?.unwrap_or_default();
        let picked = marks.into_iter().rev().find(|m| match want {
            Some(id) => m.id == id,
            None => m.state != MarkState::Running,
        });
        let (Some(mark), Some(hub)) = (picked, self.tools(Some(r))) else {
            return Err(write_tool_io_error(StatusCode::NOT_FOUND, NO_MARK));
        };
        let id = mark.id;
        let out = tokio::task::spawn_blocking(move || hub.mark_output_tool(&tool, id))
            .await
            .unwrap_or_else(|e| Err(ToolError::Other(e.to_string())))
            .map_err(refuse)?;
        let out = tail(out, bytes);
        Ok(write_json(&MarkOutputBody {
            cut: out.cut,
            mark,
            text: out.text,
        }))
    }
}
