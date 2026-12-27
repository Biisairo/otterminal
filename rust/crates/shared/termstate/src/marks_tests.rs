use super::*;
use crate::marks::{Mark, MarkState, Signals, Spot};

const CAP: usize = 1_000_000;

struct Rng(u64);

impl Rng {
    fn next(&mut self, n: u64) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0 % n
    }
}

fn mark(n: usize) -> String {
    format!("\x1b]133;C;aid=1\x07@{n}#")
}

fn texts(s: &Screen) -> (u64, Vec<Vec<String>>) {
    let st = s.store();
    let mut lines: Vec<Vec<String>> = st
        .lines(st.first(), st.len())
        .1
        .iter()
        .map(|l| {
            l.cells()
                .flat_map(|c| {
                    std::iter::once(c.text.to_string()).chain((1..c.width).map(|_| String::new()))
                })
                .collect()
        })
        .collect();
    let hist = i32::try_from(s.history_len()).unwrap();
    let rows = i32::from(s.size().1);
    let mut cur = Vec::new();
    for l in -hist..rows {
        let r = s.row(l).unwrap();
        for c in r.cells.iter().filter(|c| c.width != 0) {
            cur.push(c.text.clone());
            if c.width == 2 {
                cur.push(String::new());
            }
        }
        if !r.wrapped {
            lines.push(std::mem::take(&mut cur));
        }
    }
    lines.push(cur);
    (st.first(), lines)
}

const COL_DRIFT: usize = 2;

fn near_col(line: &[String], col: usize, want: &str) -> bool {
    (col.saturating_sub(COL_DRIFT)..=col + COL_DRIFT).any(|c| {
        let got: String = line.iter().skip(c).take(want.len()).cloned().collect();
        got == want
    })
}

fn verify(s: &Screen, why: &str) {
    let (first, lines) = texts(s);
    let mut found = Vec::new();
    let near = |at: Spot, want: &str| {
        usize::try_from(at.line - first)
            .ok()
            .and_then(|i| lines.get(i))
            .is_some_and(|l| near_col(l, at.col, want))
    };
    let ids: Vec<u64> = s
        .marks()
        .filter(|m| m.start.is_some())
        .map(|m| m.id)
        .collect();
    for m in s.marks() {
        let want = format!("@{}#", m.id);
        if let Some(at) = m.start {
            assert!(near(at, &want), "{why}: {at:?} first={first}");
            found.push(want);
        }
        if let Some(at) = m.end.filter(|_| ids.contains(&(m.id + 1))) {
            let next = format!("@{}#", m.id + 1);
            assert!(near(at, &next), "{why}: end {at:?} first={first}");
        }
    }
    for l in &lines {
        let t: String = l.concat();
        for part in t.split('@').skip(1) {
            let tok = format!("@{}#", part.split('#').next().unwrap());
            assert!(found.contains(&tok), "{why}: 표식 없음 {tok}");
        }
    }
}

fn check_snapshot(s: &mut Screen, history: usize) {
    let (cols, rows) = s.size();
    let snap = s.snapshot(history);
    let mut to = Screen::with_keep(cols, rows, Some(100_000), CAP);
    to.feed(&snap.bytes);
    let (_, lines) = texts(&to);
    for (id, at) in s.marks().filter_map(|m| Some((m.id, m.start?))) {
        if at.line < snap.first_line {
            continue;
        }
        let want = format!("@{id}#");
        let i = usize::try_from(at.line - snap.first_line).unwrap();
        assert!(
            near_col(&lines[i], at.col, &want),
            "snapshot {history} {at:?}"
        );
    }
}

