use super::*;
use crate::theme::{Catalog, Mode, Theme};
use std::collections::BTreeMap;

fn map(v: &serde_json::Value) -> BTreeMap<String, String> {
    v.as_object()
        .unwrap()
        .iter()
        .map(|(k, v)| (k.clone(), v.as_str().unwrap().to_owned()))
        .collect()
}

fn theme_of(v: &serde_json::Value) -> Theme {
    Theme {
        mode: if v["mode"] == "light" {
            Mode::Light
        } else {
            Mode::Dark
        },
        ui: map(&v["ui"]),
        terminal: map(&v["terminal"]),
    }
}

#[test]
fn matches_web_vectors() {
    let raw = include_str!("../../testdata/theme_color_vectors.json");
    let doc: serde_json::Value = serde_json::from_str(raw).unwrap();
    let cat = Catalog::embedded();
    assert_eq!(doc["count"], 54);
    let cases = doc["cases"].as_array().unwrap();
    assert!(cases.len() > 300);
    for c in cases {
        let input = match c.get("custom") {
            Some(t) => theme_of(t),
            None => cat.get(c["theme"].as_str().unwrap()).unwrap().clone(),
        };
        let color = c["color"].as_str().unwrap();
        let got = theme_color_theme(&cat, &input, color);
        let want = theme_of(&c["out"]);
        assert_eq!(got, want, "theme {} color {color:?}", c["theme"]);
    }
}

#[test]
fn oklch_of_known_colors() {
    let w = oklch_of("#ffffff").unwrap();
    assert!((w.l - 1.0).abs() < 1e-6 && w.c < 1e-6 && w.h == 0.0);
    let k = oklch_of("#000000").unwrap();
    assert!(k.l.abs() < 1e-9);
    let r = oklch_of("#ff0000").unwrap();
    assert!((r.l - 0.627955).abs() < 1e-5);
    assert!((r.h - 29.2339).abs() < 1e-3);
    assert!(oklch_of("red").is_none());
    assert!(oklch_of("#12").is_none());
}

#[test]
fn hex_round_trip_and_gamut() {
    for hex in ["#1a1b26", "#7aa2f7", "#ffffff", "#000000", "#f7768e"] {
        let o = oklch_of(hex).unwrap();
        assert_eq!(hex_of_oklch(o.l, o.c, o.h), hex);
    }
    let out = hex_of_oklch(0.7, 0.5, 140.0);
    assert_eq!(out.len(), 7);
}

#[test]
fn off_or_malformed_or_default_bg_returns_copy() {
    let cat = Catalog::embedded();
    let t = cat.get("Nord").unwrap();
    let bg = t.ui["bg"].clone();
    for c in ["", "#zzzzzz", "#123", "#2e344080", bg.as_str()] {
        assert_eq!(&theme_color_theme(&cat, t, c), t, "{c}");
    }
}

#[test]
fn theme_color_drops_accent2_and_sets_bg() {
    let cat = Catalog::embedded();
    let t = cat.get("Tokyo Night").unwrap();
    assert!(t.ui.contains_key("accent2"));
    let out = theme_color_theme(&cat, t, "#3366FF");
    assert!(!out.ui.contains_key("accent2"));
    assert_eq!(out.ui["bg"], "#3366ff");
}

#[test]
fn bg_hue_table_covers_achromatic_catalog() {
    let cat = Catalog::embedded();
    for name in cat.names() {
        let t = cat.get(name).unwrap();
        let c = oklch_of(&t.ui["bg"]).unwrap().c;
        let listed = THEME_BG_HUE.iter().any(|(n, _)| *n == name);
        assert_eq!(listed, c < TC_MIN_CHROMA, "{name}");
    }
    let gh = cat.get("GitHub Light").unwrap();
    assert_eq!(theme_bg_hue(&cat, gh), 250.0);
}

#[test]
fn map_l_keeps_ratio_and_side() {
    assert!((tc_map_l(0.8, 0.2, 0.2, None) - 0.8).abs() < 1e-12);
    assert!((tc_map_l(0.8, 0.2, 0.4, None) - (0.4 + 0.6 * 0.6 / 0.8)).abs() < 1e-12);
    assert!((tc_map_l(0.8, 0.4, 0.2, None) - 0.6).abs() < 1e-12);
    let flip = tc_map_l(0.8, 0.2, 0.9, Some(TC_FLIP_MEANING));
    assert!((flip - (0.9 - 0.9 * (0.6 / 0.8) * TC_FLIP_MEANING)).abs() < 1e-12);
    for r0 in [0.05, 0.3, 0.7, 0.95] {
        for r1 in [0.05, 0.3, 0.7, 0.95] {
            for l in [0.0, 0.25, 0.5, 0.75, 1.0] {
                let v = tc_map_l(l, r0, r1, Some(TC_FLIP_MEANING));
                assert!((-1e-12..=1.0 + 1e-12).contains(&v), "{l} {r0} {r1} {v}");
            }
        }
    }
}

#[test]
fn keep_returns_original_when_contrast_holds() {
    assert_eq!(
        tc_keep("#a9b1d6", "#1a1b26", "#202230", TC_KEEP_CAP),
        "#a9b1d6"
    );
    let out = tc_keep("#a9b1d6", "#1a1b26", "#7a7fa0", TC_KEEP_CAP);
    assert_ne!(out, "#a9b1d6");
    assert!(
        contrast_ratio(&out, "#7a7fa0")
            >= contrast_ratio("#a9b1d6", "#1a1b26").min(TC_KEEP_CAP) - 0.05
    );
}
