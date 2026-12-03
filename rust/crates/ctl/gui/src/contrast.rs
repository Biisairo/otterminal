//! 글자 대비 파생 — 웹 `deriveContrastTokens`(`core/contrast.js`)와 같은 규칙.
//! 팔레트는 읽기만 하고, 글자 토큰만 배경 대비 바닥을 넘도록 `textBright` 쪽으로 섞는다.

use crate::theme::{Mode, Theme};

/// 웹 `theme-vars.js` 의 `BORDER_STRONG_MIX` 다.
pub const BORDER_STRONG_MIX: f64 = 0.35;
/// 웹 `theme-vars.js` 의 `TEXT_DIM_LIFT` 다.
pub const TEXT_DIM_LIFT: f64 = 0.3;
const BG_ALT_MIX: f64 = 0.06;
const CONTRAST_STEP: f64 = 0.05;
const FLOOR_HINT: f64 = 4.5;
const FLOOR_MUTED: f64 = 5.5;
const FLOOR_TEXT: f64 = 7.0;
const FLOOR_BRIGHT: f64 = 7.0;
const FLOOR_STRONG: f64 = 4.5;
const FLOOR_UI: f64 = 3.0;
const WHITE: &str = "#ffffff";
const BLACK: &str = "#000000";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Tokens {
    pub text: String,
    pub text_bright: String,
    pub text_muted: String,
    pub text_hint: String,
    pub accent_text: String,
    pub danger_text: String,
    pub focus_ring: String,
    pub bg_alt: String,
    pub border_strong: String,
    pub text_dim: String,
}

fn rgb(hex: &str) -> Option<[u8; 3]> {
    let digits = hex.strip_prefix('#')?.get(..6)?;
    let ch = |i: usize| u8::from_str_radix(&digits[i..i + 2], 16).ok();
    Some([ch(0)?, ch(2)?, ch(4)?])
}

/// `a` 를 `b` 쪽으로 `ratio` 만큼 섞은 `#rrggbb` 다. 색이 아니면 `a` 그대로다.
pub fn mix_hex(a: &str, b: &str, ratio: f64) -> String {
    let (Some(x), Some(y)) = (rgb(a), rgb(b)) else {
        return a.to_owned();
    };
    let ch = |i: usize| {
        let (p, q) = (f64::from(x[i]), f64::from(y[i]));
        (p + (q - p) * ratio).round().clamp(0.0, 255.0) as u8
    };
    format!("#{:02x}{:02x}{:02x}", ch(0), ch(1), ch(2))
}

pub(crate) fn rel_luminance(hex: &str) -> f64 {
    let Some(c) = rgb(hex) else {
        return 0.0;
    };
    let ch = |v: u8| {
        let v = f64::from(v) / 255.0;
        if v <= 0.039_28 {
            v / 12.92
        } else {
            ((v + 0.055) / 1.055).powf(2.4)
        }
    };
    0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2])
}

/// WCAG 2.1 대비비. 순서와 무관하고 1~21 이다.
pub fn contrast_ratio(a: &str, b: &str) -> f64 {
    let (x, y) = (rel_luminance(a), rel_luminance(b));
    (x.max(y) + 0.05) / (x.min(y) + 0.05)
}

fn worst(c: &str, bgs: &[String]) -> f64 {
    bgs.iter()
        .map(|bg| contrast_ratio(c, bg))
        .fold(f64::INFINITY, f64::min)
}

fn lift(raw: &str, anchor: &str, bgs: &[String], floor: f64) -> String {
    if worst(raw, bgs) >= floor {
        return raw.to_owned();
    }
    let steps = (1.0 / CONTRAST_STEP).round() as u32;
    (1..=steps)
        .map(|i| {
            mix_hex(
                raw,
                anchor,
                (f64::from(i) * CONTRAST_STEP * 100.0).round() / 100.0,
            )
        })
        .find(|c| worst(c, bgs) >= floor)
        .unwrap_or_else(|| anchor.to_owned())
}

fn anchor(bright: &str, bgs: &[String], mode: Mode) -> String {
    if worst(bright, bgs) >= FLOOR_TEXT {
        return bright.to_owned();
    }
    let (w, b) = (worst(WHITE, bgs), worst(BLACK, bgs));
    let pick = if w > b || (w == b && mode == Mode::Dark) {
        WHITE
    } else {
        BLACK
    };
    pick.to_owned()
}

/// 적용 테마의 글자 토큰이다. 필요한 `ui` 키가 하나라도 없으면 `None` 이다.
pub fn derive(t: &Theme) -> Option<Tokens> {
    let key = |k: &str| t.ui.get(k).filter(|v| rgb(v).is_some()).map(String::as_str);
    let (bg, side, text) = (key("bg")?, key("sidebarBg")?, key("text")?);
    let (bright, muted, dim) = (key("textBright")?, key("textMuted")?, key("textDim")?);
    let (accent, danger, border) = (key("accent")?, key("danger")?, key("border")?);
    let bg_alt = mix_hex(bg, text, BG_ALT_MIX);
    let bgs = [bg.to_owned(), side.to_owned(), bg_alt.clone()];
    let anchor = anchor(bright, &bgs, t.mode);
    let at = |raw: &str, floor: f64| lift(raw, &anchor, &bgs, floor);
    let text_l = at(text, FLOOR_TEXT);
    let mut text_bright = at(bright, FLOOR_BRIGHT.max(worst(&text_l, &bgs)));
    if worst(&text_bright, &bgs) < worst(&text_l, &bgs) {
        text_bright = text_l.clone();
    }
    Some(Tokens {
        text_bright,
        text_muted: at(muted, FLOOR_MUTED),
        text_hint: at(dim, FLOOR_HINT),
        accent_text: at(accent, FLOOR_STRONG),
        danger_text: at(danger, FLOOR_STRONG),
        focus_ring: at(accent, FLOOR_UI),
        border_strong: mix_hex(border, text, BORDER_STRONG_MIX),
        text_dim: mix_hex(dim, text, TEXT_DIM_LIFT),
        bg_alt,
        text: text_l,
    })
}

#[cfg(test)]
#[path = "tests/contrast.rs"]
mod tests;
