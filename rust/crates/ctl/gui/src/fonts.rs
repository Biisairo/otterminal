//! 글꼴 설치 (FR-GUI-80~82). 한글 글꼴을 비례·고정폭 글꼴 모두의 대체 글꼴로 붙인다.

use std::sync::Arc;

use eframe::egui;
use egui::{FontData, FontDefinitions, FontFamily};

use crate::entry::{Os, process_env};
use crate::font::{FontPick, candidates, pick, read_file};

pub(crate) const KOREAN_FONT: &str = "otter-korean";
/// OS 에 한글 글꼴이 없을 때 쓴다. Noto Sans KR 부분 글꼴이다 (SIL OFL 1.1, `assets/NotoSansKR-OFL.txt`).
pub const EMBEDDED_FONT: &[u8] = include_bytes!("../assets/NotoSansKR-Subset.ttf");

pub fn definitions(choice: FontPick) -> FontDefinitions {
    let bytes = match choice {
        FontPick::System(_, b) => b,
        FontPick::Embedded => EMBEDDED_FONT.to_vec(),
    };
    let mut fonts = FontDefinitions::default();
    fonts.font_data.insert(
        KOREAN_FONT.to_owned(),
        Arc::new(FontData::from_owned(bytes)),
    );
    for fam in [FontFamily::Proportional, FontFamily::Monospace] {
        fonts
            .families
            .entry(fam)
            .or_default()
            .push(KOREAN_FONT.to_owned());
    }
    fonts
}

pub fn install(ctx: &egui::Context) {
    let choice = pick(&candidates(Os::current(), &process_env), &read_file);
    ctx.set_fonts(definitions(choice));
}

#[cfg(test)]
#[path = "tests/fonts.rs"]
mod tests;
