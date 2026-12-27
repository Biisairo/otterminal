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
        Err(_) => Err(format!("파일 없음: {target}")),
    }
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
    let abs = match openable(target) {
        Ok(a) => a,
        Err(why) => {
            errf!(ctx, "edit: {why}\n");
            return 1;
        }
    };
    let name = otter_gocompat::filepath::base(&abs);
    let body = json!({
        "action": "openEditorTab",
        "args": {"name": name, "filePath": abs},
    });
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
