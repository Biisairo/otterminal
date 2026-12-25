use std::io::{BufRead, BufReader, Read, Write};
use std::sync::mpsc::{self, Receiver, Sender};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use otter_gocompat::json;
use otter_shared_agentrec as agentrec;
use otter_shared_apipath as apipath;
use otter_shared_statusline::{self as statusline, Subagent};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::whoami::query_escape;
use crate::argparse::is_help_arg;
use crate::budgets::{HOOK_BUDGET, INBOX_REWAIT_FIRST, INBOX_REWAIT_MAX, PROMPT_WAIT_BUDGET};
use crate::ctx::{Ctx, Env, outf};
use crate::helptext::OTTERCTL_PROMPT_LINK_HELP;
use crate::http::{base_url, http_get_within, http_post_json_within, is_2xx, self_tool_id};
use crate::report::post_report;

const SERVER_ERROR: u16 = 500;

#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
struct Offer {
    id: String,
    text: String,
    #[serde(rename = "asUser")]
    as_user: bool,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    mid: bool,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Waited {
    closed: bool,
    offer: Option<Offer>,
}

#[derive(Serialize)]
#[serde(tag = "t", rename_all = "lowercase")]
enum ToMod {
    Offer(Offer),
    Closed,
}

#[derive(Deserialize)]
#[serde(tag = "t", rename_all = "lowercase")]
enum FromMod {
    Result {
        id: String,
        result: String,
        #[serde(default)]
        reason: String,
    },
    Error {
        reason: String,
    },
    Unanswered {
        room: String,
        id: String,
    },
    Agents,
}

#[derive(Serialize)]
struct AgentsBody<'a> {
    tasks: Vec<Subagent>,
    #[serde(rename = "toolId")]
    tool_id: &'a str,
}

enum Event {
    Server(ToMod),
    StdinClosed,
}

pub(crate) fn run_otterctl_prompt_link(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    if args.iter().any(|a| is_help_arg(a)) {
        outf!(ctx, "{OTTERCTL_PROMPT_LINK_HELP}");
        return 0;
    }
    let tool = self_tool_id(ctx.env);
    if tool.is_empty() {
        return 0;
    }
    serve_link(ctx.env, &tool, std::io::stdin(), ctx.out)
}

pub(crate) fn serve_link(
    env: &Env,
    tool: &str,
    inp: impl Read + Send + 'static,
    out: &mut dyn Write,
) -> i32 {
    let link = link_name();
    let (events, inbox) = mpsc::channel();
    let (results, posts) = mpsc::channel();
    {
        let (env, events) = (env.clone(), events.clone());
        let (tool, link) = (tool.to_owned(), link.clone());
        thread::spawn(move || {
            read_mod(&env, inp, &tool, &link, &results);
            let _ = events.send(Event::StdinClosed);
        });
    }
    {
        let env = env.clone();
        thread::spawn(move || post_results(&env, &posts));
    }
    {
        let (env, tool) = (env.clone(), tool.to_owned());
        thread::spawn(move || wait_offers(&env, &tool, &link, &events));
    }
    while let Ok(Event::Server(m)) = inbox.recv() {
        let Ok(mut line) = json::marshal(&m) else {
            continue;
        };
        line.push(b'\n');
        if out.write_all(&line).and_then(|()| out.flush()).is_err() || matches!(m, ToMod::Closed) {
            break;
        }
    }
    0
}

fn link_name() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    format!("{}-{nanos}", std::process::id())
}

fn read_mod(env: &Env, inp: impl Read, tool: &str, link: &str, results: &Sender<Value>) {
    for line in BufReader::new(inp).lines() {
        let Ok(line) = line else {
            return;
        };
        let body = match json::unmarshal::<FromMod>(line.as_bytes()) {
            Ok(FromMod::Result { id, result, reason }) => {
                json!({"id": tool, "link": link, "offer": id, "result": result, "reason": reason})
            }
            Ok(FromMod::Error { reason }) => json!({"id": tool, "link": link, "error": reason}),
            Ok(FromMod::Unanswered { room, id }) => {
                json!({"id": tool, "link": link, "unanswered": {"room": room, "id": id}})
            }
            Ok(FromMod::Agents) => {
                report_agents(env, tool, line.as_bytes());
                continue;
            }
            Err(_) => continue,
        };
        if results.send(body).is_err() {
            return;
        }
    }
}

fn report_agents(env: &Env, tool_id: &str, line: &[u8]) {
    let Some(tasks) = statusline::subagents_from_input(line) else {
        return;
    };
    let _ = post_report(
        env,
        agentrec::METHOD_SUBAGENTS,
        apipath::TOOLS_SUBAGENTS,
        &AgentsBody { tasks, tool_id },
        HOOK_BUDGET,
    );
}

fn post_results(env: &Env, posts: &Receiver<Value>) {
    for body in posts {
        retry(|| {
            let url = format!("{}{}", base_url(env), apipath::TOOLS_PROMPT_RESULT);
            let r = http_post_json_within(&url, &body, HOOK_BUDGET);
            (r.err.is_none() && r.status < SERVER_ERROR).then_some(())
        });
    }
}

fn wait_offers(env: &Env, tool: &str, link: &str, events: &Sender<Event>) {
    loop {
        let got = retry(|| {
            let url = format!(
                "{}{}?id={}&link={}",
                base_url(env),
                apipath::TOOLS_PROMPT_WAIT,
                query_escape(tool),
                query_escape(link)
            );
            let r = http_get_within(&url, PROMPT_WAIT_BUDGET);
            if r.err.is_some() || !is_2xx(r.status) {
                return None;
            }
            json::unmarshal::<Waited>(&r.body)
                .ok()
                .filter(|w| w.closed || w.offer.is_some())
        });
        let m = got.offer.map_or(ToMod::Closed, ToMod::Offer);
        let last = matches!(m, ToMod::Closed);
        if events.send(Event::Server(m)).is_err() || last {
            return;
        }
    }
}

fn retry<T>(mut once: impl FnMut() -> Option<T>) -> T {
    let mut gap: Duration = INBOX_REWAIT_FIRST;
    loop {
        if let Some(v) = once() {
            return v;
        }
        thread::sleep(gap);
        gap = (gap * 2).min(INBOX_REWAIT_MAX);
    }
}