fn fuzz(seed: u64, keep: Option<usize>, alt_resize: bool) {
    let mut r = Rng(seed * 7919 + 1);
    let mut s = Screen::with_keep(40, 10, keep, CAP);
    let mut n = 0;
    let mut log = Vec::new();
    for step in 0..120 {
        let op = r.next(15);
        let mut out = String::new();
        match op {
            0..=3 => {
                out.push_str(&mark(n));
                n += 1;
                out.push_str(&"x".repeat(r.next(90) as usize));
                out.push_str("\r\n");
                for i in 0..r.next(30) {
                    out.push_str(&format!(
                        "out{i} {}\r\n",
                        "가나".repeat(r.next(25) as usize)
                    ));
                }
            }
            4 => {
                out.push_str(&"p".repeat(1 + r.next(60) as usize));
                let cols = usize::from(s.size().0);
                out.push_str(&format!("%{}\r \r", " ".repeat(cols - 1)));
                out.push_str(&mark(n));
                n += 1;
                out.push_str("\r\n");
            }
            5 | 6 => {
                let (c, h) = (12 + r.next(90) as u16, 3 + r.next(30) as u16);
                log.push(format!("resize {c}x{h}"));
                s.resize(c, h);
            }
            7 => s.compact(),
            8 => out.push_str("\x1b[H\x1b[2J"),
            9 => out.push_str("\x1b[3J"),
            10 => {
                out.push_str("\x1b[?1049h\x1b[2Jvim");
                s.feed(out.as_bytes());
                if alt_resize {
                    let (c, h) = (12 + r.next(90) as u16, 3 + r.next(30) as u16);
                    log.push(format!("alt resize {c}x{h}"));
                    s.resize(c, h);
                }
                out = "\x1b[?1049l\r\n".to_string();
            }
            11 => {
                let h = s.handover();
                let (c, w) = s.size();
                let keep = r.next(3) as usize * 20;
                s = Screen::restore_with_keep(
                    c,
                    w,
                    Some(keep),
                    CAP,
                    &h.snapshot,
                    &h.store,
                    h.marks,
                );
            }
            13 => out.push_str("\x1b[H\x1b[J"),
            12 => {
                let more = r.next(400) as usize;
                let n = s.history_len() + more;
                check_snapshot(&mut s, n);
            }
            _ => {
                out.push_str(&mark(n));
                n += 1;
                out.push_str(&"y".repeat(r.next(12_000) as usize));
                out.push_str(&mark(n));
                n += 1;
                out.push_str("\r\n");
            }
        }
        log.push(format!("op {op}"));
        let cut = r.next(out.len() as u64 + 1) as usize;
        s.feed(&out.as_bytes()[..cut]);
        s.feed(&out.as_bytes()[cut..]);
        let tail = &log[log.len().saturating_sub(6)..];
        verify(&s, &format!("seed {seed} step {step} {tail:?}"));
    }
}

#[test]
fn anchors_follow_lines_fuzz() {
    for seed in 0..150 {
        fuzz(seed, Some((seed % 5) as usize * 8), false);
    }
    for seed in 150..200 {
        fuzz(seed, None, false);
    }
}

#[test]
fn anchors_follow_lines_when_resized_in_alt() {
    for seed in 0..150 {
        fuzz(seed, Some((seed % 5) as usize * 8), true);
    }
}

#[test]
fn narrowing_long_line_keeps_its_head() {
    let mut s = Screen::new(77, 8, CAP);
    s.feed(format!("HEAD{}\r\n", "y".repeat(11_000)).as_bytes());
    s.resize(13, 18);
    s.feed("z".repeat(6_000).as_bytes());
    let (_, lines) = texts(&s);
    let all: String = lines.iter().flatten().cloned().collect();
    assert!(all.starts_with("HEAD"));
    assert_eq!(all.matches('y').count(), 11_000);
    assert_eq!(all.matches('z').count(), 6_000);
}

fn spots(s: &Screen) -> Vec<Option<Spot>> {
    s.marks().map(|m| m.start).collect()
}

fn at(line: u64, col: usize) -> Option<Spot> {
    Some(Spot { line, col })
}

fn osc(body: &str) -> String {
    format!("\x1b]133;{body}\x07")
}

fn run(bodies: &[&str]) -> Screen {
    let mut s = Screen::new(40, 10, CAP);
    for b in bodies {
        s.feed(osc(b).as_bytes());
    }
    s
}

fn states(s: &Screen) -> Vec<(MarkState, Option<i32>)> {
    s.marks().map(|m| (m.state, m.code)).collect()
}

fn last(s: &Screen) -> Mark {
    s.marks().last().unwrap().clone()
}

#[test]
fn signal_split_anywhere_is_read() {
    for end in ["\x07", "\x1b\\"] {
        let data = format!("abc\x1b]133;C;aid=9{end}@0#\r\n\x1b]133;D;3;aid=9{end}");
        for cut in 0..=data.len() {
            let mut s = Screen::new(40, 10, CAP);
            s.feed(&data.as_bytes()[..cut]);
            s.feed(&data.as_bytes()[cut..]);
            assert_eq!(spots(&s), [at(0, 3)], "cut {cut}");
            assert_eq!(last(&s).end, at(1, 0), "cut {cut}");
            assert_eq!(states(&s), [(MarkState::Failed, Some(3))], "cut {cut}");
        }
    }
}

