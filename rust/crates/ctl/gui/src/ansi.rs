//! 출력의 ANSI SGR 해석 (FR-GUI-42). SGR 밖의 제어 문자열은 지운다.

const ESC: char = '\x1b';
const BEL: char = '\x07';
const ANSI_BASE_COLORS: u16 = 8;
const ANSI_PALETTE: u16 = 16;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Style {
    /// ANSI 16색 번호다. 없으면 기본 글자색이다.
    pub fg: Option<u8>,
    pub bold: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Span {
    pub text: String,
    pub style: Style,
}

/// 줄을 넘어 이어지는 SGR 상태를 든다.
#[derive(Debug, Default)]
pub struct AnsiParser {
    style: Style,
}

fn is_csi_final(c: char) -> bool {
    ('\x40'..='\x7e').contains(&c)
}

fn palette(n: u16) -> Option<u8> {
    (n < ANSI_PALETTE).then(|| u8::try_from(n).ok()).flatten()
}

impl AnsiParser {
    pub fn line(&mut self, raw: &str) -> Vec<Span> {
        let chars: Vec<char> = raw.chars().collect();
        let mut spans: Vec<Span> = Vec::new();
        let mut cur = String::new();
        let mut i = 0;
        while i < chars.len() {
            let c = chars[i];
            if c == ESC {
                i = match chars.get(i + 1) {
                    Some('[') => {
                        let start = i + 2;
                        let end = (start..chars.len()).find(|&j| is_csi_final(chars[j]));
                        match end {
                            Some(j) => {
                                if chars[j] == 'm' {
                                    let params: String = chars[start..j].iter().collect();
                                    self.flush(&mut cur, &mut spans);
                                    self.apply_sgr(&params);
                                }
                                j + 1
                            }
                            None => chars.len(),
                        }
                    }
                    Some(']') => skip_osc(&chars, i + 2),
                    Some(_) => i + 2,
                    None => i + 1,
                };
                continue;
            }
            if c == '\r' {
                if i + 1 < chars.len() {
                    spans.clear();
                    cur.clear();
                }
            } else if !c.is_control() || c == '\t' {
                cur.push(c);
            }
            i += 1;
        }
        self.flush(&mut cur, &mut spans);
        spans
    }

    fn flush(&self, cur: &mut String, spans: &mut Vec<Span>) {
        if !cur.is_empty() {
            spans.push(Span {
                text: std::mem::take(cur),
                style: self.style,
            });
        }
    }

    fn apply_sgr(&mut self, params: &str) {
        let nums: Vec<u16> = params.split(';').map(|p| p.parse().unwrap_or(0)).collect();
        let mut i = 0;
        while i < nums.len() {
            match nums[i] {
                0 => self.style = Style::default(),
                1 => self.style.bold = true,
                22 => self.style.bold = false,
                n @ 30..=37 => self.style.fg = palette(n - 30),
                39 => self.style.fg = None,
                n @ 90..=97 => self.style.fg = palette(n - 90 + ANSI_BASE_COLORS),
                kind @ (38 | 48) => match nums.get(i + 1) {
                    Some(5) => {
                        if kind == 38
                            && let Some(c) = nums.get(i + 2).and_then(|n| palette(*n))
                        {
                            self.style.fg = Some(c);
                        }
                        i += 2;
                    }
                    Some(2) => i += 4,
                    _ => {}
                },
                _ => {}
            }
            i += 1;
        }
    }
}

/// OSC 를 BEL 이나 ESC \\ 까지 건너뛴다. 끝이 없으면 줄 끝이다.
fn skip_osc(chars: &[char], from: usize) -> usize {
    let mut j = from;
    while j < chars.len() {
        if chars[j] == BEL {
            return j + 1;
        }
        if chars[j] == ESC && chars.get(j + 1) == Some(&'\\') {
            return j + 2;
        }
        j += 1;
    }
    chars.len()
}

#[cfg(test)]
#[path = "tests/ansi.rs"]
mod tests;
