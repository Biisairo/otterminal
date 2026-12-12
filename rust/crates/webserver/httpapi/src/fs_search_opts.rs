use regex::bytes::{Regex, RegexBuilder};

use crate::req::Req;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Glob {
    pub(crate) neg: bool,
    pub(crate) pat: String,
}

#[derive(Debug, Clone, Default)]
pub(crate) struct SearchOpts {
    pub(crate) re: bool,
    pub(crate) case: bool,
    pub(crate) word: bool,
    pub(crate) globs: Vec<Glob>,
}

impl SearchOpts {
    pub(crate) fn from_req(r: &Req) -> Self {
        Self {
            re: r.q("re") == "1",
            case: r.q("case") == "1",
            word: r.q("word") == "1",
            globs: parse_globs(&r.q("glob")),
        }
    }

    pub(crate) fn rg_args(&self) -> Vec<String> {
        let mut a: Vec<String> = Vec::new();
        if !self.re {
            a.push("--fixed-strings".into());
        }
        a.push(
            if self.case {
                "--case-sensitive"
            } else {
                "--ignore-case"
            }
            .into(),
        );
        if self.word {
            a.push("--word-regexp".into());
        }
        for g in &self.globs {
            a.push("--glob".into());
            a.push(if g.neg {
                format!("!{}", g.pat)
            } else {
                g.pat.clone()
            });
        }
        a
    }
}

pub(crate) fn parse_globs(s: &str) -> Vec<Glob> {
    s.split(',')
        .map(str::trim)
        .filter(|p| !p.is_empty())
        .filter_map(|p| {
            let (neg, rest) = match p.strip_prefix('!') {
                Some(r) => (true, r.trim()),
                None => (false, p),
            };
            if rest.is_empty() {
                return None;
            }
            let pat = if rest.starts_with('.') && !rest.contains(['/', '*', '?']) {
                format!("*{rest}")
            } else {
                rest.to_owned()
            };
            Some(Glob { neg, pat })
        })
        .collect()
}

pub(crate) struct Query {
    pub(crate) q: String,
    pub(crate) opts: SearchOpts,
    pub(crate) re: Option<Regex>,
    filters: Vec<(Glob, GlobRe)>,
}

struct GlobRe {
    re: Regex,
    has_slash: bool,
    dir_only: bool,
}

impl Query {
    pub(crate) fn new(q: &str, opts: SearchOpts) -> Result<Self, regex::Error> {
        let re = if opts.re || opts.case || opts.word {
            let base = if opts.re {
                q.to_owned()
            } else {
                regex::escape(q)
            };
            let pat = if opts.word {
                format!(r"\b(?:{base})\b")
            } else {
                base
            };
            Some(
                RegexBuilder::new(&pat)
                    .case_insensitive(!opts.case)
                    .build()?,
            )
        } else {
            None
        };
        let filters = opts
            .globs
            .iter()
            .map(|g| glob_re(&g.pat).map(|r| (g.clone(), r)))
            .collect::<Result<Vec<_>, _>>()?;
        Ok(Self {
            q: q.to_owned(),
            opts,
            re,
            filters,
        })
    }

    pub(crate) fn file_allowed(&self, rel: &str, name: &str) -> bool {
        let mut any_inc = false;
        let mut inc_hit = false;
        for (g, r) in &self.filters {
            if g.neg {
                if r.hits(rel, name, true) {
                    return false;
                }
            } else {
                any_inc = true;
                inc_hit = inc_hit || r.hits(rel, name, false);
            }
        }
        !any_inc || inc_hit
    }
}

impl GlobRe {
    fn hits(&self, rel: &str, name: &str, ancestors: bool) -> bool {
        let dirs: Vec<&str> = rel.match_indices('/').map(|(i, _)| &rel[..i]).collect();
        if !self.has_slash {
            if !self.dir_only && self.re.is_match(name.as_bytes()) {
                return true;
            }
            return (ancestors || self.dir_only)
                && dirs.iter().any(|d| {
                    self.re
                        .is_match(d.rsplit('/').next().unwrap_or(d).as_bytes())
                });
        }
        if !self.dir_only && self.re.is_match(rel.as_bytes()) {
            return true;
        }
        (ancestors || self.dir_only) && dirs.iter().any(|d| self.re.is_match(d.as_bytes()))
    }
}

fn glob_re(pat: &str) -> Result<GlobRe, regex::Error> {
    let dir_only = pat.ends_with('/');
    let body = pat.trim_end_matches('/');
    let has_slash = body.contains('/');
    let body = body.trim_start_matches('/');
    let mut out = String::from("^");
    let mut rest = body;
    while let Some(c) = rest.chars().next() {
        if let Some(r) = rest.strip_prefix("**/") {
            out.push_str("(?:.*/)?");
            rest = r;
        } else if let Some(r) = rest.strip_prefix("**") {
            out.push_str(".*");
            rest = r;
        } else {
            match c {
                '*' => out.push_str("[^/]*"),
                '?' => out.push_str("[^/]"),
                _ => out.push_str(&regex::escape(&c.to_string())),
            }
            rest = &rest[c.len_utf8()..];
        }
    }
    out.push('$');
    Ok(GlobRe {
        re: Regex::new(&out)?,
        has_slash,
        dir_only,
    })
}
