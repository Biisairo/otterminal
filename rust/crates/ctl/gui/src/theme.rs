//! 테마 해석 (FR-GUI-70~73). 색 표는 임베드된 웹 JS 에서 읽는다 (D-GUI-5).

use std::collections::BTreeMap;

use regex::Regex;
use serde_json::Value;

use crate::settings::UiSettings;
use crate::theme_color::theme_color_theme;

/// 웹의 `THEME_BASE_NAME` 이다. 이름을 찾지 못하면 이것이다.
pub const BASE_THEME: &str = "Tokyo Night";
const LIGHT_SLOT_DEFAULT: &str = "GitHub Light";
const CATALOG_FILES: [&str; 2] = ["js/ui/themes.js", "js/ui/themes-catalog.js"];

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mode {
    Dark,
    Light,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Theme {
    pub mode: Mode,
    pub ui: BTreeMap<String, String>,
    pub terminal: BTreeMap<String, String>,
}

impl Theme {
    fn empty() -> Self {
        Self {
            mode: Mode::Dark,
            ui: BTreeMap::new(),
            terminal: BTreeMap::new(),
        }
    }

    pub fn ui_color(&self, key: &str) -> Option<[u8; 4]> {
        self.ui.get(key).and_then(|v| parse_color(v))
    }

    pub fn term_color(&self, key: &str) -> Option<[u8; 4]> {
        self.terminal.get(key).and_then(|v| parse_color(v))
    }
}

/// `#rrggbb` 나 `#rrggbbaa` 다. 웹의 `THEME_COLOR_RE` 와 같은 모양만 받는다.
pub fn parse_color(s: &str) -> Option<[u8; 4]> {
    let hex = s.strip_prefix('#')?;
    if !(hex.len() == 6 || hex.len() == 8) || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let byte = |i: usize| u8::from_str_radix(&hex[i..i + 2], 16).ok();
    let alpha = if hex.len() == 8 { byte(6)? } else { u8::MAX };
    Some([byte(0)?, byte(2)?, byte(4)?, alpha])
}

#[derive(Clone, Debug, Default)]
pub struct Catalog {
    entries: Vec<(String, Theme)>,
}

struct Patterns {
    name: Regex,
    mode: Regex,
    section: Regex,
    pair: Regex,
}

fn patterns() -> Option<Patterns> {
    Some(Patterns {
        name: Regex::new(r"^\s*'((?:[^'\\]|\\.)*)':\{\s*$").ok()?,
        mode: Regex::new(r"^\s*mode:'(\w+)'").ok()?,
        section: Regex::new(r"^\s*(ui|terminal):\{([^}]*)\}").ok()?,
        pair: Regex::new(r"(\w+):'([^']*)'").ok()?,
    })
}

impl Catalog {
    /// `THEMES` 정의 원문을 읽는다. 테마 하나는 이름 줄과 `mode`·`ui`·`terminal` 줄이다.
    pub fn parse(src: &str) -> Catalog {
        let Some(p) = patterns() else {
            return Catalog::default();
        };
        let mut entries: Vec<(String, Theme)> = Vec::new();
        for line in src.lines() {
            if let Some(c) = p.name.captures(line) {
                entries.push((unescape_js(&c[1]), Theme::empty()));
                continue;
            }
            let Some((_, theme)) = entries.last_mut() else {
                continue;
            };
            if let Some(c) = p.mode.captures(line) {
                theme.mode = if &c[1] == "light" {
                    Mode::Light
                } else {
                    Mode::Dark
                };
            } else if let Some(c) = p.section.captures(line) {
                let map = if &c[1] == "ui" {
                    &mut theme.ui
                } else {
                    &mut theme.terminal
                };
                for kv in p.pair.captures_iter(&c[2]) {
                    map.insert(kv[1].to_owned(), kv[2].to_owned());
                }
            }
        }
        Catalog { entries }
    }

    /// 바이너리에 임베드된 내장 테마 표다.
    pub fn embedded() -> Catalog {
        let src: String = CATALOG_FILES
            .iter()
            .filter_map(|f| otter_web_assets::get(f))
            .map(|b| String::from_utf8_lossy(&b).into_owned())
            .collect::<Vec<_>>()
            .join("\n");
        Catalog::parse(&src)
    }

    pub fn get(&self, name: &str) -> Option<&Theme> {
        self.entries.iter().find(|(n, _)| n == name).map(|(_, t)| t)
    }

    pub fn names(&self) -> Vec<&str> {
        self.entries.iter().map(|(n, _)| n.as_str()).collect()
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

/// JS 작은따옴표 문자열의 이스케이프(`\\uXXXX`·`\\'`·`\\\\`)를 푼다. 테마 이름에 쓰인다.
fn unescape_js(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c != '\\' {
            out.push(c);
            continue;
        }
        match it.next() {
            Some('u') => {
                let hex: String = it.by_ref().take(4).collect();
                if let Some(ch) = u32::from_str_radix(&hex, 16).ok().and_then(char::from_u32) {
                    out.push(ch);
                }
            }
            Some(other) => out.push(other),
            None => {}
        }
    }
    out
}

/// 웹의 `sanitizeCustomTheme` 이다. 색이 아닌 값은 버리고, 빠진 칸은 기본 테마 값이다.
fn sanitize_custom(v: &Value, base: &Theme) -> Theme {
    let pick = |src: Option<&Value>, def: &BTreeMap<String, String>| {
        let mut out = def.clone();
        if let Some(Value::Object(m)) = src {
            for (k, val) in m {
                if let Some(s) = val.as_str().filter(|s| parse_color(s).is_some()) {
                    out.insert(k.clone(), s.to_owned());
                }
            }
        }
        out
    };
    Theme {
        mode: if v.get("mode").and_then(Value::as_str) == Some("light") {
            Mode::Light
        } else {
            Mode::Dark
        },
        ui: pick(v.get("ui"), &base.ui),
        terminal: pick(v.get("terminal"), &base.terminal),
    }
}

/// 적용 테마다 (FR-GUI-71·72). 시스템 추종 → 사용자 정의 → 이름 순서이고, 끝에 테마색 변환을 한다.
pub fn resolve(cat: &Catalog, s: &UiSettings, system_dark: bool) -> Theme {
    let base = cat.get(BASE_THEME).cloned().unwrap_or_else(Theme::empty);
    let named = |name: &str, fallback: &str| {
        cat.get(name)
            .or_else(|| cat.get(fallback))
            .cloned()
            .unwrap_or_else(|| base.clone())
    };
    let picked = if s.follow_system {
        if system_dark {
            named(&s.name_dark, BASE_THEME)
        } else {
            named(&s.name_light, LIGHT_SLOT_DEFAULT)
        }
    } else if let Some(c) = &s.custom {
        sanitize_custom(c, &base)
    } else {
        named(&s.theme_name, BASE_THEME)
    };
    theme_color_theme(cat, &picked, &s.theme_color)
}

#[cfg(test)]
#[path = "tests/theme.rs"]
mod tests;
