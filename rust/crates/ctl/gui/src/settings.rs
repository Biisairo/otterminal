//! GUI 가 읽는 `settings.json` 의 키 (FR-GUI-71·90).

use std::path::Path;

use serde_json::Value;

pub const SETTINGS_FILE: &str = "settings.json";
const DEFAULT_THEME: &str = "Tokyo Night";
const DEFAULT_LIGHT_THEME: &str = "GitHub Light";

/// 웹의 부팅 값(`themes.js`)을 기본으로 한다.
#[derive(Clone, Debug, PartialEq)]
pub struct UiSettings {
    pub theme_name: String,
    pub follow_system: bool,
    pub name_dark: String,
    pub name_light: String,
    pub custom: Option<Value>,
    pub theme_color: String,
    pub locale: String,
}

impl Default for UiSettings {
    fn default() -> Self {
        Self {
            theme_name: DEFAULT_THEME.to_owned(),
            follow_system: false,
            name_dark: DEFAULT_THEME.to_owned(),
            name_light: DEFAULT_LIGHT_THEME.to_owned(),
            custom: None,
            theme_color: String::new(),
            locale: String::new(),
        }
    }
}

/// 깨졌거나 객체가 아니면 기본값이다. 키마다 타입이 틀리면 그 키만 기본값이다.
pub fn parse_settings(raw: &[u8]) -> UiSettings {
    let mut s = UiSettings::default();
    let Ok(Value::Object(m)) = serde_json::from_slice::<Value>(raw) else {
        return s;
    };
    let text = |k: &str| m.get(k).and_then(Value::as_str).map(str::to_owned);
    if let Some(v) = text("themeName") {
        s.theme_name = v;
    }
    if let Some(v) = text("themeNameDark") {
        s.name_dark = v;
    }
    if let Some(v) = text("themeNameLight") {
        s.name_light = v;
    }
    if let Some(v) = text("themeColor") {
        s.theme_color = v;
    }
    if let Some(v) = text("locale") {
        s.locale = v;
    }
    s.follow_system = m
        .get("themeFollowSystem")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    // 이름이 있으면 사용자 정의는 보관만 한 것이다 (FR-UQF-132).
    if text("themeName").is_none() {
        s.custom = m.get("customTheme").filter(|v| v.is_object()).cloned();
    }
    s
}

/// 홈의 `settings.json` 이다. 없거나 읽지 못하면 기본값이다.
pub fn read_settings(home: &Path) -> UiSettings {
    std::fs::read(home.join(SETTINGS_FILE))
        .map(|b| parse_settings(&b))
        .unwrap_or_default()
}

#[cfg(test)]
#[path = "tests/settings.rs"]
mod tests;
