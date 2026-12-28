//! 알림 모양 (FR-TGB-51·52·52a·54·58). Telegram HTML 로 보낸다.

use std::collections::BTreeMap;
use std::sync::LazyLock;

use otter_gocompat::json;
use regex::Regex;
use serde::Deserialize;
use serde_json::Value;

use crate::bridge::Location;
use crate::texts::Texts;

mod inline;

use inline::inline_html;

/// 내용 원문의 상한 (FR-TGB-54). UTF-16 단위로 센다 (D-ATF-6).
pub(crate) const CONTENT_MAX: usize = 3500;
/// Telegram 글의 상한 — 엔티티를 푼 뒤의 UTF-16 단위 (D-ATF-6).
pub(crate) const MESSAGE_MAX: usize = 4096;
/// 버튼 데이터의 상한(바이트).
const CALLBACK_MAX: usize = 64;
pub(crate) const READ_PREFIX: &str = "r:";
pub(crate) const TALK_PREFIX: &str = "t:";
const CELL_SEP: &str = " · ";
/// 접힌 문단에서 위치와 내용을 나누는 줄 (FR-TGB-52).
pub(crate) const DIVIDER: &str = "──────────";
const SENTENCE_MAX: usize = 120;
const PLACE_NAME_MAX: usize = 60;
pub(crate) const PLACE_SEP: &str = " › ";
const BULLET: &str = "• ";

/// Go `html.EscapeString`.
pub(crate) fn esc(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        match c {
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '&' => out.push_str("&amp;"),
            '\'' => out.push_str("&#39;"),
            '"' => out.push_str("&#34;"),
            _ => out.push(c),
        }
    }
    out
}

