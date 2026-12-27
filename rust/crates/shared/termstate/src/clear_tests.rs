use super::*;

const CAP: usize = 1_000;

fn cleared(s: &mut Screen) -> Vec<String> {
    let bytes = s.clear_bytes().expect("지울 수 있어야 한다");
    s.feed(&bytes);
    let mut rows: Vec<String> = s.text(0).lines().map(str::to_owned).collect();
    while rows.last().is_some_and(String::is_empty) {
        rows.pop();
    }
    rows
}

#[test]
fn clear_keeps_only_the_cursor_line() {
    let mut s = Screen::new(20, 5, CAP);
    for i in 0..600 {
        s.feed(format!("L{i}\r\n").as_bytes());
    }
    s.feed(b"$ ls");
    assert_eq!(cleared(&mut s), ["$ ls"]);
    assert_eq!((s.cursor().row, s.cursor().col), (0, 4));
    assert!(s.store().is_empty());
    assert_eq!(s.history_len(), 0);
}

#[test]
fn clear_on_the_first_row_drops_history_only() {
    let mut s = Screen::new(20, 3, CAP);
    s.feed(b"a\r\nb\r\nc\r\nd\x1b[H$ ");
    assert_eq!(cleared(&mut s), ["$", "c", "d"]);
    let mut empty = Screen::new(20, 3, CAP);
    assert!(cleared(&mut empty).is_empty());
}

#[test]
fn clear_keeps_a_wrapped_input_line_whole() {
    let mut s = Screen::new(10, 5, CAP);
    s.feed(b"out\r\n$ 0123456789abcd");
    assert_eq!(cleared(&mut s), ["$ 0123456789abcd"]);
    assert_eq!((s.cursor().row, s.cursor().col), (1, 6));
}

#[test]
fn clear_drops_the_marks_above_and_keeps_the_prompt() {
    let mut s = Screen::new(20, 5, CAP);
    s.feed(b"\x1b]133;A;aid=1\x07$ ls\r\n\x1b]133;C;aid=1\x07x\r\n\x1b]133;D;0;aid=1\x07");
    s.feed(b"\x1b]133;A;aid=1\x07$ ");
    cleared(&mut s);
    assert!(s.marks().all(|m| m.start.is_none() && m.out.is_none()));
    s.feed(b"pwd\r\n\x1b]133;C;aid=1\x07");
    let m = s.marks().last().unwrap();
    assert_eq!(m.start.unwrap().line + 1, m.out.unwrap().line);
}

#[test]
fn clear_is_refused_where_it_would_break_the_program() {
    for busy in [
        "\x1b[?1049hvim",
        "\x1b[2;4r",
        "abc\x1b[3",
        "abc\x1b]0;tit",
        "\x1b",
    ] {
        let mut s = Screen::new(20, 5, CAP);
        s.feed(busy.as_bytes());
        assert!(s.clear_bytes().is_none(), "{busy:?}");
    }
    let mut s = Screen::new(20, 5, CAP);
    s.feed(&"가".as_bytes()[..2]);
    assert!(s.clear_bytes().is_none());
}
