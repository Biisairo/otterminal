use super::*;
use crate::settings::UiSettings;

const UI_KEYS: [&str; 11] = [
    "bg",
    "sidebarBg",
    "border",
    "accent",
    "accent2",
    "text",
    "textMuted",
    "textBright",
    "textDim",
    "danger",
    "accentBorder",
];

#[test]
fn embedded_catalog_has_54_complete_themes() {
    let cat = Catalog::embedded();
    assert_eq!(cat.len(), 54);
    let names = cat.names();
    assert_eq!(names[0], "Tokyo Night");
    assert_eq!(names[1], "GitHub Light");
    assert!(names.contains(&"Cobalt²"));
    for n in names {
        let t = cat.get(n).unwrap();
        for k in UI_KEYS {
            assert!(t.ui.contains_key(k), "{n}: ui.{k}");
        }
        assert_eq!(t.terminal.len(), 22, "{n}: terminal");
    }
    assert_eq!(cat.get("GitHub Light").unwrap().mode, Mode::Light);
    assert_eq!(cat.get("Tokyo Night").unwrap().ui["bg"], "#1a1b26");
}

#[test]
fn parse_reads_mode_ui_terminal() {
    let src = "const THEMES={\n  'A b':{\n    mode:'light',\n    ui:{bg:'#ffffff',accent:'#0969da'},\n    terminal:{background:'#ffffff'},\n  },\n};";
    let cat = Catalog::parse(src);
    assert_eq!(cat.len(), 1);
    let t = cat.get("A b").unwrap();
    assert_eq!(t.mode, Mode::Light);
    assert_eq!(t.ui["accent"], "#0969da");
    assert_eq!(t.terminal["background"], "#ffffff");
}

fn s() -> UiSettings {
    UiSettings::default()
}

#[test]
fn resolve_uses_theme_name() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.theme_name = "Nord".into();
    assert_eq!(resolve(&cat, &st, true), cat.get("Nord").unwrap().clone());
}

#[test]
fn resolve_unknown_name_falls_back_to_base() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.theme_name = "없는 테마".into();
    assert_eq!(
        resolve(&cat, &st, false),
        cat.get(BASE_THEME).unwrap().clone()
    );
}

#[test]
fn follow_system_picks_slot_and_ignores_custom() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.follow_system = true;
    st.name_dark = "Nord".into();
    st.name_light = "GitHub Light".into();
    st.custom = Some(serde_json::json!({"mode":"light","ui":{"bg":"#123456"}}));
    assert_eq!(resolve(&cat, &st, true), cat.get("Nord").unwrap().clone());
    assert_eq!(
        resolve(&cat, &st, false),
        cat.get("GitHub Light").unwrap().clone()
    );
    st.name_dark = "없음".into();
    assert_eq!(
        resolve(&cat, &st, true),
        cat.get(BASE_THEME).unwrap().clone()
    );
}

#[test]
fn custom_theme_is_sanitized_over_base() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.theme_name = "Nord".into();
    st.custom = Some(serde_json::json!({
        "mode": "light",
        "ui": {"bg": "#123456", "accent": "red", "text": "#11223344", "extra": "#abcdef", "danger": 5},
        "terminal": {"background": "#000000", "foreground": "<b>"}
    }));
    let t = resolve(&cat, &st, true);
    let base = cat.get(BASE_THEME).unwrap();
    assert_eq!(t.mode, Mode::Light);
    assert_eq!(t.ui["bg"], "#123456");
    assert_eq!(t.ui["accent"], base.ui["accent"]);
    assert_eq!(t.ui["text"], "#11223344");
    assert_eq!(t.ui["extra"], "#abcdef");
    assert_eq!(t.ui["danger"], base.ui["danger"]);
    assert_eq!(t.terminal["background"], "#000000");
    assert_eq!(t.terminal["foreground"], base.terminal["foreground"]);
}

#[test]
fn custom_theme_mode_other_than_light_is_dark() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.custom = Some(serde_json::json!({"mode": "neon"}));
    assert_eq!(resolve(&cat, &st, false).mode, Mode::Dark);
}

#[test]
fn resolve_applies_theme_color() {
    let cat = Catalog::embedded();
    let mut st = s();
    st.theme_color = "#331414".into();
    let t = resolve(&cat, &st, true);
    assert_eq!(
        t,
        crate::theme_color::theme_color_theme(&cat, cat.get(BASE_THEME).unwrap(), "#331414")
    );
    assert_eq!(t.ui["bg"], "#331414");
    assert_ne!(t.ui["accent"], cat.get(BASE_THEME).unwrap().ui["accent"]);
}

#[test]
fn color_parses_rgb_and_rgba() {
    assert_eq!(parse_color("#102030"), Some([0x10, 0x20, 0x30, 0xff]));
    assert_eq!(parse_color("#10203040"), Some([0x10, 0x20, 0x30, 0x40]));
    assert_eq!(parse_color("#10203"), None);
    assert_eq!(parse_color("102030"), None);
    assert_eq!(parse_color("#zz2030"), None);
}
