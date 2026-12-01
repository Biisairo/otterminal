use eframe::egui::text::LayoutJob;
use eframe::egui::{self, Color32, FontId, TextFormat};

use super::*;
use crate::entry::Os;
use crate::style::FS_MONO;

fn v(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn posix_quotes_only_when_needed() {
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["start", "--port", "80"])),
        "otterminal start --port 80"
    );
    assert_eq!(
        command_line(
            Os::MacOs,
            "otterminal",
            &v(&["backup", "--out", "/a b.zip"])
        ),
        "otterminal backup --out '/a b.zip'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["x", "it's"])),
        r"otterminal x 'it'\''s'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["홈"])),
        "otterminal '홈'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&[""])),
        "otterminal ''"
    );
    assert_eq!(
        command_line(Os::Linux, "/a b/otterminal", &v(&[])),
        "'/a b/otterminal'"
    );
}

#[test]
fn powershell_doubles_single_quotes() {
    assert_eq!(
        command_line(
            Os::Windows,
            "otterminal.exe",
            &v(&["backup", "--out", r"C:\a b.zip"])
        ),
        r"otterminal.exe backup --out 'C:\a b.zip'"
    );
    assert_eq!(
        command_line(Os::Windows, "otterminal.exe", &v(&["it's"])),
        "otterminal.exe 'it''s'"
    );
    assert_eq!(
        command_line(Os::Windows, r"C:\x y\o.exe", &v(&["version"])),
        r"& 'C:\x y\o.exe' version"
    );
}

fn cols(s: &str) -> f32 {
    s.chars().count() as f32
}

const APP: &str = "/Applications/otterminal.app/Contents/MacOS/otterctl serve --port 80";
const APP_ROWS: [&str; 4] = [
    "/Applications/",
    "otterminal.app/Contents/",
    "MacOS/otterctl serve ",
    "--port 80",
];

#[test]
fn preview_rows_break_after_space_or_path_separator() {
    let out = preview_rows("$ ", APP, 25.5, cols);
    assert_eq!(out.replace('\n', ""), APP);
    assert_eq!(out.split('\n').collect::<Vec<_>>(), APP_ROWS);
    let win = r"C:\Program Files\otterminal\otterminal.exe version";
    let out = preview_rows("$ ", win, 20.5, cols);
    assert_eq!(
        out.split('\n').collect::<Vec<_>>(),
        [
            r"C:\Program Files\",
            r"otterminal\",
            "otterminal.exe ",
            "version"
        ]
    );
}

#[test]
fn preview_rows_keep_short_and_long_tokens_whole() {
    assert_eq!(
        preview_rows("$ ", "otterminal start", 40.0, cols),
        "otterminal start"
    );
    assert_eq!(
        preview_rows("$ ", "aaaaaaaaaaaa", 5.0, cols),
        "aaaaaaaaaaaa"
    );
    let long = "--name=aaaaaaaaaaaaaaaaaaaaaaaa";
    assert_eq!(
        preview_rows("$ ", &format!("a {long} b"), 10.0, cols),
        format!("a \n{long} \nb")
    );
    assert_eq!(preview_rows("$ ", "", 10.0, cols), "");
}

#[test]
fn egui_wraps_preview_only_where_rows_were_broken() {
    let ctx = egui::Context::default();
    ctx.run_ui(egui::RawInput::default(), |_| {})
        .textures_delta
        .clear();
    let font = FontId::monospace(FS_MONO);
    let width = |s: &str| {
        ctx.fonts_mut(|f| {
            f.layout_no_wrap(s.to_owned(), font.clone(), Color32::WHITE)
                .size()
                .x
        })
    };
    let max = width(&"M".repeat(25)) + width("M") / 2.0;
    let lay = |text: &str| -> Vec<String> {
        let mut job = LayoutJob::default();
        job.append(text, 0.0, TextFormat::simple(font.clone(), Color32::WHITE));
        job.wrap.max_width = max;
        job.wrap.break_anywhere = false;
        let g = ctx.fonts_mut(|f| f.layout_job(job));
        g.rows
            .iter()
            .map(|r| r.glyphs.iter().map(|g| g.chr).collect())
            .collect()
    };
    let raw = lay(&format!("$ {APP}"));
    assert!(raw.iter().any(|r| r.ends_with('.')), "{raw:?}");
    let shaped = lay(&format!("$ {}", preview_rows("$ ", APP, max, width)));
    let mut want: Vec<String> = APP_ROWS.iter().map(|r| (*r).to_owned()).collect();
    want[0] = format!("$ {}", want[0]);
    assert_eq!(shaped, want);
}