#[test]
fn marks_drop_with_store() {
    let mut s = Screen::with_keep(40, 10, Some(0), 300);
    for n in 0..2_000 {
        s.feed(format!("{}\r\n", mark(n)).as_bytes());
    }
    let first = s.store().first();
    assert!(first > 0);
    assert!(s.marks().filter_map(|m| m.start).all(|p| p.line >= first));
    verify(&s, "store cap");
}

#[test]
fn state_follows_exit_code() {
    use MarkState::*;
    let t = Signals::HOST.stopped[0];
    for (code, want) in [
        (0, Done),
        (1, Failed),
        (127, Failed),
        (130, Interrupted),
        (131, Interrupted),
        (143, Interrupted),
        (137, Failed),
        (128 + t, Paused),
    ] {
        let s = run(&["A;aid=1", "C;aid=1", &format!("D;{code};aid=1")]);
        assert_eq!(states(&s), [(want, Some(code))], "{code}");
    }
}

#[test]
fn stop_signals_differ_by_os() {
    use MarkState::*;
    assert_eq!(Signals::MACOS.judge(146), Paused);
    assert_eq!(Signals::MACOS.judge(148), Failed);
    assert_eq!(Signals::LINUX.judge(148), Paused);
    assert_eq!(Signals::LINUX.judge(146), Failed);
    for sig in [Signals::MACOS, Signals::LINUX] {
        assert_eq!(sig.judge(149), Paused);
        assert_eq!(sig.judge(150), Paused);
    }
}

#[test]
fn done_without_command_is_ignored() {
    for b in ["D;aid=1", "D;0;aid=1", "D", "D;130"] {
        assert!(states(&run(&["A;aid=1", b, "A;aid=1"])).is_empty(), "{b}");
    }
}

#[test]
fn open_mark_is_closed_as_unknown() {
    use MarkState::*;
    assert_eq!(states(&run(&["C;aid=1", "A;aid=1"])), [(Unknown, None)]);
    assert_eq!(states(&run(&["C;aid=1", "D;aid=1"])), [(Unknown, None)]);
    assert_eq!(
        states(&run(&["C;aid=1", "C;aid=1"])),
        [(Unknown, None), (Running, None)]
    );
    let mut s = run(&["C;aid=1", "C;aid=2"]);
    s.shell_exited();
    assert_eq!(states(&s), [(Unknown, None), (Unknown, None)]);
}

#[test]
fn resumed_command_is_new_mark() {
    use MarkState::*;
    let stop = 128 + Signals::HOST.stopped[0];
    let s = run(&[
        "C;aid=1",
        &format!("D;{stop};aid=1"),
        "A;aid=1",
        "C;aid=1",
        "D;130;aid=1",
    ]);
    assert_eq!(states(&s), [(Paused, Some(stop)), (Interrupted, Some(130))]);
}

#[test]
fn nested_shell_stacks() {
    use MarkState::*;
    let s = run(&["C;aid=1", "A;aid=2", "C;aid=2", "D;1;aid=2", "A;aid=2"]);
    assert_eq!(states(&s), [(Running, None), (Failed, Some(1))]);
    assert_eq!(s.marks().map(|m| m.depth).collect::<Vec<_>>(), [0, 1]);
    let s = run(&["C;aid=1", "C;aid=2", "C;aid=3", "D;0;aid=1"]);
    assert_eq!(
        states(&s),
        [(Done, Some(0)), (Unknown, None), (Unknown, None)]
    );
}

#[test]
fn signal_without_aid_does_not_touch_outer_command() {
    use MarkState::*;
    let s = run(&["C;aid=1", "A", "C", "D;0", "D"]);
    assert_eq!(states(&s), [(Running, None)]);
    let s = run(&["A;special_key=1", "C;cmdline_url=ls", "D;2"]);
    assert_eq!(states(&s), [(Failed, Some(2))]);
}

#[test]
fn broken_signal_is_dropped() {
    let long = format!("C;aid={}", "9".repeat(200));
    for b in ["", ";", "X", "CC;aid=1", "C;aid=", "C;aid=a b", &long] {
        assert!(states(&run(&[b])).is_empty(), "{b}");
    }
    let s = run(&["C;aid=1", "D;x;aid=1", "D;99999999999;aid=1"]);
    assert_eq!(states(&s), [(MarkState::Running, None)]);
    assert_eq!(s.text(0).trim(), "");
}

