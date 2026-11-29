use super::*;
use crate::ansi::{Span, Style};

fn line(t: &str) -> Line {
    Line {
        stream: Stream::Out,
        spans: vec![Span {
            text: t.into(),
            style: Style::default(),
        }],
    }
}

#[test]
fn keeps_at_most_cap_dropping_oldest() {
    let mut b = LineBuffer::new(3);
    for i in 0..5 {
        b.push(line(&i.to_string()));
    }
    assert_eq!(b.len(), 3);
    assert_eq!(b.dropped(), 2);
    assert_eq!(b.text(), "2\n3\n4\n");
}

#[test]
fn clear_resets() {
    let mut b = LineBuffer::new(2);
    b.push(line("a"));
    b.clear();
    assert_eq!(b.len(), 0);
    assert_eq!(b.dropped(), 0);
    assert_eq!(b.text(), "");
}

#[test]
fn zero_cap_is_raised_to_one() {
    let mut b = LineBuffer::new(0);
    b.push(line("a"));
    b.push(line("b"));
    assert_eq!(b.text(), "b\n");
}
