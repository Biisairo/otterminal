//! `edit <경로>` — 편집기 탭으로 파일을 연다.

use otter_shared_apipath as apipath;
use serde_json::json;

use crate::ctx::{Ctx, errf, outf};
use crate::helptext::EDIT_HELP;
use crate::http::{base_url, http_exit, http_post_json};
use crate::otterctl::post::{command_rule, otterctl_delivery};

pub(crate) fn openable(target: &str) -> Result<String, String> {
    match std::fs::metadata(target) {
        Ok(m) if m.is_dir() => Err(format!("폴더는 편집기로 열지 않습니다: {target}")),
        Ok(_) => otter_gocompat::filepath::abs(target).map_err(|e| {
            format!(
                "경로 변환 실패: {}",
                otter_gocompat::oserr::go_error_string(&e)
            )
        }),
        Err(e) if e.kind() == std::io::ErrorKind::PermissionDenied => {
            Err(format!("읽을 권한이 없습니다: {target}"))
        }
        Err(_) => Err(format!("파일 없음: {target}")),
    }
}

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
    if args.len() > 1 {
        errf!(ctx, "edit: 파일은 하나만 받습니다\n");
        return 2;
    }
    let (path, line, col) = file_at(target).unwrap_or((target.as_str(), None, None));
    let abs = match openable(path) {
        Ok(a) => a,
        Err(why) => {
            errf!(ctx, "edit: {why}\n");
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
    // REFACTOR3_DEFECTS_SRS FR-RD3-60: 4xx·5xx 는 실패다.
    let got = match http_exit(ctx, r, command_rule("edit")) {
        Ok(b) => b,
        Err(code) => return code,
    };
    let code = otterctl_delivery(ctx, "edit", &got);
    if code == 0 {
        outf!(ctx, "편집기 탭으로 엽니다: {abs}\n");
    }
    code
}