#[test]
fn mark_spans_prompt_to_end() {
    let mut s = Screen::new(40, 10, CAP);
    s.feed_at(b"\x1b]133;A;aid=1\x07$ ls\r\n", 5);
    s.feed_at(b"\x1b]133;C;aid=1\x07a\r\nb\r\n", 10);
    s.feed_at(b"\x1b]133;D;0;aid=1\x07", 25);
    let m = last(&s);
    assert_eq!((m.start, m.out, m.end), (at(0, 0), at(1, 0), at(3, 0)));
    assert_eq!((m.began, m.ended), (10, Some(25)));
}

#[test]
fn alt_screen_keeps_state_without_spot() {
    let mut s = run(&[]);
    s.feed(b"\x1b]133;C;aid=1\x07\x1b[?1049h\x1b]133;C;aid=2\x07\x1b]133;D;0;aid=2\x07");
    assert_eq!(spots(&s), [at(0, 0), None]);
    assert_eq!(last(&s).state, MarkState::Done);
    assert!(s.marks().next().unwrap().alt);
    s.feed(b"\x1b[?1049l");
    assert_eq!(last(&s).end, None);
}

#[test]
fn interrupt_key_is_noted_on_open_marks_only() {
    let mut s = run(&["C;aid=1", "D;0;aid=1", "C;aid=1"]);
    s.note_interrupt();
    assert_eq!(
        s.marks().map(|m| m.interrupt_key).collect::<Vec<_>>(),
        [false, true]
    );
    assert_eq!(last(&s).state, MarkState::Running);
}

#[test]
fn reset_removes_closed_marks_and_keeps_running_state() {
    let mut s = run(&["C;aid=1", "D;0;aid=1", "C;aid=1"]);
    s.feed(b"\x1bc");
    assert_eq!(spots(&s), [None]);
    s.feed(osc("D;0;aid=1").as_bytes());
    assert_eq!(last(&s).state, MarkState::Done);
}

#[test]
fn cleared_prompt_moves_to_redrawn_place() {
    for clear in ["\x1b[H\x1b[2J", "\x1b[H\x1b[J"] {
        let mut s = Screen::new(40, 10, CAP);
        s.feed(b"old\r\nold\r\n\x1b]133;A;aid=1\x07$ ");
        s.feed(clear.as_bytes());
        s.feed(b"$ ls\r\n\x1b]133;C;aid=1\x07");
        let start = last(&s).start.unwrap();
        let (first, lines) = texts(&s);
        let i = usize::try_from(start.line - first).unwrap();
        assert_eq!(lines[i].concat().trim_end(), "$ ls", "{clear:?}");
    }
}

#[test]
fn prompt_redraw_keeps_its_mark() {
    let mut s = Screen::new(40, 10, CAP);
    s.feed(b"\x1b]133;A;aid=1\x07\r\x1b[J$ ls\r\n\x1b]133;C;aid=1\x07");
    assert_eq!(spots(&s), [at(0, 0)]);
}

fn started_at(typed: &str) -> Option<Spot> {
    let mut s = Screen::new(40, 10, CAP);
    s.feed(format!("old\r\n{}{typed}{}", osc("A;aid=1"), osc("C;aid=1")).as_bytes());
    last(&s).start
}

#[test]
fn prompt_redrawn_after_job_notice_moves_the_start() {
    let notice = "[1]  + done       sleep 1\r\n";
    assert_eq!(
        started_at(&format!("% \r\n{notice}% echo hi\r\n")),
        at(3, 0)
    );
    assert_eq!(
        started_at(&format!("% ec\r\n{notice}% echo hi\r\n")),
        at(3, 0)
    );
    assert_eq!(
        started_at(&format!("% \r\n{notice}% \r\n{notice}% echo hi\r\n")),
        at(5, 0)
    );
    let right = "% ec                             12:00\r\n";
    assert_eq!(
        started_at(&format!(
            "{right}{notice}% echo hi                        12:01\r\n"
        )),
        at(3, 0)
    );
}

#[test]
fn start_stays_when_the_prompt_was_not_redrawn() {
    assert_eq!(started_at("% echo hi\r\n"), at(1, 0));
    assert_eq!(started_at("% cat <<E\r\n% x\r\nE\r\n"), at(1, 0));
    assert_eq!(started_at("\r\n% ls\r\nx\r\n"), at(1, 0));
}

