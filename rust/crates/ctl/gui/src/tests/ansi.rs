use super::*;

fn plain(spans: &[Span]) -> String {
    spans.iter().map(|s| s.text.as_str()).collect()
}

#[test]
fn plain_text_is_one_default_span() {
    let mut p = AnsiParser::default();
    let s = p.line("hello 세계");
    assert_eq!(
        s,
        vec![Span {
            text: "hello 세계".into(),
            style: Style::default()
        }]
    );
}

#[test]
fn colors_bold_reset() {
    let mut p = AnsiParser::default();
    let s = p.line("a\x1b[31mred\x1b[1;92mB\x1b[0mz");
    assert_eq!(s.len(), 4);
    assert_eq!(
        s[1],
        Span {
            text: "red".into(),
            style: Style {
                fg: Some(1),
                bold: false
            }
        }
    );
    assert_eq!(
        s[2],
        Span {
            text: "B".into(),
            style: Style {
                fg: Some(10),
                bold: true
            }
        }
    );
    assert_eq!(s[3].style, Style::default());
}

#[test]
fn style_carries_across_lines() {
    let mut p = AnsiParser::default();
    p.line("\x1b[33mstart");
    assert_eq!(p.line("next")[0].style.fg, Some(3));
    assert_eq!(p.line("\x1b[39mx")[0].style.fg, None);
}

#[test]
fn bare_esc_m_resets_and_22_unbolds() {
    let mut p = AnsiParser::default();
    p.line("\x1b[1;34m");
    assert_eq!(
        p.line("\x1b[22mx")[0].style,
        Style {
            fg: Some(4),
            bold: false
        }
    );
    assert_eq!(p.line("\x1b[mx")[0].style, Style::default());
}

#[test]
fn extended_256_color_low_range_only() {
    let mut p = AnsiParser::default();
    assert_eq!(p.line("\x1b[38;5;9mx")[0].style.fg, Some(9));
    assert_eq!(p.line("\x1b[38;5;200mx")[0].style.fg, Some(9));
    assert_eq!(p.line("\x1b[38;2;1;2;3mx")[0].style.fg, Some(9));
    assert_eq!(p.line("\x1b[0;38;2;1;2;3;31mx")[0].style.fg, Some(1));
}

#[test]
fn non_sgr_sequences_and_controls_are_removed() {
    let mut p = AnsiParser::default();
    assert_eq!(
        plain(&p.line("\x1b[2K\x1b[1Gab\x07c\x1b]0;title\x07d\x1b]8;;u\x1b\\e\tf")),
        "abcde\tf"
    );
    assert_eq!(plain(&p.line("cut\x1b[3")), "cut");
    assert_eq!(plain(&p.line("x\x1b")), "x");
}

#[test]
fn carriage_return_keeps_last_segment() {
    let mut p = AnsiParser::default();
    assert_eq!(plain(&p.line("10%\r50%\rdone")), "done");
    assert_eq!(plain(&p.line("line\r")), "line");
}
