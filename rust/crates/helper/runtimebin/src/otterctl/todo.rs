use otter_shared_apipath as apipath;
use serde_json::{Map, Value, json};

use crate::argparse::{ArgSpec, is_help_arg};
use crate::ctx::{Ctx, Env, errf, outf};
use crate::helptext::OTTERCTL_TODO_HELP;
use crate::http::{HttpOut, base_url, http_get, http_post_json, raw_refusal, self_tool_id};
use crate::otterctl::whoami::query_escape;

const STATUS_OK: u16 = 200;
const VALS: &[&str] = &[
    "--at",
    "--to",
    "--rev",
    "--title",
    "--memo",
    "--state",
    "--reason",
    "--assignee",
    "--result",
    "--after",
    "--before",
];
const PATCH: &[&str] = &[
    "title", "memo", "state", "reason", "assignee", "result", "after",
];

pub(crate) type Args = Map<String, Value>;

pub(crate) fn tool_op(name: &str) -> Option<&'static str> {
    Some(match name {
        "todo_list" => "list",
        "todo_add" => "add",
        "todo_edit" => "edit",
        "todo_move" => "move",
        "todo_remove" => "remove",
        _ => return None,
    })
}

pub(crate) fn other_tab(a: &Args, me: &str) -> bool {
    a.get("tab")
        .is_some_and(|t| !t.is_null() && t.as_str().is_none_or(|t| !t.is_empty() && t != me))
}

fn missing(op: &str, a: &Args) -> Option<&'static str> {
    let has_text = |k: &str| {
        a.get(k)
            .and_then(Value::as_str)
            .is_some_and(|s| !s.is_empty())
    };
    if op == "add" && !has_text("title") {
        return Some("title");
    }
    if matches!(op, "edit" | "move" | "remove") && !has_text("item") {
        return Some("item");
    }
    if matches!(op, "edit" | "remove") && !a.get("rev").is_some_and(Value::is_u64) {
        return Some("rev");
    }
    None
}

pub(crate) fn call(env: &Env, op: &str, a: &Args) -> HttpOut {
    if let Some(k) = missing(op, a) {
        return HttpOut::failed(format!("todo {op}: {k} 가 필요하다"));
    }
    let me = self_tool_id(env);
    let tab = a
        .get("tab")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .unwrap_or(&me);
    if tab.is_empty() {
        return HttpOut::failed("어느 탭의 Todo 인지 알 수 없다".to_owned());
    }
    let base = base_url(env);
    if op == "list" {
        return http_get(&format!(
            "{base}{}?id={}",
            apipath::TODOS,
            query_escape(tab)
        ));
    }
    let mut body = Map::new();
    body.insert("id".to_owned(), json!(tab));
    body.insert("from".to_owned(), json!(me));
    body.insert("op".to_owned(), json!(op));
    let keys: &[&str] = match op {
        "add" => &["title", "memo", "after", "before"],
        "move" => &["item", "before"],
        _ => &["item", "rev"],
    };
    for k in keys {
        if let Some(v) = a.get(*k) {
            body.insert((*k).to_owned(), v.clone());
        }
    }
    if op == "edit" {
        let patch: Args = PATCH
            .iter()
            .filter_map(|k| a.get(*k).map(|v| ((*k).to_owned(), v.clone())))
            .collect();
        body.insert("patch".to_owned(), Value::Object(patch));
    }
    http_post_json(
        &format!("{base}{}", apipath::TODOS_CHANGE),
        &Value::Object(body),
    )
}

fn hand_over(env: &Env, a: &Args) -> HttpOut {
    http_post_json(
        &format!("{}{}", base_url(env), apipath::TODOS_HAND_OVER),
        &json!({"from": self_tool_id(env), "to": a.get("to")}),
    )
}

fn auto(env: &Env, a: &Args, on: bool) -> HttpOut {
    let me = self_tool_id(env);
    let tab = a.get("tab").and_then(Value::as_str).unwrap_or(&me);
    http_post_json(
        &format!("{}{}", base_url(env), apipath::TODOS_AUTO),
        &json!({"id": tab, "from": me, "on": on}),
    )
}

fn set(a: &mut Args, flag: &str, v: &str) -> Result<(), String> {
    let value = match flag {
        "--rev" => json!(
            v.parse::<u64>()
                .map_err(|_| format!("--rev 는 숫자다: {v}"))?
        ),
        "--after" => json!(
            v.split(',')
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
        ),
        _ => json!(v),
    };
    let key = if flag == "--at" {
        "tab"
    } else {
        flag.trim_start_matches('-')
    };
    a.insert(key.to_owned(), value);
    Ok(())
}

pub(crate) fn run_otterctl_todo(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    if args.iter().any(|a| is_help_arg(a)) {
        outf!(ctx, "{OTTERCTL_TODO_HELP}");
        return 0;
    }
    let (op, rest) = match args.split_first() {
        Some((first, rest)) if !first.starts_with('-') => (first.as_str(), rest),
        _ => ("list", args),
    };
    if !matches!(
        op,
        "list" | "add" | "edit" | "move" | "remove" | "hand-over" | "auto"
    ) {
        errf!(ctx, "todo: 모르는 명령: {op}\n{OTTERCTL_TODO_HELP}");
        return 2;
    }
    let mut a = Args::new();
    let mut pos = Vec::new();
    let spec = ArgSpec {
        help: OTTERCTL_TODO_HELP,
        vals: VALS,
        rest: true,
        ..ArgSpec::default()
    };
    if let Some(code) = spec.run(ctx, "todo", rest, &mut pos, &mut |k, v| {
        set(&mut a, k, v.unwrap_or_default())
    }) {
        return code;
    }
    if !pos.is_empty() {
        let key = if op == "add" { "title" } else { "item" };
        a.insert(key.to_owned(), json!(pos.join(" ")));
    }
    if let Some(k) = missing(op, &a) {
        errf!(ctx, "todo {op}: {k} 가 필요하다\n");
        return 2;
    }
    let me = self_tool_id(ctx.env);
    if me.is_empty() && !a.contains_key("tab") {
        errf!(ctx, "todo: otterminal 탭 밖이면 --at <uuid> 가 필요하다\n");
        return 2;
    }
    let r = if op == "hand-over" {
        if !a.contains_key("to") {
            errf!(ctx, "todo hand-over: --to 가 필요하다\n");
            return 2;
        }
        hand_over(ctx.env, &a)
    } else if op == "auto" {
        let on = match pos.join(" ").as_str() {
            "on" => true,
            "off" => false,
            _ => {
                errf!(ctx, "todo auto: on 이나 off 가 필요하다\n");
                return 2;
            }
        };
        auto(ctx.env, &a, on)
    } else {
        call(ctx.env, op, &a)
    };
    if let Some(e) = &r.err {
        errf!(ctx, "otterctl: {e}\n");
        return 1;
    }
    if r.status != STATUS_OK {
        raw_refusal(ctx.err, r.status, &r.body);
        return 1;
    }
    let _ = ctx.out.write_all(r.body.trim_ascii_end());
    outf!(ctx, "\n");
    0
}