#[test]
fn redrawn_prompt_is_looked_for_within_a_limit() {
    let far = |n: usize| {
        let mut s = Screen::new(40, 10, CAP);
        s.feed(format!("{}% \r\n", osc("A;aid=1")).as_bytes());
        s.feed("bg\r\n".repeat(n).as_bytes());
        s.feed(format!("% ls\r\n{}", osc("C;aid=1")).as_bytes());
        last(&s).start.unwrap().line
    };
    let max = usize::try_from(crate::emu::REDRAW_LINES_MAX).unwrap();
    assert_eq!(far(max - 2), max as u64 - 1);
    assert_eq!(far(max - 1), 0);
}

#[test]
fn prompt_is_used_once_even_when_nesting_is_full() {
    let mut marks = crate::marks::Marks::default();
    for n in 0..crate::marks::DEPTH_MAX {
        marks.signal(&format!("C;aid=x{n}"), None, 0);
    }
    marks.signal("A;aid=1", at(0, 0), 0);
    assert_eq!(marks.prompt_of_start("C;aid=1"), at(0, 0));
    marks.signal("C;aid=1", at(9, 0), 0);
    assert_eq!(marks.prompt_of_start("C;aid=1"), None);
}

#[test]
fn history_clear_counts_the_output_before_it() {
    let out: String = (0..30).map(|i| format!("o{i}\r\n")).collect();
    let done = format!(
        "{}$ a\r\n{}{}",
        osc("A;aid=1"),
        osc("C;aid=1"),
        osc("D;0;aid=1")
    );
    let next = format!("{}$ b\r\n{}", osc("A;aid=1"), osc("C;aid=1"));
    for whole in [true, false] {
        let mut s = Screen::new(40, 10, CAP);
        s.feed(done.as_bytes());
        s.feed(next.as_bytes());
        if whole {
            s.feed(format!("{out}\x1b[3J").as_bytes());
        } else {
            s.feed(out.as_bytes());
            s.feed(b"\x1b[3J");
        }
        assert_eq!(spots(&s), [None], "{whole}");
    }
}

#[test]
fn prompt_of_another_shell_is_not_moved() {
    let mut s = Screen::new(40, 10, CAP);
    s.feed(b"\x1b]133;A;aid=1\x07% \r\nnotice\r\n% ls\r\n\x1b]133;C;aid=2\x07");
    assert_eq!(last(&s).start, at(3, 0));
}

#[test]
fn output_left_after_start_is_dropped() {
    let mut s = Screen::with_keep(40, 10, Some(0), 300);
    s.feed(osc("C;aid=1").as_bytes());
    for _ in 0..1_000 {
        s.feed(b"x\r\n");
    }
    s.feed(osc("D;0;aid=1").as_bytes());
    let m = last(&s);
    assert_eq!((m.start, m.out), (None, None));
    assert_eq!(m.end, at(1_000, 0));
    for _ in 0..1_000 {
        s.feed(b"y\r\n");
    }
    assert_eq!(s.marks().count(), 0);
}

#[test]
fn marks_are_capped_from_the_oldest() {
    let mut s = run(&["C;aid=out"]);
    for _ in 0..1_200 {
        s.feed(b"\x1b]133;C;aid=1\x07\x1b]133;D;0;aid=1\x07");
    }
    assert_eq!(s.marks().count(), crate::marks::MARKS_MAX);
    assert_eq!(s.marks().next().unwrap().state, MarkState::Running);
    assert_eq!(last(&s).id, 1_200);
}

#[test]
fn nesting_is_capped() {
    let mut s = run(&[]);
    for n in 0..500 {
        s.feed(osc(&format!("C;aid={n}")).as_bytes());
    }
    assert!(s.marks().filter(|m| m.state == MarkState::Running).count() <= crate::marks::DEPTH_MAX);
}

#[test]
fn handover_continues_open_marks() {
    let mut a = run(&["C;aid=1", "D;0;aid=1", "A;aid=1", "C;aid=1"]);
    let h = a.handover();
    let mut b = Screen::restore(40, 10, CAP, &h.snapshot, &h.store, h.marks);
    b.feed(osc("D;1;aid=1").as_bytes());
    assert_eq!(
        states(&b),
        [(MarkState::Done, Some(0)), (MarkState::Failed, Some(1))]
    );
    assert_eq!(last(&b).id, 1);
}

