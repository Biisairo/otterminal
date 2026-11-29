//! 메인색 변환 (FR-GUI-72). 웹 `theme-vars.js` 의 `seedTheme` 과 `contrast.js` 의 OKLCH 를 옮겼다.

use std::f64::consts::PI;

use crate::theme::{Theme, parse_color};

const SEED_MIN_CHROMA: f64 = 0.02;
const SEED_HARMONY_MAX: f64 = 15.0;
const OKLCH_GAMUT_STEPS: usize = 16;
const ACHROMATIC_CHROMA: f64 = 1e-6;
const GAMUT_SLACK: f64 = 0.5;
const SEED_THEME_UI_KEYS: [&str; 9] = [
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
const SEED_THEME_TERM_KEYS: [&str; 6] = [
    "background",
    "foreground",
    "cursor",
    "cursorAccent",
    "selectionBackground",
    "selectionForeground",
];
const SEED_MEANING_TERM_KEYS: [&str; 16] = [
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

fn seed_shift(val: &str, mv: &dyn Fn(f64) -> f64) -> String {
    let Some(o) = parse_color(val).and_then(|_| oklch_of(&val[..7])) else {
        return val.to_owned();
    };
    if o.c < SEED_MIN_CHROMA {
        return val.to_owned();
    }
    format!(
        "{}{}",
        hex_of_oklch(o.l, o.c, (mv(o.h) + 360.0) % 360.0),
        &val[7..]
    )
}

fn is_seed_hex(s: &str) -> bool {
    s.len() == 7 && parse_color(s).is_some()
}

/// 웹의 `seedTheme` 이다. 끔·형식 밖·회색이면 같은 값의 사본이다.
pub fn seed_theme(theme: &Theme, seed: &str) -> Theme {
    let mut out = theme.clone();
    let Some(s) = Some(seed).filter(|s| is_seed_hex(s)).and_then(oklch_of) else {
        return out;
    };
    if s.c < SEED_MIN_CHROMA {
        return out;
    }
    let Some(a0) = theme.ui.get("accent").and_then(|a| oklch_of(a)) else {
        return out;
    };
    let d = hue_delta(a0.h, s.h);
    let rotate = move |h: f64| h + d;
    let harmonize = move |h: f64| {
        let dd = hue_delta(h, s.h);
        h + dd.signum() * (dd.abs() / 2.0).min(SEED_HARMONY_MAX)
    };
    for k in SEED_THEME_UI_KEYS {
        if let Some(v) = out.ui.get_mut(k) {
            *v = seed_shift(v, &rotate);
        }
    }
    out.ui
        .insert("accent".to_owned(), hex_of_oklch(a0.l, a0.c, s.h));
    out.ui.remove("accent2");
    if let Some(v) = out.ui.get_mut("danger") {
        *v = seed_shift(v, &harmonize);
    }
    for k in SEED_THEME_TERM_KEYS {
        if let Some(v) = out.terminal.get_mut(k) {
            *v = seed_shift(v, &rotate);
        }
    }
    for k in SEED_MEANING_TERM_KEYS {
        if let Some(v) = out.terminal.get_mut(k) {
            *v = seed_shift(v, &harmonize);
        }
    }
    out
}

#[cfg(test)]
#[path = "tests/seed.rs"]
mod tests;
