//! Go `bridge_test.go`(Markdown·위치)·`render_limit_test.go`(자르기) 의 렌더 검사.

use super::*;
use crate::texts::KO;

pub(crate) fn check_tags(text: &str) {
    let allowed = [
        "<b>",
        "</b>",
        "<i>",
        "</i>",
        "<s>",
        "</s>",
        "</a>",
        "<code>",
        "</code>",
        "<blockquote expandable>",
        "</blockquote>",
    ];
    for m in RE_HTML_TAG.find_iter(text) {
        assert!(
            allowed.contains(&m.as_str()) || m.as_str().starts_with("<a href=\"http"),
            "허용 목록 밖의 태그 {}: {text}",
            m.as_str()
        );
    }
    assert_eq!(text.matches("<blockquote").count(), 1, "{text}");
    assert_eq!(text.matches("</blockquote>").count(), 1, "{text}");
    assert!(text.ends_with("</blockquote>"), "{text}");
}

#[test]
fn location_lines_shape() {
    let l = Location {
        device: "d".into(),
        window: "w".into(),
        tab: "t".into(),
    };
    assert_eq!(
        location_lines(&l),
        "<code>Server :</code> <b>d</b>\n<code>Window :</code> <b>w</b>\n<code>Tab    :</code> <b>t</b>"
    );
    let l = Location {
        device: "<d>".into(),
        window: String::new(),
        tab: "t&".into(),
    };
    assert_eq!(
        location_lines(&l),
        "<code>Server :</code> <b>&lt;d&gt;</b>\n<code>Tab    :</code> <b>t&amp;</b>"
    );
}

#[test]
fn markdown_to_html() {
    let cases = [
        ("제목", "## 바뀐 <것>", "<b>바뀐 &lt;것&gt;</b>"),
        ("목록", "- 하나\n  * 둘", "• 하나\n  • 둘"),
        (
            "굵게·코드",
            "**굵게** 와 `a**b**` & c",
            "<b>굵게</b> 와 <code>a**b**</code> &amp; c",
        ),
        (
            "울타리",
            "앞\n```go\nx := 1 < 2\n\n  y()\n```\n뒤",
            "앞\n<code>x := 1 &lt; 2</code>\n\n<code>  y()</code>\n뒤",
        ),
        ("닫히지 않은 울타리", "```\nfoo", "<code>foo</code>"),
        (
            "표",
            "| 이름 | 값 |\n|---|:--:|\n| a | **b** |",
            "<b>이름 · 값</b>\n• a · <b>b</b>",
        ),
        ("인용", "> 주의", "주의"),
        ("가로줄·빈 줄", "a\n---\n\n\n\nb", "a\n\nb"),
        ("홀수 백틱", "a `b", "a `b"),
        ("따옴표", "it's \"q\"", "it&#39;s &#34;q&#34;"),
    ];
    for (name, input, want) in cases {
        let got = md_to_html(input);
        assert_eq!(got, want, "{name}");
        let loc = Location {
            device: "d".into(),
            window: String::new(),
            tab: "t".into(),
        };
        check_tags(&alarm_text(
            &AlarmKind::new(Kind::Done),
            &loc,
            "",
            &got,
            &KO,
        ));
    }
}

#[test]
fn inline_marks_to_html() {
    let cases = [
        ("*기울임* 과 _밑줄_", "<i>기울임</i> 과 <i>밑줄</i>"),
        ("~~지움~~ 끝", "<s>지움</s> 끝"),
        ("*강조*는 된다", "<i>강조</i>는 된다"),
        ("snake_case_name 과 2*3*4", "snake_case_name 과 2*3*4"),
        ("* 별 * 과 a * b * c", "• 별 * 과 a * b * c"),
        ("***둘***", "<b><i>둘</i></b>"),
        ("**굵게 *안* 끝**", "<b>굵게 <i>안</i> 끝</b>"),
        ("**닫히지 *않음", "**닫히지 *않음"),
        (
            "`*코드*` *a `b*c` d*",
            "<code>*코드*</code> <i>a <code>b*c</code> d</i>",
        ),
        (
            "[문서](https://a.b/c_d_e?x=1&y=\"2\")",
            "<a href=\"https://a.b/c_d_e?x=1&amp;y=&#34;2&#34;\">문서</a>",
        ),
        (
            "[**굵은** 링크](HTTP://a.b)",
            "<a href=\"HTTP://a.b\"><b>굵은</b> 링크</a>",
        ),
        (
            "[위키](https://a.b/x_(y)) 끝",
            "<a href=\"https://a.b/x_(y)\">위키</a> 끝",
        ),
        ("[위험](javascript:alert(1))", "[위험](javascript:alert(1))"),
        ("[앱](tg://user?id=1)", "[앱](tg://user?id=1)"),
        ("[파일](/etc/passwd) [x]", "[파일](/etc/passwd) [x]"),
        ("[](https://a.b)", "[](https://a.b)"),
        ("https://a.b/_x_/*y* 끝", "https://a.b/_x_/*y* 끝"),
        ("*<b>*", "<i>&lt;b&gt;</i>"),
    ];
    for (input, want) in cases {
        assert_eq!(md_to_html(input), want, "{input}");
        assert_eq!(chat_md_html(input), want, "{input}");
        check_nesting(want);
    }
}

fn check_nesting(html: &str) {
    let mut open: Vec<String> = Vec::new();
    for m in RE_HTML_TAG.find_iter(html) {
        let t = m.as_str().trim_matches(['<', '>']);
        match t.strip_prefix('/') {
            Some(name) => assert_eq!(open.pop().as_deref(), Some(name), "{html}"),
            None => open.push(t.split(' ').next().unwrap().to_owned()),
        }
    }
    assert!(open.is_empty(), "{html}");
}

