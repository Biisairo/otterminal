use super::*;
use crate::form::ActionId;

const GREEN: &str = "assets/brand/otter-14-green.svg";
const YELLOW: &str = "assets/brand/otter-14-yellow.svg";
const RED: &str = "assets/brand/otter-14-red.svg";
const BASE: &str = "assets/brand/otter-15.svg";
const SLEEP: &str = "assets/brand/otter-02.svg";
const AWAKE: &str = "assets/brand/otter-01.svg";

#[test]
fn starts_checking() {
    let s = Status::new();
    assert_eq!(s.server, ServerState::Checking);
    assert_eq!(s.face(), YELLOW);
    assert_eq!(s.banner(), SLEEP);
    assert_eq!(s.primary(), Primary::Start);
    assert!(s.primary_enabled());
    assert_eq!(s.hint_key(), "launcher.hint.checking");
}

#[test]
fn health_zero_means_running() {
    let mut s = Status::new();
    s.health_done(Some(0));
    assert_eq!(s.server, ServerState::Running);
    assert_eq!(s.face(), GREEN);
    assert_eq!(s.banner(), AWAKE);
    assert_eq!(s.primary(), Primary::Window);
    assert_eq!(s.hint_key(), "launcher.hint.running");
}

#[test]
fn health_failure_or_spawn_error_means_stopped() {
    for code in [Some(1), Some(2), None] {
        let mut s = Status::new();
        s.health_done(code);
        assert_eq!(s.server, ServerState::Stopped, "{code:?}");
        assert_eq!(s.face(), BASE);
        assert_eq!(s.banner(), SLEEP);
        assert_eq!(s.primary(), Primary::Start);
        assert_eq!(s.hint_key(), "launcher.hint.stopped");
    }
}

#[test]
fn restart_only_when_running_and_idle() {
    let mut s = Status::new();
    assert!(!s.restart_enabled(), "확인 중");
    s.health_done(Some(1));
    assert!(!s.restart_enabled(), "꺼짐");
    s.health_done(Some(0));
    assert!(s.restart_enabled(), "실행 중");
    s.run_started();
    assert!(!s.restart_enabled(), "액션 실행 중");
    assert_eq!(
        crate::i18n::t(crate::i18n::Locale::Ko, "launcher.restart"),
        "다시 시작"
    );
    assert_eq!(
        crate::i18n::t(crate::i18n::Locale::En, "launcher.restart"),
        "Restart"
    );
}

#[test]
fn busy_run_disables_primary_and_turns_yellow() {
    let mut s = Status::new();
    s.health_done(Some(0));
    s.run_started();
    assert!(!s.primary_enabled());
    assert_eq!(s.face(), YELLOW);
    s.run_finished(Some(0));
    assert!(s.primary_enabled());
    assert_eq!(
        s.server,
        ServerState::Checking,
        "실행이 끝나면 다시 확인한다"
    );
}

#[test]
fn failed_run_turns_red_until_next_success() {
    let mut s = Status::new();
    s.health_done(Some(1));
    s.run_started();
    s.run_finished(Some(3));
    s.health_done(Some(1));
    assert_eq!(s.face(), RED);
    s.run_started();
    s.run_finished(None);
    s.health_done(Some(0));
    assert_eq!(s.face(), RED, "강제 종료도 실패다");
    s.run_started();
    s.run_finished(Some(0));
    s.health_done(Some(0));
    assert_eq!(s.face(), GREEN);
}

#[test]
fn recheck_goes_to_checking() {
    let mut s = Status::new();
    s.health_done(Some(0));
    s.recheck();
    assert_eq!(s.server, ServerState::Checking);
    assert_eq!(s.face(), YELLOW);
}

#[test]
fn primary_maps_to_actions() {
    assert_eq!(Primary::Start.action(), ActionId::Start);
    assert_eq!(Primary::Window.action(), ActionId::Window);
    assert_eq!(Primary::Start.label_key(), "launcher.start");
    assert_eq!(Primary::Window.label_key(), "launcher.window");
}

#[test]
fn tools_are_twelve_in_table_order() {
    let home = [
        ActionId::Start,
        ActionId::Stop,
        ActionId::Window,
        ActionId::Version,
    ];
    assert_eq!(TOOLS.len(), 12);
    let expected: Vec<_> = ActionId::ALL
        .iter()
        .copied()
        .filter(|a| !home.contains(a))
        .collect();
    assert_eq!(TOOLS.to_vec(), expected);
    for a in ActionId::ALL {
        assert!(
            TOOLS.contains(&a) ^ home.contains(&a),
            "{a:?} 는 한 곳에서만 닿는다"
        );
    }
}

/// WEB_GUI_UNSLOP_SRS TC-WGU-15: 그림은 배너(큰 수달·상태 얼굴)와 위험 확인 창에만 있다.
#[test]
fn arts_live_in_banner_and_status_only() {
    let mut want = vec![SLEEP, AWAKE, BASE, GREEN, YELLOW, RED];
    let mut got = ALL_ARTS.to_vec();
    want.sort_unstable();
    got.sort_unstable();
    assert_eq!(got, want);
    assert_eq!(CONFIRM_ART, RED);
}

#[test]
fn every_art_is_embedded() {
    for a in ALL_ARTS {
        let bytes = otter_web_assets::get(a).unwrap_or_else(|| panic!("{a} 가 임베드되지 않았다"));
        assert!(
            bytes.starts_with(b"<svg") || bytes.starts_with(b"<?xml"),
            "{a}"
        );
    }
}

/// WEB_GUI_UNSLOP_SRS TC-WGU-13: 홈 미리보기는 명령 한 줄이고, 바닥 줄에 장식이 없다.
#[test]
fn home_preview_is_one_command_line() {
    let app = include_str!("../app.rs");
    for gone in ["launcher.lcd", "CURSOR_SIZE", "★"] {
        assert!(!app.contains(gone), "app.rs 에 {gone} 가 남았다");
    }
    let table = include_str!("../i18n.rs");
    assert!(
        !table.contains("launcher.lcd"),
        "문구 표에 launcher.lcd 가 남았다"
    );
    assert_eq!(
        table.matches("\"launcher.banner.port\"").count(),
        2,
        "ko·en 둘 다에 있어야 한다"
    );
}

#[test]
fn url_uses_loopback() {
    assert_eq!(url("58146"), "http://127.0.0.1:58146");
}
