//! GUI 판의 옵션 선택 창 (GUI_APP_SRS).
//!
//! 순수 로직(진입 판정·테마·테마색·폼→인자·ANSI·글꼴·문구·권한 상승 명령)과 화면으로 나뉜다.

mod app;
mod fonts;
mod style;
pub mod sys;

pub use app::run;

pub mod ansi;
pub mod contrast;
pub mod elevate;
pub mod entry;
pub mod flow;
pub mod font;
pub mod form;
pub mod i18n;
pub mod icon;
pub mod launcher;
pub mod layout;
pub mod lines;
pub mod quote;
pub mod runner;
pub mod selfupdate;
pub mod settings;
pub mod stop;
pub mod theme;
pub mod theme_color;
pub mod updater;
pub mod watch;

/// GUI 판의 `otterminal gui` 다. 화면이 없으면 알리고 1 이다 (FR-GUI-13).
pub fn launch(stderr: &mut dyn std::io::Write) -> i32 {
    let display = entry::has_display(entry::Os::current(), &entry::process_env);
    entry::launch_with(display, &run, stderr)
}
