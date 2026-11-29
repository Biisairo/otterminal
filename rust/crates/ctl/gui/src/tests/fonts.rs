use super::*;
use crate::font::FontPick;

#[test]
fn korean_font_is_fallback_for_both_families() {
    let d = definitions(FontPick::Embedded);
    assert!(d.font_data.contains_key(KOREAN_FONT));
    for fam in [egui::FontFamily::Proportional, egui::FontFamily::Monospace] {
        let list = &d.families[&fam];
        assert_eq!(
            list.last().map(String::as_str),
            Some(KOREAN_FONT),
            "{fam:?}"
        );
        assert!(list.len() > 1, "기본 글꼴 뒤에 붙는다");
    }
}

#[test]
fn embedded_font_is_a_truetype_file() {
    assert!(EMBEDDED_FONT.len() > 100_000);
    assert_eq!(&EMBEDDED_FONT[..4], &[0, 1, 0, 0]);
}

#[test]
fn system_pick_uses_its_bytes() {
    let d = definitions(FontPick::System("/x".into(), vec![1, 2, 3]));
    assert_eq!((*d.font_data[KOREAN_FONT].font).as_ref(), &[1u8, 2, 3][..]);
}