#[test]
fn marks_never_cross() {
    let marks = [
        "*",
        "**",
        "_",
        "~~",
        "`",
        "[",
        "](https://a.b)",
        "a",
        " ",
        "가",
    ];
    for seed in 0..20_000_usize {
        let mut n = seed;
        let mut s = String::new();
        for _ in 0..8 {
            s.push_str(marks[n % marks.len()]);
            n = n / marks.len() + seed * 7;
        }
        check_nesting(&chat_md_html(&s));
    }
}

#[test]
fn chat_quote_is_a_block() {
    assert_eq!(
        chat_md_html("앞\n> 하나 *둘*\n> 셋\n뒤\n> 끝"),
        "앞\n<blockquote>하나 <i>둘</i>\n셋</blockquote>\n뒤\n<blockquote>끝</blockquote>"
    );
    assert_eq!(md_to_html("> 하나\n> 둘"), "하나\n둘");
    assert_eq!(chat_md_html(">"), "");
}

#[test]
fn first_sentence_rules() {
    let long = "가".repeat(200);
    let cases = [
        (Body::None, String::new()),
        (Body::Plain("  \n".into()), String::new()),
        (Body::Reply("## 고친 것\n본문".into()), "고친 것".to_owned()),
        (
            Body::Reply("**모두** [고쳤습니다](https://a.b). 다음은 배포입니다.".into()),
            "모두 고쳤습니다.".to_owned(),
        ),
        (
            Body::Reply("```\nv1.2 를 냈다! 끝\n```".into()),
            "v1.2 를 냈다!".to_owned(),
        ),
        (
            Body::Reply("- 1. 첫째 일. 둘째".into()),
            "1. 첫째 일.".to_owned(),
        ),
        (Body::Reply(long.clone()), format!("{}…", "가".repeat(120))),
        (Body::Reply("가".repeat(120)), "가".repeat(120)),
        (
            Body::Code("git push --force\norigin".into()),
            "git push --force".to_owned(),
        ),
        (
            Body::Question(
                br#"{"questions":[{"question":"A? B","header":"H","options":[{"label":"x"}]}]}"#
                    .to_vec(),
            ),
            "[H] A?".to_owned(),
        ),
        (Body::Question(b"broken".to_vec()), String::new()),
    ];
    for (body, want) in cases {
        assert_eq!(first_sentence(&body, &KO), want, "{body:?}");
    }
}

#[test]
fn alarm_shows_place_and_first_sentence() {
    let k = AlarmKind::new(Kind::Done);
    let mut loc = Location {
        device: "mac".into(),
        window: "창 <1>".into(),
        tab: "탭".into(),
    };
    let body = Body::Reply("끝 <b>. 다음".into());
    let text = fit_alarm(&k, &loc, &body, &KO);
    check_tags(&text);
    assert!(
        text.starts_with(
            "✅ <b>완료</b>\n창 &lt;1&gt; › 탭\n끝 &lt;b&gt;.\n<blockquote expandable>"
        ),
        "{text}"
    );
    assert!(text.ends_with("끝 &lt;b&gt;. 다음</blockquote>"), "{text}");
    loc.window.clear();
    let text = fit_alarm(&k, &loc, &Body::None, &KO);
    assert!(
        text.starts_with("✅ <b>완료</b>\n탭\n<blockquote expandable>"),
        "{text}"
    );
}

#[test]
fn cut_units_cases() {
    let cases = [
        ("안", "가나", 2, "가나".to_owned()),
        ("넘침", "가나다", 2, format!("가나{}", KO.cut_mark)),
        ("이모지 경계", "😀😀😀", 4, format!("😀😀{}", KO.cut_mark)),
        ("이모지 반쪽", "😀😀", 3, format!("😀{}", KO.cut_mark)),
        ("0", "a", 0, KO.cut_mark.to_owned()),
        ("빈 글", "", 0, String::new()),
    ];
    for (name, input, limit, want) in cases {
        assert_eq!(cut_units(input, limit, &KO), want, "{name}");
    }
}

#[test]
fn question_html_budget() {
    let input = r#"{"questions":[{"question":"가나","options":[{"label":"a"},{"label":"b"}]},{"question":"다"}]}"#.as_bytes();
    assert_eq!(
        question_html(input, &mut Budget::new(CONTENT_MAX, &KO)),
        "<b>가나</b>\n1. a\n2. b\n\n<b>다</b>"
    );
    // 가나(2) + \n(1) + "1. a"(4) = 7, 다음 \n 에서 넘친다.
    assert_eq!(
        question_html(input, &mut Budget::new(7, &KO)),
        format!("<b>가나</b>\n1. a{}", KO.cut_mark)
    );
    assert_eq!(question_html(b"", &mut Budget::new(10, &KO)), "");
    assert_eq!(question_html(b"null", &mut Budget::new(10, &KO)), "");
}

#[test]
fn perm_summary_rules() {
    assert_eq!(perm_summary(br#"{"command":"ls"}"#, "d"), "ls");
    assert_eq!(perm_summary(br#"{"path":"","url":"u"}"#, "d"), "u");
    assert_eq!(perm_summary(br#"{"x":1}"#, "d"), r#"{"x":1}"#);
    assert_eq!(perm_summary(b"", "d"), "d");
    assert_eq!(perm_summary(b"[1]", "d"), "d");
    assert_eq!(perm_summary(b"null", "d"), "null");
}

#[test]
fn plain_text_unescapes_once() {
    assert_eq!(plain_text("<b>a &amp;lt; b</b> &#39;&#34;"), "a &lt; b '\"");
    assert_eq!(esc("<>&'\""), "&lt;&gt;&amp;&#39;&#34;");
}
