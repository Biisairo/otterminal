use super::esc;

const DEPTH_MAX: usize = 8;
const SCHEMES: [&str; 2] = ["http://", "https://"];

struct Mark {
    text: &'static str,
    tag: &'static str,
}

const PAIRS: [Mark; 2] = [
    Mark {
        text: "**",
        tag: "b",
    },
    Mark {
        text: "~~",
        tag: "s",
    },
];

pub(super) fn inline_html(s: &str) -> String {
    scan(s, true, 0)
}

fn scan(s: &str, links: bool, depth: usize) -> String {
    if depth > DEPTH_MAX {
        return esc(s);
    }
    let mut out = String::new();
    let mut plain = 0;
    let mut i = 0;
    while let Some(c) = s[i..].chars().next() {
        match token(s, i, c, links, depth) {
            Some((html, end)) => {
                out.push_str(&esc(&s[plain..i]));
                out.push_str(&html);
                i = end;
                plain = end;
            }
            None => i += literal_len(s, i, c),
        }
    }
    out.push_str(&esc(&s[plain..]));
    out
}

fn literal_len(s: &str, i: usize, c: char) -> usize {
    if is_web(&s[i..]) {
        return s[i..]
            .find(|c: char| c.is_whitespace() || matches!(c, '<' | '>' | '"' | '`'))
            .unwrap_or(s.len() - i);
    }
    match PAIRS.iter().find(|p| s[i..].starts_with(p.text)) {
        Some(p) => p.text.len(),
        None => c.len_utf8(),
    }
}

fn token(s: &str, i: usize, c: char, links: bool, depth: usize) -> Option<(String, usize)> {
    let rest = &s[i..];
    if c == '`' {
        let n = rest[1..].find('`')?;
        return Some((format!("<code>{}</code>", esc(&rest[1..=n])), i + n + 2));
    }
    if let Some(p) = PAIRS.iter().find(|p| rest.starts_with(p.text)) {
        let from = i + p.text.len();
        let to = close_pair(s, from, p.text)?;
        let body = scan(&s[from..to], links, depth + 1);
        return Some((wrap(p.tag, &body), to + p.text.len()));
    }
    if c == '*' || c == '_' {
        let to = close_single(s, i, c)?;
        let body = scan(&s[i + 1..to], links, depth + 1);
        return Some((wrap("i", &body), to + 1));
    }
    if c == '[' && links {
        let (label, url, len) = link(rest)?;
        let body = scan(label, false, depth + 1);
        return Some((format!("<a href=\"{}\">{body}</a>", esc(url)), i + len));
    }
    None
}

fn wrap(tag: &str, body: &str) -> String {
    format!("<{tag}>{body}</{tag}>")
}

fn is_web(s: &str) -> bool {
    SCHEMES.iter().any(|p| {
        s.get(..p.len())
            .is_some_and(|head| head.eq_ignore_ascii_case(p))
    })
}

fn skip_code(s: &str, i: usize) -> usize {
    s[i + 1..].find('`').map_or(i + 1, |n| i + n + 2)
}

fn close_pair(s: &str, from: usize, mark: &str) -> Option<usize> {
    let mut i = from;
    while let Some(c) = s[i..].chars().next() {
        if c == '`' {
            i = skip_code(s, i);
            continue;
        }
        if s[i..].starts_with(mark) {
            let extra = usize::from(s[i + mark.len()..].starts_with(&mark[..1]));
            let to = i + extra;
            return (!s[from..to].trim().is_empty()).then_some(to);
        }
        i += c.len_utf8();
    }
    None
}

fn joins(mark: char, c: Option<char>) -> bool {
    c.is_some_and(|c| {
        c == mark
            || if mark == '_' {
                c.is_alphanumeric()
            } else {
                c.is_ascii_alphanumeric()
            }
    })
}

fn close_single(s: &str, at: usize, mark: char) -> Option<usize> {
    let from = at + 1;
    let first = s[from..].chars().next()?;
    if joins(mark, s[..at].chars().next_back()) || first.is_whitespace() || first == mark {
        return None;
    }
    let double: String = [mark, mark].iter().collect();
    let mut i = from;
    while let Some(c) = s[i..].chars().next() {
        if c == '`' {
            i = skip_code(s, i);
            continue;
        }
        if s[i..].starts_with(&double) {
            i += double.len();
            continue;
        }
        if c == mark
            && !s[..i].ends_with(char::is_whitespace)
            && !joins(mark, s[i + 1..].chars().next())
        {
            return Some(i);
        }
        i += c.len_utf8();
    }
    None
}

fn balanced(s: &str, open: char, close: char) -> Option<usize> {
    let mut depth = 0;
    for (i, c) in s.char_indices() {
        if c == open {
            depth += 1;
        } else if c == close {
            depth -= 1;
            if depth == 0 {
                return Some(i);
            }
        }
    }
    None
}

fn link(s: &str) -> Option<(&str, &str, usize)> {
    let end = balanced(s, '[', ']')?;
    let target = &s[end + 1..];
    if !target.starts_with('(') {
        return None;
    }
    let stop = balanced(target, '(', ')')?;
    let label = &s[1..end];
    let url = target[1..stop].split_whitespace().next()?;
    (is_web(url) && !label.trim().is_empty()).then_some((label, url, end + 1 + stop + 1))
}
