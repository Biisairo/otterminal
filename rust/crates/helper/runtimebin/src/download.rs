//! `download` — 터미널에 OSC 777 Download 를 써서 브라우저가 파일을 받게 한다.

use std::io::ErrorKind;
use std::path::Path;

use crate::ctx::{Ctx, errf, outf};
use crate::helptext::DOWNLOAD_HELP;

pub(crate) fn run_download(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let Some(target) = args.first() else {
        errf!(ctx, "{DOWNLOAD_HELP}");
        return 1;
    };
    if target == "-h" || target == "--help" {
        outf!(ctx, "{DOWNLOAD_HELP}");
        return 0;
    }
    match sendable_path(target) {
        Ok(path) => {
            outf!(ctx, "\x1b]777;Download;{path}\x07");
            0
        }
        Err(why) => {
            errf!(ctx, "download: {why}: {target}\n");
            1
        }
    }
}

fn sendable_path(target: &str) -> Result<String, &'static str> {
    let path = Path::new(target);
    let meta = std::fs::metadata(path).map_err(|e| reason(&e))?;
    let abs = otter_gocompat::filepath::abs(target).map_err(|e| reason(&e))?;
    if meta.is_dir() {
        std::fs::read_dir(path).map_err(|e| reason(&e))?;
        return Ok(format!("{}/", abs.trim_end_matches('/')));
    }
    if !meta.is_file() {
        return Err("파일이나 폴더가 아닙니다");
    }
    std::fs::File::open(path).map_err(|e| reason(&e))?;
    Ok(abs)
}

fn reason(e: &std::io::Error) -> &'static str {
    match e.kind() {
        ErrorKind::NotFound | ErrorKind::NotADirectory => "파일 없음",
        ErrorKind::PermissionDenied => "읽을 권한이 없습니다",
        _ => "읽을 수 없습니다",
    }
}
