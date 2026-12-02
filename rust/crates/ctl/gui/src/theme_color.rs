//! 테마색 변환 (FR-GUI-72). 웹 `theme-vars.js` 의 `themeColorTheme` 과 `contrast.js` 의 OKLCH 를 옮겼다.

use std::f64::consts::PI;

use crate::theme::{Catalog, Theme, parse_color};

const TC_MIN_CHROMA: f64 = 0.005;
const TC_HARMONY_MAX: f64 = 15.0;
const OKLCH_GAMUT_STEPS: usize = 16;
const ACHROMATIC_CHROMA: f64 = 1e-6;
const GAMUT_SLACK: f64 = 0.5;
const HALF_TURN: f64 = 180.0;
const TC_THEME_UI_KEYS: [&str; 9] = [
    "bg",
    "sidebarBg",
    "border",
    "accent",
    "text",
    "textMuted",
    "textBright",
    "textDim",
    "accentBorder",
];
const TC_THEME_TERM_KEYS: [&str; 6] = [
    "background",
    "foreground",
    "cursor",
    "cursorAccent",
    "selectionBackground",
    "selectionForeground",
];
const TC_MEANING_TERM_KEYS: [&str; 16] = [
    "black",
    "red",
    "green",
    "yellow",
    "blue",
    "magenta",
    "cyan",
    "white",
    "brightBlack",
    "brightRed",
    "brightGreen",
    "brightYellow",
    "brightBlue",
    "brightMagenta",
    "brightCyan",
    "brightWhite",
];
/// 웹의 `THEME_BG_HUE` 다. 배경이 무채색인 내장 테마의 배경 색상이다 (THEME_COLOR_HSV_SRS §3.3).
pub const THEME_BG_HUE: [(&str, f64); 16] = [
    ("GitHub Light", 250.0),
    ("Ayu Light", 250.0),
    ("One Light", 277.0),
    ("Tomorrow Night", 258.0),
    ("Gruvbox Dark", 70.0),
    ("Gruvbox Material", 67.0),
    ("Vitesse Light", 115.0),
    ("Vitesse Dark", 93.0),
    ("Zenburn", 107.0),
    ("Panda Syntax", 273.0),
    ("VSCode Dark+", 66.0),
    ("VSCode Dark Modern", 71.0),
    ("Vesper", 241.0),
    ("Apprentice", 16.0),
    ("Tomorrow Night Eighties", 69.0),
    ("Quiet Light", 88.0),
];

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Oklch {
    pub l: f64,
    pub c: f64,
    pub h: f64,
}

