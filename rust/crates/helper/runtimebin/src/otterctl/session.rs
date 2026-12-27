use otter_gocompat::json;
use otter_shared_apipath as apipath;
use serde::Deserialize;
use serde_json::{Map, Value};

use crate::argparse::{ArgSpec, is_help_arg};
use crate::ctx::{Ctx, errf, outf};
use crate::helptext::OTTERCTL_SESSION_HELP;
use crate::http::{base_url, http_post_json};
use crate::otterctl::status::write_raw_json;
use crate::otterctl::todo::fetched;

const RESUMED: &str = "resumed";

#[derive(Default)]
struct Flags {
    at: String,
    all: bool,
    force: bool,
    json: bool,
}

#[derive(Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct Resumed {
    tool_id: String,
    outcome: String,
    reason: String,
    needs_force: bool,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Answer {
    results: Vec<Resumed>,
}

pub(crate) fn run_otterctl_session(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    if args.iter().any(|a| is_help_arg(a)) {
        outf!(ctx, "{OTTERCTL_SESSION_HELP}");
        return 0;
    }
    let Some((sub, rest)) = args.split_first() else {
        errf!(ctx, "{OTTERCTL_SESSION_HELP}");
        return 2;
    };
    if sub != "resume" {
        errf!(ctx, "session: 모르는 명령: {sub}\n{OTTERCTL_SESSION_HELP}");
        return 2;
    }
    let mut f = Flags::default();
    let spec = ArgSpec {
        help: OTTERCTL_SESSION_HELP,
        vals: &["--at"],
        bools: &["--all", "--force", "--json"],
        ..ArgSpec::default()
    };
    let parsed = spec.run(ctx, "session resume", rest, &mut Vec::new(), &mut |k, v| {
        match k {
            "--at" => f.at = v.unwrap_or_default().to_owned(),
            "--all" => f.all = true,
            "--force" => f.force = true,
            _ => f.json = true,
        }
        Ok(())
    });
    if let Some(code) = parsed {
        return code;
    }
    resume(ctx, &f)
}

fn resume(ctx: &mut Ctx<'_>, f: &Flags) -> i32 {
    if f.all != f.at.is_empty() {
        errf!(
            ctx,
            "session resume: --at <uuid> 와 --all 가운데 하나가 필요하다\n"
        );
        return 2;
    }
    if f.all && f.force {
        errf!(
            ctx,
            "session resume: --force 는 --at 과 함께일 때만 받는다\n"
        );
        return 2;
    }
    let mut body = Map::new();
    if f.all {
        body.insert("all".into(), Value::Bool(true));
    } else {
        body.insert("id".into(), Value::from(f.at.as_str()));
    }
    if f.force {
        body.insert("force".into(), Value::Bool(true));
    }
    let url = format!("{}{}", base_url(ctx.env), apipath::TOOLS_SESSION_RESUME);
    let Ok(raw) = fetched(ctx, http_post_json(&url, &Value::Object(body))) else {
        return 2;
    };
    let got: Answer = match json::unmarshal(&raw) {
        Ok(v) => v,
        Err(e) => {
            errf!(
                ctx,
                "otterctl: session resume 응답을 읽지 못했습니다: {e}\n"
            );
            return 1;
        }
    };
    if f.json {
        write_raw_json(ctx, &raw);
    } else if got.results.is_empty() {
        outf!(ctx, "(끊긴 세션 없음)\n");
    }
    for r in &got.results {
        if r.needs_force {
            errf!(
                ctx,
                "session resume: {} — 셸에 에이전트가 없는지 판정하지 못했다. 화면을 확인했으면 --force 로 다시 부른다\n",
                r.tool_id
            );
        }
        if f.json {
            continue;
        }
        outf!(ctx, "{}  {}", r.tool_id, r.outcome);
        if !r.reason.is_empty() {
            outf!(ctx, "  {}", r.reason);
        }
        outf!(ctx, "\n");
    }
    i32::from(!got.results.iter().any(|r| r.outcome == RESUMED))
}
