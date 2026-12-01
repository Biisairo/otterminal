use super::*;
use crate::theme::{Catalog, Mode};

fn rgb(r: u8, g: u8, b: u8) -> Color32 {
    Color32::from_rgb(r, g, b)
}

#[test]
fn palette_follows_theme_and_contrast_tokens() {
    let cat = Catalog::embedded();
    let p = palette(cat.get("Tokyo Night").unwrap());
    assert!(p.dark);
    assert_eq!(p.bg, rgb(0x1a, 0x1b, 0x26));
    assert_eq!(p.accent, rgb(0x7a, 0xa2, 0xf7));
    assert_eq!(p.text, rgb(0xa9, 0xb1, 0xd6));
    assert_eq!(p.muted, rgb(0x90, 0x9a, 0xc4), "웹 --text-muted 파생값");
    assert_eq!(p.border_strong, rgb(0x56, 0x5c, 0x76));
    assert_eq!(p.term_bg, rgb(0x1a, 0x1b, 0x26));
    assert_eq!(
        p.accent_active,
        Color32::from_rgba_unmultiplied(0x7a, 0xa2, 0xf7, 31)
    );
    let light = palette(cat.get("GitHub Light").unwrap());
    assert!(!light.dark);
    assert_eq!(light.muted, rgb(0x5b, 0x62, 0x6a));
}

#[test]
fn visuals_map_roles() {
    let cat = Catalog::embedded();
    let t = cat.get("Tokyo Night").unwrap();
    let v = visuals(t);
    assert!(v.dark_mode);
    assert_eq!(v.panel_fill, rgb(0x1a, 0x1b, 0x26));
    assert_eq!(v.hyperlink_color, rgb(0x7a, 0xa2, 0xf7));
    assert_eq!(v.error_fg_color, rgb(0xf7, 0x76, 0x8e));
    assert_eq!(
        v.widgets.noninteractive.fg_stroke.color,
        rgb(0xa9, 0xb1, 0xd6)
    );
    assert_eq!(v.weak_text_color, Some(rgb(0x90, 0x9a, 0xc4)));
    assert_eq!(
        v.widgets.inactive.weak_bg_fill,
        Color32::TRANSPARENT,
        "웹 .ui-btn 바탕은 투명"
    );
    assert!(!visuals(cat.get("GitHub Light").unwrap()).dark_mode);
}

#[test]
fn ansi_palette_comes_from_terminal_colors() {
    let cat = Catalog::embedded();
    let t = cat.get("Tokyo Night").unwrap();
    assert_eq!(ansi(t, 1), Some(rgb(0xf7, 0x76, 0x8e)));
    assert_eq!(ansi(t, 12), Some(rgb(0x7a, 0xa2, 0xf7)));
    assert_eq!(ansi(t, 16), None);
}

#[test]
fn missing_colors_fall_back_to_egui_defaults() {
    let t = crate::theme::Theme {
        mode: Mode::Dark,
        ui: Default::default(),
        terminal: Default::default(),
    };
    let v = visuals(&t);
    assert_eq!(v.panel_fill, egui::Visuals::dark().panel_fill);
    assert_eq!(ansi(&t, 1), None);
    assert_eq!(palette(&t), Palette::fallback(true));
}

/// WEB_GUI_UNSLOP_SRS TC-WGU-10: 모서리는 웹 `--radius-sm/md/lg` 셋이고, 스킨 장식이 없다.
#[test]
fn shapes_follow_web_tokens() {
    assert_eq!([RADIUS_SM, RADIUS_MD, RADIUS_LG], [4, 6, 8]);
    let src = include_str!("../style.rs");
    for gone in [
        "RADIUS_SKIN",
        "RADIUS_TILE",
        "press_shade",
        "PRESS_SHADE",
        "DOT_STEP",
        "WATER_",
        "fn pill",
    ] {
        assert!(!src.contains(gone), "style.rs 에 {gone} 가 남았다");
    }
}

fn shown_texts(hint: &str) -> Vec<(String, bool)> {
    let ctx = egui::Context::default();
    apply(
        &ctx,
        &palette(Catalog::embedded().get("Tokyo Night").unwrap()),
    );
    let mut value = String::new();
    let mut out = ctx.run_ui(egui::RawInput::default(), |ui| {
        let w = hint_field_width(ui, hint, 120.0);
        ui.add(
            egui::TextEdit::singleline(&mut value)
                .hint_text(hint)
                .desired_width(w),
        );
    });
    out.textures_delta.clear();
    out.shapes
        .iter()
        .filter_map(|c| match &c.shape {
            egui::Shape::Text(t) => Some((t.galley.text().to_owned(), t.galley.elided)),
            _ => None,
        })
        .collect()
}

#[test]
fn hint_field_shows_the_whole_hint() {
    for hint in [
        "Empty means default",
        "Empty shows the available generations",
        "x",
    ] {
        let texts = shown_texts(hint);
        assert!(
            texts.iter().any(|(t, elided)| t == hint && !elided),
            "{hint}: {texts:?}"
        );
    }
}
