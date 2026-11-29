//! 한글 글꼴 찾기 (FR-GUI-80~83).

use std::path::{Path, PathBuf};

use crate::entry::Os;

const MAC_FONTS: [&str; 2] = [
    "/System/Library/Fonts/AppleSDGothicNeo.ttc",
    "/System/Library/Fonts/Supplemental/AppleGothic.ttf",
];
const LINUX_FONTS: [&str; 8] = [
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJKkr-Regular.otf",
    "/usr/share/fonts/noto/NotoSansKR-Regular.otf",
    "/usr/share/fonts/google-noto-sans-kr-fonts/NotoSansKR-Regular.otf",
    "/usr/share/fonts/truetype/nanum/NanumGothic.ttf",
    "/usr/share/fonts/nanum/NanumGothic.ttf",
];
const WINDOWS_FONT_FILES: [&str; 2] = ["malgun.ttf", "gulim.ttc"];
const WINDOWS_DIR_VAR: &str = "WINDIR";
const WINDOWS_DEFAULT_DIR: &str = r"C:\Windows";
const WINDOWS_FONT_DIR: &str = "Fonts";

/// OS 별 후보 경로다. 앞의 것이 먼저다.
pub fn candidates(os: Os, env: &dyn Fn(&str) -> Option<String>) -> Vec<PathBuf> {
    match os {
        Os::MacOs => MAC_FONTS.iter().map(PathBuf::from).collect(),
        Os::Linux => LINUX_FONTS.iter().map(PathBuf::from).collect(),
        Os::Windows => {
            let dir = env(WINDOWS_DIR_VAR)
                .filter(|d| !d.is_empty())
                .unwrap_or_else(|| WINDOWS_DEFAULT_DIR.to_owned());
            let fonts = PathBuf::from(dir).join(WINDOWS_FONT_DIR);
            WINDOWS_FONT_FILES.iter().map(|f| fonts.join(f)).collect()
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum FontPick {
    System(PathBuf, Vec<u8>),
    Embedded,
}

/// 처음 읽히는 비어 있지 않은 후보다. 없으면 내장 글꼴이다.
pub fn pick(candidates: &[PathBuf], read: &dyn Fn(&Path) -> Option<Vec<u8>>) -> FontPick {
    candidates
        .iter()
        .find_map(|p| {
            read(p)
                .filter(|b| !b.is_empty())
                .map(|b| FontPick::System(p.clone(), b))
        })
        .unwrap_or(FontPick::Embedded)
}

pub fn read_file(p: &Path) -> Option<Vec<u8>> {
    std::fs::read(p).ok()
}

#[cfg(test)]
#[path = "tests/font.rs"]
mod tests;
