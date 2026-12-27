use std::collections::VecDeque;

use serde::{Deserialize, Serialize};

pub(crate) const MARKS_MAX: usize = 1_000;
pub(crate) const DEPTH_MAX: usize = 16;
const AID_MAX: usize = 32;
const SIGNAL_BASE: i32 = 128;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub struct Spot {
    pub line: u64,
    pub col: usize,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MarkState {
    Running,
    Done,
    Failed,
    Interrupted,
    Paused,
    Unknown,
}

#[derive(Debug, Clone, Copy)]
pub(crate) struct Signals {
    pub(crate) interrupted: [i32; 3],
    pub(crate) stopped: [i32; 4],
}

impl Signals {
    pub(crate) const MACOS: Self = Self {
        interrupted: [2, 3, 15],
        stopped: [18, 17, 21, 22],
    };
    pub(crate) const LINUX: Self = Self {
        interrupted: [2, 3, 15],
        stopped: [20, 19, 21, 22],
    };
    pub(crate) const HOST: Self = if cfg!(target_os = "macos") {
        Self::MACOS
    } else {
        Self::LINUX
    };

    pub(crate) fn judge(self, code: i32) -> MarkState {
        let signal = code.checked_sub(SIGNAL_BASE).unwrap_or(0);
        if code == 0 {
            MarkState::Done
        } else if self.interrupted.contains(&signal) {
            MarkState::Interrupted
        } else if self.stopped.contains(&signal) {
            MarkState::Paused
        } else {
            MarkState::Failed
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mark {
    pub id: u64,
    pub aid: Option<String>,
    pub n: Option<u64>,
    pub depth: usize,
    pub state: MarkState,
    pub code: Option<i32>,
    pub start: Option<Spot>,
    pub out: Option<Spot>,
    pub end: Option<Spot>,
    pub began: i64,
    pub ended: Option<i64>,
    pub interrupt_key: bool,
    pub alt: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkOutput {
    pub text: String,
    pub cut: bool,
}

impl Mark {
    pub fn took(&self) -> i64 {
        self.ended.map_or(0, |e| e - self.began)
    }

    fn is_open(&self) -> bool {
        self.state == MarkState::Running
    }

    fn spots(&mut self) -> impl Iterator<Item = &mut Option<Spot>> {
        [&mut self.start, &mut self.out, &mut self.end].into_iter()
    }

    fn gone_before(&self, first: Spot) -> bool {
        let mut spots = [self.start, self.out, self.end]
            .into_iter()
            .flatten()
            .peekable();
        !self.is_open() && spots.peek().is_some() && spots.all(|p| p < first)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum Signal {
    Prompt,
    Start,
    End(Option<i32>),
}

struct Parsed {
    signal: Signal,
    aid: Option<String>,
    n: Option<u64>,
}

fn parse(body: &str) -> Option<Parsed> {
    let mut parts = body.split(';');
    let kind = parts.next()?;
    let mut code = None;
    let mut aid = None;
    let mut n = None;
    for (i, p) in parts.enumerate() {
        match p.split_once('=') {
            Some(("aid", v)) => {
                let plain = |b: u8| b.is_ascii_alphanumeric() || b == b'-' || b == b'_';
                if v.is_empty() || v.len() > AID_MAX || !v.bytes().all(plain) {
                    return None;
                }
                aid = Some(v.to_string());
            }
            Some(("n", v)) => n = Some(v.parse().ok()?),
            Some(_) => {}
            None if kind == "D" && i == 0 => code = Some(p.parse().ok()?),
            None => {}
        }
    }
    let signal = match kind {
        "A" => Signal::Prompt,
        "C" => Signal::Start,
        "D" => Signal::End(code),
        _ => return None,
    };
    Some(Parsed { signal, aid, n })
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Marks {
    list: VecDeque<Mark>,
    prompt: Option<(Option<String>, Option<Spot>)>,
    next: u64,
    #[serde(skip)]
    finished: Option<Mark>,
}

impl Marks {
    pub fn is_empty(&self) -> bool {
        self.list.is_empty() && self.prompt.is_none() && self.next == 0
    }

    pub(crate) fn signal(&mut self, body: &str, spot: Option<Spot>, now: i64) {
        let Some(Parsed { signal, aid, n }) = parse(body) else {
            return;
        };
        let foreign = |m: &Mark| m.is_open() && m.aid.is_some();
        if aid.is_none() && self.list.iter().any(foreign) {
            return;
        }
        let mine = self.list.iter().position(|m| m.is_open() && m.aid == aid);
        match signal {
            Signal::Prompt => {
                self.close_from(mine, None, spot, now);
                self.prompt = Some((aid, spot));
            }
            Signal::Start => {
                self.close_from(mine, None, spot, now);
                self.open(aid, n, spot, now);
            }
            Signal::End(code) => self.close_from(mine, code, spot, now),
        }
    }

    fn open(&mut self, aid: Option<String>, n: Option<u64>, out: Option<Spot>, now: i64) {
        let depth = self.list.iter().filter(|m| m.is_open()).count();
        if depth >= DEPTH_MAX {
            return;
        }
        let start = match self.prompt.take() {
            Some((by, at)) if by == aid => at,
            _ => out,
        };
        if self.list.len() >= MARKS_MAX
            && let Some(i) = self.list.iter().position(|m| !m.is_open())
        {
            self.list.remove(i);
        }
        self.list.push_back(Mark {
            id: self.next,
            aid,
            n,
            depth,
            state: MarkState::Running,
            code: None,
            start,
            out,
            end: None,
            began: now,
            ended: None,
            interrupt_key: false,
            alt: false,
        });
        self.next += 1;
    }

    fn close_from(&mut self, from: Option<usize>, code: Option<i32>, end: Option<Spot>, now: i64) {
        let Some(from) = from else {
            return;
        };
        for (i, m) in self.list.iter_mut().enumerate().skip(from) {
            if !m.is_open() {
                continue;
            }
            m.code = code.filter(|_| i == from);
            m.state = m
                .code
                .map_or(MarkState::Unknown, |c| Signals::HOST.judge(c));
            m.end = end;
            m.ended = Some(now);
            let took = now - m.began;
            if i == from && self.finished.as_ref().is_none_or(|f| f.took() <= took) {
                self.finished = Some(m.clone());
            }
        }
    }

    pub(crate) fn close_all(&mut self, end: Option<Spot>, now: i64) {
        let first = self.list.iter().position(Mark::is_open);
        self.close_from(first, None, end, now);
    }

    pub(crate) fn take_finished(&mut self) -> Option<Mark> {
        self.finished.take()
    }

    pub(crate) fn note_interrupt(&mut self) {
        for m in self.list.iter_mut().filter(|m| m.is_open()) {
            m.interrupt_key = true;
        }
    }

    pub(crate) fn note_alt(&mut self) {
        for m in self.list.iter_mut().filter(|m| m.is_open()) {
            m.alt = true;
        }
    }

    pub(crate) fn iter(&self) -> impl Iterator<Item = &Mark> {
        self.list.iter()
    }

    pub(crate) fn has_spots(&self) -> bool {
        !self.list.is_empty() || self.prompt.is_some()
    }

    pub(crate) fn reset(&mut self) {
        self.list.retain(Mark::is_open);
        for at in self.list.iter_mut().flat_map(Mark::spots) {
            *at = None;
        }
        self.prompt = None;
    }

    pub(crate) fn drop_before(&mut self, first: Spot) {
        self.list.retain(|m| !m.gone_before(first));
        for m in &mut self.list {
            for at in m.spots() {
                *at = at.filter(|p| *p >= first);
            }
        }
        if let Some((_, at)) = &mut self.prompt {
            *at = at.map(|p| p.max(first));
        }
    }

    pub(crate) fn erase_after(&mut self, cursor: Spot) {
        self.list
            .retain(|m| m.is_open() || m.start.is_none_or(|s| s < cursor));
        for m in &mut self.list {
            if m.start.is_some_and(|s| s >= cursor) {
                m.start = None;
            }
            for at in [&mut m.out, &mut m.end] {
                *at = at.map(|p| p.min(cursor));
            }
        }
        self.move_prompt(cursor);
    }

    pub(crate) fn move_prompt(&mut self, to: Spot) {
        if let Some((_, at)) = &mut self.prompt {
            *at = at.map(|p| p.min(to));
        }
    }

    pub(crate) fn prompt_of_start(&self, body: &str) -> Option<Spot> {
        let p = parse(body).filter(|p| p.signal == Signal::Start)?;
        let (aid, at) = self.prompt.as_ref()?;
        at.filter(|_| *aid == p.aid)
    }

    pub(crate) fn redraw_prompt_at(&mut self, to: Spot) {
        if let Some((_, at)) = &mut self.prompt {
            *at = Some(to);
        }
    }

    pub(crate) fn rebase(&mut self, from: Spot, to: Spot) {
        let prompt = self.prompt.iter_mut().filter_map(|(_, at)| at.as_mut());
        let marks = self.list.iter_mut().flat_map(Mark::spots).flatten();
        for at in marks.chain(prompt).filter(|p| **p >= from) {
            if at.line == from.line {
                at.col = at.col - from.col + to.col;
            }
            at.line = at.line - from.line + to.line;
        }
    }
}
