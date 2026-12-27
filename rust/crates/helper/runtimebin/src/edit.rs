//! `edit <경로>` — 편집기 탭으로 파일을 연다.

use otter_shared_apipath as apipath;
use serde_json::json;

use crate::ctx::{Ctx, errf, outf};
use crate::helptext::EDIT_HELP;
use crate::http::{base_url, current_port, http_post_json};
use crate::otterctl::post::{command_rule, otterctl_http_result};

type FileAt<'a> = (&'a str, Option<u32>, Option<u32>);

fn file_at(target: &str) -> Option<FileAt<'_>> {
    let is_file = |p: &str| std::fs::metadata(p).is_ok_and(|m| !m.is_dir());
    if is_file(target) {
        return Some((target, None, None));
    }
    let (head, last) = split_number(target.strip_suffix(':').unwrap_or(target))?;
    if is_file(head) {
        return Some((head, Some(last), None));
    }
    let (path, line) = split_number(head)?;
    is_file(path).then_some((path, Some(line), Some(last)))
}

fn split_number(s: &str) -> Option<(&str, u32)> {
    let (head, n) = s.rsplit_once(':')?;
    n.parse().ok().filter(|n| *n > 0).map(|n| (head, n))
}

pub(crate) fn run_edit(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let Some(target) = args.first() else {
        outf!(ctx, "{EDIT_HELP}");
        return 0;
    };
    if target == "-h" || target == "--help" {
        outf!(ctx, "{EDIT_HELP}");
        return 0;
    }
    let Some((path, line, col)) = file_at(target) else {
        let why = match std::fs::metadata(target) {
            Ok(_) => "폴더입니다",
            Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => "읽을 권한이 없습니다",
            Err(_) => "파일 없음",
        };
        errf!(ctx, "edit: {why}: {target}\n");
        return 1;
    };
    let abs = match otter_gocompat::filepath::abs(path) {
        Ok(a) => a,
        Err(e) => {
            errf!(
                ctx,
                "edit: 경로 변환 실패: {}\n",
                otter_gocompat::oserr::go_error_string(&e)
            );
            return 1;
        }
    };
    let name = otter_gocompat::filepath::base(&abs);
    let mut cmd_args = json!({"name": name, "filePath": abs});
    if let Some(n) = line {
        cmd_args["line"] = json!(n);
    }
    if let Some(n) = col {
        cmd_args["col"] = json!(n);
    }
    let body = json!({"action": "openEditorTab", "args": cmd_args});
    let r = http_post_json(
        &format!("{}{}", base_url(ctx.env), apipath::COMMANDS),
        &body,
    );
    let port = current_port(ctx.env);
    let mut rule = command_rule("edit");
    rule.on_err = Some(Box::new(move |ctx: &mut Ctx<'_>, _e: &str| {
        errf!(ctx, "edit: 서버 연결 실패 (port={port})\n");
        1
    }));
    // REFACTOR3_DEFECTS_SRS FR-RD3-60: 4xx·5xx 는 실패다.
    otterctl_http_result(ctx, rule, r, true)
}
