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
    let raw = include_str!("../../testdata/seed_vectors.json");
    let doc: serde_json::Value = serde_json::from_str(raw).unwrap();
    let cat = Catalog::embedded();
    assert_eq!(doc["count"], 54);
    let cases = doc["cases"].as_array().unwrap();
    assert!(cases.len() > 200);
    for c in cases {
        let input = match c.get("custom") {
            Some(t) => theme_of(t),
            None => cat.get(c["theme"].as_str().unwrap()).unwrap().clone(),
        };
        let seed = c["seed"].as_str().unwrap();
        let got = seed_theme(&input, seed);
        let want = theme_of(&c["out"]);
        assert_eq!(got, want, "theme {} seed {seed:?}", c["theme"]);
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
fn seed_off_or_gray_returns_copy() {
    let cat = Catalog::embedded();
    let t = cat.get("Nord").unwrap();
    for s in ["", "#808080", "#zzzzzz", "#123"] {
        assert_eq!(&seed_theme(t, s), t, "{s}");
    }
}

#[test]
fn seed_drops_accent2() {
    let cat = Catalog::embedded();
    let t = cat.get("Tokyo Night").unwrap();
    assert!(t.ui.contains_key("accent2"));
    assert!(!seed_theme(t, "#3366ff").ui.contains_key("accent2"));
}