/// [`esc`] 의 역. 알림 본문은 이 모듈이 만든 HTML 이라 그 다섯 엔티티만 나온다.
fn unesc(s: &str) -> String {
    const ENTS: &[(&str, char)] = &[
        ("&lt;", '<'),
        ("&gt;", '>'),
        ("&amp;", '&'),
        ("&#39;", '\''),
        ("&#34;", '"'),
    ];
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        match ENTS.iter().find(|(e, _)| rest.starts_with(e)) {
            Some((e, c)) => {
                out.push(*c);
                rest = &rest[e.len()..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// 기기·윈도우·탭을 한 줄씩 쓴다. 윈도우를 모르면 그 줄을 뺀다 (FR-TGB-52·56).
pub(crate) fn location_lines(l: &Location) -> String {
    let line = |label: &str, name: &str| format!("<code>{label} :</code> <b>{}</b>", esc(name));
    let mut lines = vec![line("Server", &l.device)];
    if !l.window.is_empty() {
        lines.push(line("Window", &l.window));
    }
    lines.push(line("Tab   ", &l.tab));
    lines.join("\n")
}

/// s 의 앞부분 중 limit UTF-16 단위 안에 드는 바이트 길이와 그 단위 수. 글자를 쪼개지 않는다.
fn units_prefix(s: &str, limit: usize) -> (usize, usize) {
    let mut units = 0;
    for (i, c) in s.char_indices() {
        let n = c.len_utf16();
        if units + n > limit {
            return (i, units);
        }
        units += n;
    }
    (s.len(), units)
}

/// limit UTF-16 단위를 넘으면 앞부분만 남기고 `cut_mark` 를 붙인다.
pub(crate) fn cut_units(s: &str, limit: usize, tx: &Texts) -> String {
    let (end, _) = units_prefix(s, limit);
    if end < s.len() {
        format!("{}{}", &s[..end], tx.cut_mark)
    } else {
        s.to_owned()
    }
}

/// 알림 하나의 내용에 남은 UTF-16 단위. 처음 넘친 자리에 `cut_mark` 를 붙이고 그 뒤는 버린다.
pub(crate) struct Budget {
    left: usize,
    full: bool,
    tx: &'static Texts,
}

impl Budget {
    pub(crate) fn new(left: usize, tx: &'static Texts) -> Self {
        Budget {
            left,
            full: false,
            tx,
        }
    }

    pub(crate) fn take(&mut self, s: &str) -> String {
        if self.full {
            return String::new();
        }
        let (end, n) = units_prefix(s, self.left);
        if end < s.len() {
            self.full = true;
            return format!("{}{}", &s[..end], self.tx.cut_mark);
        }
        self.left -= n;
        s.to_owned()
    }

    /// sb 에 take(s) 를 쓰고, 아직 더 실을 수 있는가를 돌려준다.
    fn put(&mut self, sb: &mut String, s: &str) -> bool {
        sb.push_str(&self.take(s));
        !self.full
    }
}

static RE_HTML_TAG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"<[^>]*>").expect("상수 정규식"));

/// HTML 본문에서 태그를 걷고 이스케이프를 푼 글 — 사용자가 보는 글자 그대로다.
pub(crate) fn plain_text(s: &str) -> String {
    unesc(&RE_HTML_TAG.replace_all(s, ""))
}

/// Telegram 이 세는 길이 — 태그를 걷고 이스케이프를 푼 글의 UTF-16 단위다 (D-ATF-6).
fn text_units(s: &str) -> usize {
    plain_text(s).chars().map(char::len_utf16).sum()
}

/// 알림의 종류 (FR-TGB-51).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Kind {
    Done,
    Error,
    Question,
    Permission,
    Waiting,
    Other,
}

impl Kind {
    pub(crate) const CHOICES: [Kind; 5] = [
        Kind::Done,
        Kind::Error,
        Kind::Question,
        Kind::Permission,
        Kind::Waiting,
    ];

    pub(crate) fn keys() -> impl Iterator<Item = &'static str> {
        Kind::CHOICES.into_iter().filter_map(Kind::key)
    }

    pub(crate) fn key(self) -> Option<&'static str> {
        match self {
            Kind::Done => Some("done"),
            Kind::Error => Some("error"),
            Kind::Question => Some("question"),
            Kind::Permission => Some("permission"),
            Kind::Waiting => Some("waiting"),
            Kind::Other => None,
        }
    }

    fn emoji(self) -> &'static str {
        match self {
            Kind::Done => "✅",
            Kind::Error => "❌",
            Kind::Question => "❓",
            Kind::Permission => "🔐",
            Kind::Waiting => "⏳",
            Kind::Other => "🔔",
        }
    }

    pub(crate) fn label(self, tx: &Texts) -> &'static str {
        match self {
            Kind::Done => tx.kind_done,
            Kind::Error => tx.kind_error,
            Kind::Question => tx.kind_question,
            Kind::Permission => tx.kind_permission,
            Kind::Waiting => tx.kind_waiting,
            Kind::Other => tx.kind_other,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct AlarmKind {
    pub kind: Kind,
    pub tool: String,
}

impl AlarmKind {
    pub(crate) const fn new(kind: Kind) -> Self {
        AlarmKind {
            kind,
            tool: String::new(),
        }
    }
}

/// 알림의 내용. 남은 단위 안에서 HTML 로 옮긴다.
#[derive(Clone, Debug)]
pub(crate) enum Body {
    None,
    /// 평문.
    Plain(String),
    /// Markdown 응답.
    Reply(String),
    /// 권한 요청의 요약.
    Code(String),
    /// AskUserQuestion 의 입력.
    Question(Vec<u8>),
}

impl Body {
    fn render(&self, b: &mut Budget) -> Option<String> {
        Some(match self {
            Body::None => return None,
            Body::Plain(s) => plain_html(s, b),
            Body::Reply(s) => md_to_html(&b.take(s)),
            Body::Code(s) => code_html(s, b),
            Body::Question(i) => question_html(i, b),
        })
    }
}

/// 알림 전체. 사용자·에이전트 유래 글(도구·위치 이름, 내용)은 HTML 로 옮기기 전에 limit 단위로
/// 잘라 태그가 깨지지 않는다. MESSAGE_MAX 를 넘으면 limit 을 반으로 줄여 다시 만든다 (FR-ATF-40).
pub(crate) fn fit_alarm(k: &AlarmKind, loc: &Location, body: &Body, tx: &'static Texts) -> String {
    let lead = first_sentence(body, tx);
    let mut limit = CONTENT_MAX;
    loop {
        let mut kk = k.clone();
        kk.tool = cut_units(&k.tool, limit, tx);
        let l = Location {
            device: cut_units(&loc.device, limit, tx),
            window: cut_units(&loc.window, limit, tx),
            tab: cut_units(&loc.tab, limit, tx),
        };
        let body_html = body.render(&mut Budget::new(limit, tx)).unwrap_or_default();
        let text = alarm_text(&kk, &l, &lead, &body_html, tx);
        if limit == 0 || text_units(&text) <= MESSAGE_MAX {
            return text;
        }
        limit /= 2;
    }
}

/// 첫 줄 아래에 위치와 내용의 첫 문장을 보인다 (FR-URT-53). 접힌 문단의 머리는 위치이고, 내용이 있으면 구분선 아래에
/// 둔다 (FR-TGB-51·52).
pub(crate) fn alarm_text(
    k: &AlarmKind,
    loc: &Location,
    lead: &str,
    body_html: &str,
    tx: &Texts,
) -> String {
    let mut head = format!("{} <b>{}</b>", k.kind.emoji(), k.kind.label(tx));
    if !k.tool.is_empty() {
        head.push_str(" · ");
        head.push_str(&esc(&k.tool));
    }
    head.push('\n');
    head.push_str(&esc(&place(loc)));
    if !lead.is_empty() {
        head.push('\n');
        head.push_str(&esc(lead));
    }
    let mut quote = location_lines(loc);
    if !body_html.is_empty() {
        quote.push_str("\n\n");
        quote.push_str(DIVIDER);
        quote.push_str("\n\n");
        quote.push_str(body_html);
    }
    format!("{head}\n<blockquote expandable>{quote}</blockquote>")
}

fn first_sentence(body: &Body, tx: &'static Texts) -> String {
    let html = body
        .render(&mut Budget::new(CONTENT_MAX, tx))
        .unwrap_or_default();
    let text = plain_text(&html);
    let Some(line) = text.lines().map(str::trim).find(|l| !l.is_empty()) else {
        return String::new();
    };
    clip(
        sentence(line.strip_prefix(BULLET).unwrap_or(line)),
        SENTENCE_MAX,
    )
}

fn sentence(line: &str) -> &str {
    let mut it = line.char_indices().peekable();
    while let Some((i, c)) = it.next() {
        let ends = match c {
            '。' | '！' | '？' => true,
            '.' | '!' | '?' => it.peek().is_none_or(|(_, n)| n.is_whitespace()),
            _ => false,
        };
        if ends && !line[..i].chars().all(|c| c.is_ascii_digit()) {
            return &line[..i + c.len_utf8()];
        }
    }
    line
}

pub(crate) fn clip(s: &str, max: usize) -> String {
    let one = s.split_whitespace().collect::<Vec<_>>().join(" ");
    if one.chars().count() <= max {
        return one;
    }
    let cut: String = one.chars().take(max).collect();
    format!("{cut}…")
}

fn place(l: &Location) -> String {
    let tab = clip(&l.tab, PLACE_NAME_MAX);
    if l.window.is_empty() {
        return tab;
    }
    format!("{}{PLACE_SEP}{tab}", clip(&l.window, PLACE_NAME_MAX))
}

/// `[✓ 읽음]` 버튼. 데이터가 상한을 넘으면 None 이다 (FR-TGB-58).
pub(crate) fn read_keyboard(tool_id: &str, has_talk: bool, tx: &Texts) -> Option<Value> {
    let data = format!("{READ_PREFIX}{tool_id}");
    if data.len() > CALLBACK_MAX {
        return None;
    }
    let mut row = vec![serde_json::json!({"text": tx.read, "callback_data": data})];
    if has_talk {
        row.push(talk_key(tool_id, tx));
    }
    Some(serde_json::json!({"inline_keyboard": [row]}))
}

pub(crate) fn talk_key(tool_id: &str, tx: &Texts) -> Value {
    serde_json::json!({"text": tx.talk, "callback_data": format!("{TALK_PREFIX}{tool_id}")})
}

fn plain_html(s: &str, b: &mut Budget) -> String {
    let s = s.trim();
    if s.is_empty() {
        return String::new();
    }
    esc(&b.take(s))
}

fn code_html(s: &str, b: &mut Budget) -> String {
    let s = s.trim();
    if s.is_empty() {
        return String::new();
    }
    let cut = b.take(s);
    code_lines(&cut.split('\n').collect::<Vec<_>>())
}

/// 여러 줄 코드를 줄마다 `<code>` 로 감싼다. 접힌 문단 안의 `<pre>` 는 상자를 끊으므로 쓰지
/// 않는다 (FR-TGB-52b). 빈 줄은 그대로 둔다.
fn code_lines(lines: &[&str]) -> String {
    lines
        .iter()
        .map(|l| {
            if l.trim().is_empty() {
                String::new()
            } else {
                format!("<code>{}</code>", esc(l))
            }
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// 권한 요청의 도구 입력 요약. 원문이 없으면 detail 이다.
pub(crate) fn perm_summary(input: &[u8], detail: &str) -> String {
    if input.is_empty() {
        return detail.to_owned();
    }
    let Ok(m) = json::unmarshal::<Option<BTreeMap<String, Value>>>(input) else {
        return detail.to_owned();
    };
    let m = m.unwrap_or_default();
    for k in [
        "command",
        "file_path",
        "notebook_path",
        "path",
        "url",
        "pattern",
    ] {
        if let Some(Value::String(v)) = m.get(k)
            && !v.is_empty()
        {
            return v.clone();
        }
    }
    String::from_utf8_lossy(input).into_owned()
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct QOption {
    label: String,
    description: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Question {
    question: String,
    header: String,
    options: Vec<QOption>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct Questions {
    questions: Vec<Question>,
}

/// AskUserQuestion 의 질문과 선택지. 읽지 못하면 빈 글이다 (FR-TGB-52). 줄 나눔도 b 에서 센다.
pub(crate) fn question_html(input: &[u8], b: &mut Budget) -> String {
    let Ok(Some(qs)) = json::unmarshal::<Option<Questions>>(input) else {
        return String::new();
    };
    let mut sb = String::new();
    for (i, q) in qs.questions.iter().enumerate() {
        if i > 0 && !b.put(&mut sb, "\n\n") {
            break;
        }
        let mut title = q.question.clone();
        if !q.header.is_empty() {
            title = format!("[{}] {title}", q.header);
        }
        sb.push_str("<b>");
        sb.push_str(&esc(&b.take(&title)));
        sb.push_str("</b>");
        for (j, o) in q.options.iter().enumerate() {
            if !b.put(&mut sb, "\n") {
                break;
            }
            let mut line = format!("{}. {}", j + 1, o.label);
            if !o.description.is_empty() {
                line.push_str(" — ");
                line.push_str(&o.description);
            }
            sb.push_str(&esc(&b.take(&line)));
        }
    }
    sb
}

// Go RE2 의 `\s` 는 [\t\n\f\r ] 다.
static RE_HEADING: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^#{1,6}[\t\n\x0C\r ]+(.*)$").expect("상수 정규식"));
static RE_BULLET: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^([\t\n\x0C\r ]*)[-*+][\t\n\x0C\r ]+(.*)$").expect("상수 정규식")
});
static RE_RULE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[\t\n\x0C\r ]*(-{3,}|\*{3,}|_{3,})[\t\n\x0C\r ]*$").expect("상수 정규식")
});
static RE_TABLE_SP: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^[\t\n\x0C\r ]*\|?[\t\n\x0C\r :|-]+\|?[\t\n\x0C\r ]*$").expect("상수 정규식")
});

/// Markdown 을 Telegram HTML 로 옮긴다 (FR-TGB-52a). 코드 블록은 줄마다 `<code>` 다 — 접힌 문단 안에 든다.
pub(crate) fn md_to_html(md: &str) -> String {
    md_html(md, false)
}

/// 채팅 글의 Markdown 을 Telegram HTML 로 옮긴다 (ISSUE_TREE_CHAT_SRS FR-TGT-7). 코드 블록은 `<pre>` 다.
pub(crate) fn chat_md_html(md: &str) -> String {
    md_html(md, true)
}

static RE_FENCE_LANG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^[A-Za-z0-9_+-]+$").expect("상수 정규식"));

/// 코드 블록 하나. pre 면 `<pre>`(언어가 있으면 `<code class="language-…">`)이고, 아니면 줄마다 `<code>` 다.
fn fence_html(lines: &[&str], lang: &str, pre: bool) -> String {
    if !pre {
        return code_lines(lines);
    }
    let body = esc(&lines.join("\n"));
    if RE_FENCE_LANG.is_match(lang) {
        return format!("<pre><code class=\"language-{lang}\">{body}</code></pre>");
    }
    format!("<pre>{body}</pre>")
}

fn md_html(md: &str, pre: bool) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut fence: Vec<&str> = Vec::new();
    let mut lang = "";
    let (mut in_fence, mut in_table) = (false, false);
    let mut quote: Vec<String> = Vec::new();
    for line in md.split('\n') {
        if pre
            && !in_fence
            && let Some(rest) = quoted(line)
        {
            quote.push(md_line(rest));
            in_table = false;
            continue;
        }
        close_quote(&mut out, &mut quote);
        if let Some(rest) = line.trim().strip_prefix("```") {
            if in_fence {
                out.push(fence_html(&fence, lang, pre));
                fence.clear();
            } else {
                lang = rest.trim();
            }
            in_fence = !in_fence;
            continue;
        }
        if in_fence {
            fence.push(line);
            continue;
        }
        let trimmed = line.trim();
        let is_row = trimmed.starts_with('|');
        if is_row && RE_TABLE_SP.is_match(trimmed) {
        } else if is_row {
            let cells = table_cells(trimmed).join(CELL_SEP);
            if in_table {
                out.push(format!("• {cells}"));
            } else {
                out.push(format!("<b>{cells}</b>"));
            }
        } else if RE_RULE.is_match(line) {
        } else {
            out.push(md_line(line));
        }
        in_table = is_row;
    }
    if in_fence {
        out.push(fence_html(&fence, lang, pre));
    }
    close_quote(&mut out, &mut quote);
    squeeze_blank(&out)
}

