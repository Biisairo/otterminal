use super::*;

#[test]
fn defaults_match_web_boot_values() {
    let s = UiSettings::default();
    assert_eq!(s.theme_name, "Tokyo Night");
    assert_eq!(s.name_dark, "Tokyo Night");
    assert_eq!(s.name_light, "GitHub Light");
    assert!(!s.follow_system);
    assert!(s.custom.is_none());
    assert_eq!(s.theme_color, "");
    assert_eq!(s.locale, "");
}

#[test]
fn parses_known_keys() {
    let s = parse_settings(
        r##"{"themeName":"Cobalt²","themeFollowSystem":true,"themeNameDark":"Nord",
        "themeNameLight":"GitHub Light","customTheme":{"mode":"light"},"themeColor":"#ff0000","seedColor":"#00ff00","locale":"en","other":1}"##
            .as_bytes(),
    );
    assert_eq!(s.theme_name, "Cobalt²");
    assert!(s.follow_system);
    assert_eq!(s.name_dark, "Nord");
    assert!(s.custom.is_none(), "이름이 있으면 보관만 한 것이다");
    assert_eq!(s.theme_color, "#ff0000");
    assert_eq!(s.locale, "en");
}

#[test]
fn wrong_types_fall_back_per_key() {
    let s = parse_settings(br#"{"themeName":3,"themeFollowSystem":"yes","customTheme":null,"themeColor":false,"locale":"en"}"#);
    assert_eq!(s.theme_name, "Tokyo Night");
    assert!(!s.follow_system);
    assert!(s.custom.is_none());
    assert_eq!(s.theme_color, "");
    assert_eq!(s.locale, "en");
}

#[test]
fn old_seed_color_is_ignored() {
    assert_eq!(
        parse_settings(br##"{"seedColor":"#ff0000"}"##).theme_color,
        ""
    );
}

#[test]
fn custom_theme_applies_without_a_name() {
    let want = Some(serde_json::json!({"mode":"light"}));
    for raw in [
        r#"{"themeName":null,"customTheme":{"mode":"light"}}"#,
        r#"{"customTheme":{"mode":"light"}}"#,
    ] {
        assert_eq!(parse_settings(raw.as_bytes()).custom, want, "{raw}");
    }
}

#[test]
fn custom_theme_must_be_object() {
    assert!(parse_settings(br#"{"customTheme":[1]}"#).custom.is_none());
    assert!(parse_settings(br#"{"customTheme":"x"}"#).custom.is_none());
}

#[test]
fn broken_or_non_object_json_gives_defaults() {
    assert_eq!(parse_settings(b"{not json"), UiSettings::default());
    assert_eq!(parse_settings(b"[1,2]"), UiSettings::default());
    assert_eq!(parse_settings(b""), UiSettings::default());
}

#[test]
fn read_settings_from_home() {
    let d = tempfile::tempdir().unwrap();
    assert_eq!(read_settings(d.path()), UiSettings::default());
    std::fs::write(d.path().join(SETTINGS_FILE), br#"{"themeName":"Nord"}"#).unwrap();
    assert_eq!(read_settings(d.path()).theme_name, "Nord");
}
