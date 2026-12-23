//! 화면 상태의 글자다 (read-screen, PERF FR-TRM-8, D-22).

use otter_shared_linestore::Line;

use crate::{Row, Screen, Spot};

/// 줄 저장소를 거꾸로 읽는 한 번의 줄 수다.
const STORE_CHUNK: u64 = 256;

fn push_row(cur: &mut String, row: &Row) {
    for c in row.cells.iter().filter(|c| c.width != 0) {
        cur.push_str(&c.text);
    }
}

fn cut_cols<'a>(cells: impl Iterator<Item = (&'a str, u8)>, from: usize, to: usize) -> String {
    let mut at = 0;
    let mut out = String::new();
    for (text, width) in cells {
        if at >= from && at < to {
            out.push_str(text);
        }
        at += usize::from(width);
    }
    out.truncate(out.trim_end().len());
    out
}

fn line_part(l: &Line, from: usize, to: usize) -> String {
    cut_cols(l.cells().map(|c| (c.text, c.width)), from, to)
}

impl Screen {
    pub(crate) fn text_between(&self, from: Spot, to: Spot) -> String {
        let cols_of = |no: u64| {
            let a = if no == from.line { from.col } else { 0 };
            let b = if no == to.line { to.col } else { usize::MAX };
            (a, b)
        };
        let mut lines = Vec::new();
        let store = self.store();
        let want = to.line.saturating_add(1).saturating_sub(from.line);
        let (first, kept) = store.lines(from.line, usize::try_from(want).unwrap_or(usize::MAX));
        for (no, l) in (first..).zip(&kept) {
            let (a, b) = cols_of(no);
            lines.push(line_part(l, a, b));
        }
        let mut no = store.end();
        let mut cells: Vec<(String, u8)> = Vec::new();
        let top = -i32::try_from(self.history_len()).unwrap_or(i32::MAX);
        for row in (top..i32::from(self.size().1)).filter_map(|l| self.row(l)) {
            if no > to.line {
                break;
            }
            cells.extend(
                row.cells
                    .into_iter()
                    .map(|c| (c.text, c.width))
                    .filter(|c| c.1 != 0),
            );
            if row.wrapped {
                continue;
            }
            if no >= from.line {
                let (a, b) = cols_of(no);
                lines.push(cut_cols(cells.iter().map(|(t, w)| (t.as_str(), *w)), a, b));
            }
            cells.clear();
            no += 1;
        }
        lines.join("\n")
    }

    /// 화면과 그 위 기록의 글자다. 자동 줄바꿈으로 나뉜 행은 논리 줄 하나로 잇고, 줄 끝 공백과 마지막
    /// 내용 아래의 빈 줄은 버린다. 줄마다 `\n` 으로 끝난다. 대체 화면이면 그 화면만 낸다.
    /// `bytes` 가 0 보다 크면 끝의 `bytes` 바이트 안에서 글자 경계부터 낸다. 0 이면 전부다.
    pub fn text(&self, bytes: usize) -> String {
        let (_, rows) = self.size();
        let alt = self.modes().alt_screen;
        let hist = if alt { 0 } else { self.history_len() };
        let mut lines = Vec::new();
        let mut cur = String::new();
        let top = -i32::try_from(hist).unwrap_or(i32::MAX);
        for line in top..i32::from(rows) {
            let Some(row) = self.row(line) else { continue };
            push_row(&mut cur, &row);
            if !row.wrapped {
                lines.push(std::mem::take(&mut cur));
            }
        }
        if !cur.is_empty() {
            lines.push(cur);
        }
        for l in &mut lines {
            l.truncate(l.trim_end().len());
        }
        while lines.last().is_some_and(String::is_empty) {
            lines.pop();
        }
        let mut size: usize = lines.iter().map(|l| l.len() + 1).sum();
        let mut older = Vec::new();
        if !alt {
            let store = self.store();
            let mut end = store.end();
            while end > store.first() && (bytes == 0 || size < bytes) {
                let from = end.saturating_sub(STORE_CHUNK).max(store.first());
                let count = usize::try_from(end - from).unwrap_or(0);
                let (_, got) = store.lines(from, count);
                for l in got.iter().rev() {
                    let t = l.text().trim_end();
                    size += t.len() + 1;
                    older.push(t.to_string());
                }
                end = from;
            }
        }
        let mut out = String::with_capacity(size);
        for l in older.iter().rev().chain(&lines) {
            out.push_str(l);
            out.push('\n');
        }
        if bytes > 0 && out.len() > bytes {
            let mut at = out.len() - bytes;
            while !out.is_char_boundary(at) {
                at += 1;
            }
            out.drain(..at);
        }
        out
    }
}