fn quoted(line: &str) -> Option<&str> {
    let rest = line.trim_start_matches(' ').strip_prefix('>')?;
    Some(rest.strip_prefix(' ').unwrap_or(rest))
}

fn close_quote(out: &mut Vec<String>, quote: &mut Vec<String>) {
    let body = squeeze_blank(quote);
    quote.clear();
    if !body.is_empty() {
        out.push(format!("<blockquote>{body}</blockquote>"));
    }
}

fn table_cells(row: &str) -> Vec<String> {
    row.trim_matches('|')
        .split('|')
        .map(|p| inline_html(p.trim()))
        .collect()
}

fn md_line(line: &str) -> String {
    if let Some(m) = RE_HEADING.captures(line) {
        return format!("<b>{}</b>", inline_html(&m[1]));
    }
    if let Some(m) = RE_BULLET.captures(line) {
        return format!("{}• {}", &m[1], inline_html(&m[2]));
    }
    if let Some(rest) = quoted(line) {
        return inline_html(rest);
    }
    inline_html(line)
}

/// 이어진 빈 줄을 하나로 줄이고 앞뒤 빈 줄을 걷는다.
fn squeeze_blank(lines: &[String]) -> String {
    let mut out: Vec<&str> = Vec::new();
    for l in lines {
        let blank = l.trim().is_empty();
        if blank && out.last().is_none_or(|p| p.is_empty()) {
            continue;
        }
        out.push(if blank { "" } else { l });
    }
    while out.last() == Some(&"") {
        out.pop();
    }
    out.join("\n")
}

#[cfg(test)]
pub(crate) mod tests;