#[test]
fn handover_keeps_wrap_under_saved_cursor() {
    let mut a = Screen::new(10, 5, CAP);
    a.feed(b"0123456789\x1b7abc\r\n");
    let h = a.handover();
    let b = Screen::restore(10, 5, CAP, &h.snapshot, &h.store, h.marks);
    assert!(b.row(0).unwrap().wrapped);
}

#[test]
fn narrowing_in_alt_keeps_main_history() {
    let mut s = Screen::new(120, 40, CAP);
    for i in 0..600 {
        s.feed(format!("L{i:04}{}\r\n", "x".repeat(110)).as_bytes());
    }
    s.feed(b"\x1b[?1049h\x1b[Hvim");
    s.resize(30, 40);
    assert_eq!(s.row(0).unwrap().cells[0].text, "v");
    s.feed(b"\x1b[?1049l");
    let (_, lines) = texts(&s);
    let all: String = lines.iter().flatten().cloned().collect();
    assert_eq!(all.matches('L').count(), 600);
    assert_eq!(all.matches('x').count(), 600 * 110);
}

fn output(s: &mut Screen, id: u64) -> (String, bool) {
    let o = s.mark_output(id).unwrap();
    (o.text, o.cut)
}

#[test]
fn signal_number_is_kept() {
    let s = run(&["C;aid=1;n=7", "D;0;aid=1", "C;aid=1"]);
    assert_eq!(s.marks().map(|m| m.n).collect::<Vec<_>>(), [Some(7), None]);
    assert!(states(&run(&["C;aid=1;n=x"])).is_empty());
}

#[test]
fn output_is_between_start_and_end() {
    let mut s = Screen::new(10, 5, CAP);
    s.feed(b"\x1b]133;A;aid=1\x07$ ls\r\n\x1b]133;C;aid=1\x07");
    s.feed("0123456789abc\r\n가나 \r\n\r\n".as_bytes());
    s.feed(b"\x1b]133;D;0;aid=1\x07\x1b]133;A;aid=1\x07$ ");
    assert_eq!(output(&mut s, 0), ("0123456789abc\n가나\n\n".into(), false));
    assert!(s.mark_output(9).is_none());
}

#[test]
fn output_without_last_newline_is_whole() {
    let mut s = run(&["C;aid=1"]);
    s.feed(b"a\r\nbc\x1b]133;D;0;aid=1\x07");
    assert_eq!(output(&mut s, 0), ("a\nbc".into(), false));
}

#[test]
fn output_of_running_command_reaches_cursor() {
    let mut s = run(&["C;aid=1"]);
    s.feed(b"a\r\nbc");
    assert_eq!(output(&mut s, 0), ("a\nbc".into(), false));
}

#[test]
fn output_joins_store_history_and_screen() {
    let mut s = Screen::with_keep(40, 10, Some(20), CAP);
    s.feed(osc("C;aid=1").as_bytes());
    let want: String = (0..600).map(|i| format!("line {i}\n")).collect();
    s.feed(want.replace('\n', "\r\n").as_bytes());
    s.feed(osc("D;0;aid=1").as_bytes());
    assert_eq!(output(&mut s, 0), (want.clone(), false));
    s.feed(b"\x1b[?1049h\x1b[2JTUI");
    assert_eq!(output(&mut s, 0), (want, false));
    assert_eq!(s.text(0).trim(), "TUI");
}

#[test]
fn output_that_lost_its_head_is_marked_cut() {
    let mut s = Screen::with_keep(40, 10, Some(0), 300);
    s.feed(osc("C;aid=1").as_bytes());
    for i in 0..1_000 {
        s.feed(format!("l{i}\r\n").as_bytes());
    }
    s.feed(osc("D;0;aid=1").as_bytes());
    let (text, cut) = output(&mut s, 0);
    assert!(cut);
    assert!(text.ends_with("l999\n"));
    assert_eq!(
        text.lines().next().unwrap(),
        format!("l{}", s.store().first())
    );
}

#[test]
fn output_of_command_inside_alt_is_empty() {
    let mut s = run(&[]);
    s.feed(b"\x1b[?1049h\x1b]133;C;aid=2\x07x\x1b]133;D;0;aid=2\x07");
    assert_eq!(output(&mut s, 0), (String::new(), true));
}
