use super::*;
use crate::theme::{Catalog, Mode, Theme};
use std::collections::BTreeMap;

fn map(v: &serde_json::Value) -> BTreeMap<String, String> {
    v.as_object()
        .unwrap()
        .iter()
        .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_owned())))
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
    let raw = include_str!("../../testdata/contrast_vectors.json");
    let doc: serde_json::Value = serde_json::from_str(raw).unwrap();
    assert_eq!(doc["count"], 54);
    assert_eq!(doc["borderStrongMix"].as_f64(), Some(BORDER_STRONG_MIX));
    assert_eq!(doc["textDimLift"].as_f64(), Some(TEXT_DIM_LIFT));
    let cat = Catalog::embedded();
    let cases = doc["cases"].as_array().unwrap();
    assert_eq!(cases.len(), 55);
    for c in cases {
        let input = match c.get("custom") {
            Some(t) => theme_of(t),
            None => cat.get(c["theme"].as_str().unwrap()).unwrap().clone(),
        };
        let got = derive(&input).unwrap();
        let w = &c["out"];
        let want = Tokens {
            text: w["text"].as_str().unwrap().to_owned(),
            text_bright: w["textBright"].as_str().unwrap().to_owned(),
            text_muted: w["textMuted"].as_str().unwrap().to_owned(),
            text_hint: w["textHint"].as_str().unwrap().to_owned(),
            accent_text: w["accentText"].as_str().unwrap().to_owned(),
            danger_text: w["dangerText"].as_str().unwrap().to_owned(),
            focus_ring: w["focusRing"].as_str().unwrap().to_owned(),
            bg_alt: w["bgAlt"].as_str().unwrap().to_owned(),
            border_strong: w["borderStrong"].as_str().unwrap().to_owned(),
            text_dim: w["textDim"].as_str().unwrap().to_owned(),
        };
        assert_eq!(got, want, "theme {}", c["theme"]);
    }
}

#[test]
fn ratio_bounds() {
    assert!((contrast_ratio("#000000", "#ffffff") - 21.0).abs() < 1e-9);
    assert!((contrast_ratio("#ffffff", "#000000") - 21.0).abs() < 1e-9);
    assert!((contrast_ratio("#7aa2f7", "#7aa2f7") - 1.0).abs() < 1e-9);
}

#[test]
fn mix_ends_and_bad_input() {
    assert_eq!(mix_hex("#000000", "#ffffff", 0.0), "#000000");
    assert_eq!(mix_hex("#000000", "#ffffff", 1.0), "#ffffff");
    assert_eq!(mix_hex("#000000", "#ffffff", 0.5), "#808080");
    assert_eq!(mix_hex("nope", "#ffffff", 0.5), "nope");
    assert_eq!(mix_hex("#10203080", "#10203080", 0.5), "#102030");
}

#[test]
fn missing_keys_give_none() {
    let t = Theme {
        mode: Mode::Dark,
        ui: BTreeMap::new(),
        terminal: BTreeMap::new(),
    };
    assert!(derive(&t).is_none());
}