fn srgb_to_lin(v: f64) -> f64 {
    let v = v / 255.0;
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn lin_to_srgb(v: f64) -> f64 {
    255.0
        * if v <= 0.003_130_8 {
            12.92 * v
        } else {
            1.055 * v.powf(1.0 / 2.4) - 0.055
        }
}

fn rgb_of(hex: &str) -> Option<[f64; 3]> {
    let digits = hex.strip_prefix('#')?.get(..6)?;
    let ch = |i: usize| {
        u8::from_str_radix(&digits[i..i + 2], 16)
            .ok()
            .map(f64::from)
    };
    Some([ch(0)?, ch(2)?, ch(4)?])
}

/// `#rrggbb` → OKLCH. 무채색의 색상은 0 이다.
pub fn oklch_of(hex: &str) -> Option<Oklch> {
    let [r, g, b] = rgb_of(hex)?.map(srgb_to_lin);
    let l = (0.412_221_470_8 * r + 0.536_332_536_3 * g + 0.051_445_992_9 * b).cbrt();
    let m = (0.211_903_498_2 * r + 0.680_699_545_1 * g + 0.107_396_956_6 * b).cbrt();
    let s = (0.088_302_461_9 * r + 0.281_718_837_6 * g + 0.629_978_700_5 * b).cbrt();
    let ll = 0.210_454_255_3 * l + 0.793_617_785 * m - 0.004_072_046_8 * s;
    let a = 1.977_998_495_1 * l - 2.428_592_205 * m + 0.450_593_709_9 * s;
    let bb = 0.025_904_037_1 * l + 0.782_771_766_2 * m - 0.808_675_766 * s;
    let c = a.hypot(bb);
    let h = if c < ACHROMATIC_CHROMA {
        0.0
    } else {
        (bb.atan2(a) * 180.0 / PI + 360.0) % 360.0
    };
    Some(Oklch { l: ll, c, h })
}

fn oklch_rgb(l: f64, c: f64, h: f64) -> [f64; 3] {
    let hr = h * PI / 180.0;
    let (a, b) = (c * hr.cos(), c * hr.sin());
    let l3 = (l + 0.396_337_777_4 * a + 0.215_803_757_3 * b).powf(3.0);
    let m3 = (l - 0.105_561_345_8 * a - 0.063_854_172_8 * b).powf(3.0);
    let s3 = (l - 0.089_484_177_5 * a - 1.291_485_548 * b).powf(3.0);
    [
        4.076_741_662_1 * l3 - 3.307_711_591_3 * m3 + 0.230_969_929_2 * s3,
        -1.268_438_004_6 * l3 + 2.609_757_401_1 * m3 - 0.341_319_396_5 * s3,
        -0.004_196_086_3 * l3 - 0.703_418_614_7 * m3 + 1.707_614_701 * s3,
    ]
    .map(lin_to_srgb)
}

fn in_gamut(rgb: &[f64; 3]) -> bool {
    rgb.iter()
        .all(|x| *x >= -GAMUT_SLACK && *x <= 255.0 + GAMUT_SLACK)
}

/// OKLCH → `#rrggbb`. sRGB 밖이면 밝기·색상을 두고 채도를 줄인다.
pub fn hex_of_oklch(l: f64, c: f64, h: f64) -> String {
    let mut rgb = oklch_rgb(l, c, h);
    if !in_gamut(&rgb) {
        let (mut lo, mut hi) = (0.0, c);
        for _ in 0..OKLCH_GAMUT_STEPS {
            let mid = (lo + hi) / 2.0;
            if in_gamut(&oklch_rgb(l, mid, h)) {
                lo = mid;
            } else {
                hi = mid;
            }
        }
        rgb = oklch_rgb(l, lo, h);
    }
    let byte = |x: f64| x.round().clamp(0.0, 255.0) as u8;
    format!(
        "#{:02x}{:02x}{:02x}",
        byte(rgb[0]),
        byte(rgb[1]),
        byte(rgb[2])
    )
}

fn hue_delta(a: f64, b: f64) -> f64 {
    ((b - a + 540.0) % 360.0) - 180.0
}

fn is_tc_hex(s: &str) -> bool {
    s.len() == 7 && parse_color(s).is_some()
}

fn color_oklch(val: &str) -> Option<Oklch> {
    parse_color(val).and_then(|_| oklch_of(&val[..7]))
}

/// 웹의 `themeBgHue` 다. 무채색이면 표에서, 표에 없으면 강조색의 반대 색상이다.
pub fn theme_bg_hue(cat: &Catalog, theme: &Theme) -> f64 {
    let bg = theme.ui.get("bg").map(String::as_str).unwrap_or_default();
    let accent = theme
        .ui
        .get("accent")
        .map(String::as_str)
        .unwrap_or_default();
    if let Some(b) = color_oklch(bg).filter(|b| b.c >= TC_MIN_CHROMA) {
        return b.h;
    }
    for (name, hue) in THEME_BG_HUE {
        let Some(c) = cat.get(name) else {
            continue;
        };
        if c.ui.get("bg").map(String::as_str) == Some(bg)
            && c.ui.get("accent").map(String::as_str) == Some(accent)
        {
            return hue;
        }
    }
    let ah = color_oklch(accent).map_or(0.0, |a| a.h);
    (ah + HALF_TURN) % 360.0
}

fn tc_flip_l(base: f64, d: f64) -> f64 {
    let up = base + d;
    if (0.0..=1.0).contains(&up) {
        return up;
    }
    let dn = base - d;
    if (0.0..=1.0).contains(&dn) {
        return dn;
    }
    if base < 0.5 { 1.0 } else { 0.0 }
}

struct Shift {
    ref0: f64,
    ref1: f64,
    dc: f64,
    hb: f64,
}

fn tc_move(val: &str, s: &Shift, hue: &dyn Fn(f64) -> f64) -> String {
    let Some(o) = color_oklch(val) else {
        return val.to_owned();
    };
    let h = hue(if o.c < TC_MIN_CHROMA { s.hb } else { o.h });
    format!(
        "{}{}",
        hex_of_oklch(
            tc_flip_l(s.ref1, o.l - s.ref0),
            0.0_f64.max(o.c + s.dc),
            ((h % 360.0) + 360.0) % 360.0
        ),
        &val[7..]
    )
}

/// 웹의 `themeColorTheme` 이다. 끔·형식 밖·기본 배경과 같으면 같은 값의 사본이다.
pub fn theme_color_theme(cat: &Catalog, theme: &Theme, color: &str) -> Theme {
    let mut out = theme.clone();
    if !is_tc_hex(color) {
        return out;
    }
    let t_hex = color.to_ascii_lowercase();
    let bg0 = theme.ui.get("bg").cloned().unwrap_or_default();
    if bg0.get(..7).map(str::to_ascii_lowercase).as_deref() == Some(t_hex.as_str()) {
        return out;
    }
    let (Some(b), Some(t)) = (color_oklch(&bg0), oklch_of(&t_hex)) else {
        return out;
    };
    let hb = theme_bg_hue(cat, theme);
    let d = if t.c < TC_MIN_CHROMA {
        0.0
    } else {
        hue_delta(hb, t.h)
    };
    let dc = t.c - b.c;
    let rot = move |h: f64| h + d;
    let ui_shift = Shift {
        ref0: b.l,
        ref1: t.l,
        dc,
        hb,
    };
    for k in TC_THEME_UI_KEYS {
        if let Some(v) = out.ui.get_mut(k) {
            *v = tc_move(v, &ui_shift, &rot);
        }
    }
    out.ui
        .insert("bg".to_owned(), format!("{t_hex}{}", &bg0[7..]));
    out.ui.remove("accent2");
    let ah = out
        .ui
        .get("accent")
        .and_then(|a| color_oklch(a))
        .map_or(0.0, |a| a.h);
    let harm = move |h: f64| {
        let dd = hue_delta(h, ah);
        h + dd.signum() * (dd.abs() / 2.0).min(TC_HARMONY_MAX)
    };
    if let Some(v) = out.ui.get_mut("danger") {
        *v = tc_move(v, &ui_shift, &harm);
    }
    let term_bg0 = theme
        .terminal
        .get("background")
        .and_then(|v| color_oklch(v));
    if let Some(v) = out.terminal.get_mut("background") {
        *v = tc_move(v, &ui_shift, &rot);
    }
    let term_bg1 = out.terminal.get("background").and_then(|v| color_oklch(v));
    let term_shift = match (term_bg0, term_bg1) {
        (Some(r0), Some(r1)) => Shift {
            ref0: r0.l,
            ref1: r1.l,
            dc,
            hb,
        },
        _ => Shift {
            ref0: b.l,
            ref1: t.l,
            dc,
            hb,
        },
    };
    for k in TC_THEME_TERM_KEYS
        .into_iter()
        .filter(|k| *k != "background")
    {
        if let Some(v) = out.terminal.get_mut(k) {
            *v = tc_move(v, &term_shift, &rot);
        }
    }
    for k in TC_MEANING_TERM_KEYS {
        if let Some(v) = out.terminal.get_mut(k) {
            *v = tc_move(v, &term_shift, &harm);
        }
    }
    out
}

#[cfg(test)]
#[path = "tests/theme_color.rs"]
mod tests;
