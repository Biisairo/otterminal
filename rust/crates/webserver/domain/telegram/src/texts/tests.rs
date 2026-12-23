use super::*;

fn hangul(c: char) -> bool {
    ('가'..='힣').contains(&c)
}

#[test]
fn locale_picks_language() {
    assert_eq!(Lang::from_locale("en"), Lang::En);
    for other in ["ko", "", "fr"] {
        assert_eq!(Lang::from_locale(other), Lang::Ko, "{other}");
    }
}

#[test]
fn english_table_has_no_korean() {
    let src = include_str!("../texts.rs");
    let en = src.split("static EN: Texts").nth(1).unwrap();
    assert!(!en.chars().any(hangul), "영어 표에 한국어가 있다");
}

#[test]
fn english_counts_are_plural() {
    assert_eq!((EN.people_count)(1), "1 participant");
    assert_eq!((EN.people_count)(3), "3 participants");
}
