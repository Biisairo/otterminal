use std::path::PathBuf;

use otter_gocompat::json;
use otter_shared_activity as activity;
use otter_shared_agentadapter::{self as agentadapter, CLAUDE_ID};
use otter_shared_apipath as apipath;
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::argparse::{ArgSpec, is_help_arg};
use crate::ctx::{Ctx, Env, errf, outf};
use crate::helptext::OTTERCTL_TODO_HELP;
use crate::http::{
    HttpOut, base_url, http_get, http_get_within, http_post_json, print_refusal, self_tool_id,
};
use crate::otterctl::post::otterctl_post_capture;
use crate::otterctl::status::wait_budget;
use crate::otterctl::whoami::query_escape;

const STATUS_OK: u16 = 200;
const STALE_ITEM: &str = "stale_item";
const STATES: &[&str] = &["todo", "doing", "blocked", "done"];
const WAITS: &[&str] = &["user", "other"];
const TAB_NAME_MAX: usize = 30;
const READY_WAIT_MS: i64 = 60_000;
const PROMPTED_WAIT_MS: i64 = 15_000;
const VALS: &[&str] = &[
    "--at",
    "--to",
    "--rev",
    "--title",
    "--memo",
    "--state",
    "--reason",
    "--wait",
    "--assignee",
    "--result",
    "--after",
    "--before",
    "--cwd",
    "--agent",
];
const PATCH: &[&str] = &[
    "title", "memo", "state", "reason", "wait", "assignee", "result", "after",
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
    if matches!(op, "edit" | "move" | "remove" | "delegate") && !has_text("item") {
        return Some("item");
    }
    if matches!(op, "edit" | "remove" | "delegate") && !a.get("rev").is_some_and(Value::is_u64) {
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

#[derive(Default, Deserialize)]
#[serde(default)]
struct Linked {
    prompt: String,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Opened {
    #[serde(rename = "newTabs")]
    new_tabs: Vec<Tab>,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Tab {
    uuid: String,
    #[serde(rename = "toolId")]
    tool_id: String,
}

pub(crate) fn fetched(ctx: &mut Ctx<'_>, r: HttpOut) -> Result<Vec<u8>, i32> {
    if let Some(e) = &r.err {
        errf!(ctx, "otterctl: {e}\n");
        return Err(1);
    }
    if r.status != STATUS_OK {
        if is_stale(&r.body) {
            let _ = ctx.err.write_all(r.body.trim_ascii_end());
            errf!(ctx, "\n");
        } else {
            print_refusal(ctx.err, "otterctl", r.status, &r.body);
        }
        return Err(1);
    }
    Ok(r.body)
}

fn is_stale(body: &[u8]) -> bool {
    json::unmarshal::<Value>(body).is_ok_and(|v| v["error"] == STALE_ITEM)
}

fn close_opened(ctx: &mut Ctx<'_>, tab: &str) {
    let args = json!({"location": tab, "force": true});
    let _ = otterctl_post_capture(ctx, "closeTab", args, false);
}

fn title_of(list: &[u8], item: &str) -> Option<String> {
    let v: Value = json::unmarshal(list).ok()?;
    let found = v["items"].as_array()?.iter().find(|i| i["id"] == item)?;
    found["title"].as_str().map(str::to_owned)
}

fn open_worker_tab(ctx: &mut Ctx<'_>, me: &str, title: &str) -> Result<Tab, i32> {
    let base = base_url(ctx.env);
    let id = query_escape(me);
    let who = fetched(
        ctx,
        http_get(&format!("{base}{}?toolId={id}", apipath::WHOAMI)),
    )?;
    let here: Tab = json::unmarshal(&who).unwrap_or_default();
    if here.uuid.is_empty() {
        errf!(ctx, "todo delegate: 이 탭의 자리를 알 수 없다\n");
        return Err(1);
    }
    let name: String = title.chars().take(TAB_NAME_MAX).collect();
    let args = json!({"location": here.uuid, "name": name, "keepFocus": true});
    let (code, resp) = otterctl_post_capture(ctx, "newTab", args, false);
    if code != 0 {
        return Err(code);
    }
    let got: Opened = json::unmarshal(&resp).unwrap_or_default();
    match got.new_tabs.into_iter().next() {
        Some(t) if !t.tool_id.is_empty() => Ok(t),
        _ => {
            errf!(ctx, "todo delegate: 새 탭을 열지 못했다\n");
            Err(1)
        }
    }
}

fn delegate(ctx: &mut Ctx<'_>, a: &Args) -> i32 {
    if a.contains_key("tab") {
        errf!(
            ctx,
            "todo delegate: 자기 목록의 항목만 맡긴다. --at 을 받지 않는다\n"
        );
        return 2;
    }
    let named = a.get("agent").and_then(Value::as_str);
    let agent = match agentadapter::get(named.unwrap_or(CLAUDE_ID)) {
        Ok(agent) => agent,
        Err(e) => {
            errf!(ctx, "todo delegate: {e}\n");
            return 2;
        }
    };
    let me = self_tool_id(ctx.env);
    let item = a.get("item").and_then(Value::as_str).unwrap_or_default();
    let given = a.get("cwd").and_then(Value::as_str).map(PathBuf::from);
    let dir = given
        .map_or_else(std::env::current_dir, std::path::absolute)
        .ok()
        .filter(|d| d.is_dir());
    let Some(dir) = dir else {
        errf!(ctx, "todo delegate: 폴더가 없다\n");
        return 2;
    };
    let Some(dir) = dir.to_str().filter(|d| !d.contains(char::is_control)) else {
        errf!(
            ctx,
            "todo delegate: 폴더 경로에 제어 문자나 읽을 수 없는 글자가 있다\n"
        );
        return 2;
    };
    let base = base_url(ctx.env);
    let url = format!("{base}{}?id={}", apipath::TODOS, query_escape(&me));
    let list = match fetched(ctx, http_get(&url)) {
        Ok(b) => b,
        Err(code) => return code,
    };
    let Some(title) = title_of(&list, item) else {
        errf!(ctx, "todo delegate: 그런 항목이 없다: {item}\n");
        return 1;
    };
    let tab = match open_worker_tab(ctx, &me, &title) {
        Ok(t) => t,
        Err(code) => return code,
    };
    let body = json!({"id": me, "from": me, "item": item, "rev": a.get("rev"), "to": tab.tool_id,
        "agent": agent.id});
    let linked = http_post_json(&format!("{base}{}", apipath::TODOS_DELEGATE), &body);
    let linked = match fetched(ctx, linked) {
        Ok(b) => b,
        Err(code) => {
            close_opened(ctx, &tab.uuid);
            return code;
        }
    };
    let shell = otter_shared_platform::current().shell;
    let prompt = json::unmarshal::<Linked>(&linked)
        .unwrap_or_default()
        .prompt;
    let mut start = agent.launch.join(" ");
    if !prompt.is_empty() {
        start = format!("{start} {}", shell.quote(&prompt));
    }
    for line in [format!("cd {}", shell.quote(dir)), start] {
        let typed = json!({"id": tab.tool_id, "text": line, "execute": true});
        let r = http_post_json(&format!("{base}{}", apipath::TOOLS_INPUT), &typed);
        if let Err(code) = fetched(ctx, r) {
            close_opened(ctx, &tab.uuid);
            return code;
        }
    }
    let wait_ms = if prompt.is_empty() {
        READY_WAIT_MS
    } else {
        PROMPTED_WAIT_MS
    };
    let wait = format!(
        "{base}{}?id={}&for=ready&timeoutMs={wait_ms}",
        apipath::TOOLS_ACTIVITY_WAIT,
        query_escape(&tab.tool_id)
    );
    let ready = http_get_within(&wait, wait_budget(wait_ms));
    let status = json::unmarshal::<Value>(&ready.body).unwrap_or_default();
    let is_busy = !prompt.is_empty() && status["state"] == activity::WORKING;
    if status["status"] != "ready" && !is_busy {
        errf!(
            ctx,
            "todo delegate: 맡겼지만 {} 가 아직 준비되지 않았다. 화면을 본다: otterctl read-screen --at {}\n",
            agent.id,
            tab.uuid
        );
    }
    let _ = ctx.out.write_all(linked.trim_ascii_end());
    outf!(ctx, "\n");
    0
}

fn one_of<'v>(flag: &str, v: &'v str, allowed: &[&str]) -> Result<&'v str, String> {
    if allowed.contains(&v) {
        return Ok(v);
    }
    Err(format!(
        "{flag} 는 {} 가운데 하나다: {v}",
        allowed.join("·")
    ))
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
        "--state" => json!(one_of(flag, v, STATES)?),
        "--wait" => json!(one_of(flag, v, WAITS)?),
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
        "list" | "add" | "edit" | "move" | "remove" | "hand-over" | "auto" | "delegate"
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
    if op == "delegate" {
        return delegate(ctx, &a);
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
    let body = match fetched(ctx, r) {
        Ok(b) => b,
        Err(code) => return code,
    };
    let _ = ctx.out.write_all(body.trim_ascii_end());
    outf!(ctx, "\n");
    0
}
