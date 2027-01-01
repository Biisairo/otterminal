use otter_gocompat::json as gojson;
use otter_gocompat::strconv::quote;
use otter_shared_apipath as apipath;
use otter_shared_gitaccount::{Account, Book, SOURCE_FOLDER, SOURCE_TAB};
use serde::Deserialize;
use serde_json::{Map, Value, json};

use crate::budgets::ACCOUNT_CALL_BUDGET;
use crate::ctx::{Ctx, errf, outf};
use crate::helptext::OTTERCTL_GIT_ACCOUNT_HELP;
use crate::http::{api_result, base_url, clean, http_get, http_json_within, self_tool_id};
use crate::otterctl::edge::{SubArgs, SubSpec, parse_sub_args};

const NAME: &str = "otterctl git-account";
const DRAFT_FLAGS: &[&str] = &["label", "name", "email", "username", "hosts"];
const ADD_FLAGS: &[&str] = &["label", "name", "email", "username", "hosts", "key"];

type Done = Result<(), i32>;

fn sub_spec(name: &str) -> Option<SubSpec> {
    let spec = |positional, rest, flags, bools, run| SubSpec {
        positional,
        rest,
        flags,
        bools,
        run,
    };
    Some(match name {
        "list" => spec(0, false, &[], &["json"], |c, a| code(list(c, a))),
        "add" => spec(0, false, ADD_FLAGS, &[], |c, a| code(add(c, a))),
        "edit" => spec(1, false, DRAFT_FLAGS, &[], |c, a| code(edit(c, a))),
        "remove" => spec(1, false, &[], &["yes"], |c, a| code(remove(c, a))),
        "default" => spec(1, false, &[], &[], |c, a| code(default(c, a))),
        "default-host" => spec(1, false, &[], &[], |c, a| code(default_host(c, a))),
        "password" => spec(1, false, &[], &["gh", "clear"], |c, a| code(password(c, a))),
        "key" => spec(1, false, &["import"], &["make", "remove"], |c, a| {
            code(key(c, a))
        }),
        "pin" => spec(0, true, &["tab"], &["clear"], |c, a| code(pin(c, a))),
        "map" => spec(1, true, &[], &[], |c, a| code(map(c, a))),
        "unmap" => spec(0, true, &[], &[], |c, a| code(unmap(c, a))),
        "maps" => spec(0, false, &[], &[], |c, a| code(maps(c, a))),
        "which" => spec(0, false, &[], &[], |c, a| code(which(c, a))),
        _ => return None,
    })
}

fn code(done: Done) -> i32 {
    done.err().unwrap_or(0)
}

fn misuse(ctx: &mut Ctx<'_>, what: &str) -> i32 {
    errf!(ctx, "{NAME}: {what}\n");
    2
}

pub(crate) fn run_otterctl_git_account(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let Some((sub, rest)) = args.split_first() else {
        errf!(ctx, "{OTTERCTL_GIT_ACCOUNT_HELP}");
        return 2;
    };
    if ["-h", "--help", "help"].contains(&sub.as_str()) {
        outf!(ctx, "{OTTERCTL_GIT_ACCOUNT_HELP}");
        return 0;
    }
    let Some(spec) = sub_spec(sub) else {
        errf!(ctx, "{NAME}: 모르는 하위 명령 {}\n", quote(sub));
        errf!(ctx, "{OTTERCTL_GIT_ACCOUNT_HELP}");
        return 2;
    };
    let (pa, mut err) = parse_sub_args(rest, spec.flags, spec.bools);
    if pa.help {
        outf!(ctx, "{OTTERCTL_GIT_ACCOUNT_HELP}");
        return 0;
    }
    let (given, want) = (pa.pos.len(), spec.positional);
    if err.is_none() && (given < want || (!spec.rest && given > want)) {
        err = Some(format!("인자가 {want} 개여야 합니다"));
    }
    if let Some(e) = err {
        return misuse(ctx, &format!("{sub}: {e}"));
    }
    (spec.run)(ctx, &pa)
}

fn call(ctx: &mut Ctx<'_>, method: &str, path: &str, body: Option<Value>) -> Result<Vec<u8>, i32> {
    let url = format!("{}{path}", base_url(ctx.env));
    let r = match body {
        None => http_get(&url),
        Some(b) => http_json_within(method, &url, &b, ACCOUNT_CALL_BUDGET),
    };
    api_result(ctx, r)
}

fn read<T: for<'de> Deserialize<'de>>(ctx: &mut Ctx<'_>, raw: &[u8]) -> Result<T, i32> {
    serde_json::from_slice(raw).map_err(|e| {
        errf!(ctx, "{NAME}: 응답을 읽지 못했습니다: {e}\n");
        1
    })
}

fn book(ctx: &mut Ctx<'_>) -> Result<Book, i32> {
    let raw = call(ctx, "GET", apipath::GIT_ACCOUNTS, None)?;
    read(ctx, &raw)
}

fn pick(ctx: &mut Ctx<'_>, wanted: &str) -> Result<Account, i32> {
    let found = book(ctx)?
        .accounts
        .into_iter()
        .find(|a| a.id == wanted || a.label == wanted || a.email.eq_ignore_ascii_case(wanted));
    found.ok_or_else(|| {
        errf!(ctx, "{NAME}: 그런 계정이 없습니다: {}\n", clean(wanted));
        1
    })
}

fn title(a: &Account) -> String {
    clean(&format!("{} <{}>", a.label, a.email))
}

fn list(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let raw = call(ctx, "GET", apipath::GIT_ACCOUNTS, None)?;
    if pa.has("json") {
        let text = gojson::compact(&raw).unwrap_or_else(|_| raw.clone());
        outf!(ctx, "{}\n", clean(&String::from_utf8_lossy(&text)));
        return Ok(());
    }
    let b: Book = read(ctx, &raw)?;
    if b.accounts.is_empty() {
        outf!(
            ctx,
            "등록한 git 계정이 없습니다. 컴퓨터의 기본 설정을 씁니다.\n"
        );
    }
    for a in &b.accounts {
        let mark = if a.id == b.default_id { "*" } else { " " };
        let has = [
            (!a.public_key.is_empty(), "SSH 키"),
            (a.has_password, "비밀번호"),
            (a.has_gh_token, "gh 토큰"),
        ];
        let has: Vec<&str> = has.iter().filter(|(on, _)| *on).map(|(_, n)| *n).collect();
        outf!(
            ctx,
            "{mark} {}  {}  [{}]  {}\n",
            title(a),
            clean(&a.hosts.join(",")),
            has.join(", "),
            a.id
        );
    }
    Ok(())
}

fn draft(pa: &SubArgs) -> Map<String, Value> {
    DRAFT_FLAGS
        .iter()
        .filter_map(|k| pa.flags.get(*k).map(|v| (*k, v)))
        .map(|(k, v)| {
            let value = if k == "hosts" {
                json!(v.split(',').map(str::trim).collect::<Vec<_>>())
            } else {
                json!(v)
            };
            (k.to_owned(), value)
        })
        .collect()
}

fn add(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    if pa.flag("label").is_empty() || pa.flag("email").is_empty() {
        return Err(misuse(ctx, "add: --label 과 --email 이 필요합니다"));
    }
    let mut body = draft(pa);
    if !pa.flag("key").is_empty() {
        body.insert("key".to_owned(), json!(key_text(ctx, pa.flag("key"))?));
    }
    call(
        ctx,
        "POST",
        apipath::GIT_ACCOUNTS_ADD,
        Some(Value::Object(body)),
    )?;
    outf!(
        ctx,
        "git 계정을 등록했습니다: {}\n",
        clean(pa.flag("email"))
    );
    Ok(())
}

fn edit(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let mut body = draft(pa);
    if body.is_empty() {
        return Err(misuse(ctx, "edit: 고칠 값이 필요합니다"));
    }
    let a = pick(ctx, &pa.pos[0])?;
    body.insert("id".to_owned(), json!(a.id));
    call(
        ctx,
        "PUT",
        apipath::GIT_ACCOUNTS_ITEM,
        Some(Value::Object(body)),
    )?;
    outf!(ctx, "git 계정을 고쳤습니다: {}\n", title(&a));
    Ok(())
}

fn remove(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    if !pa.has("yes") {
        return Err(misuse(
            ctx,
            "remove: 비밀번호와 SSH 키도 지워지고 되살릴 수 없습니다. 지우려면 --yes 를 더하세요",
        ));
    }
    let a = pick(ctx, &pa.pos[0])?;
    call(
        ctx,
        "POST",
        apipath::GIT_ACCOUNTS_REMOVE,
        Some(json!({"id": a.id})),
    )?;
    outf!(ctx, "git 계정을 지웠습니다: {}\n", title(&a));
    Ok(())
}

fn default(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let a = pick(ctx, &pa.pos[0])?;
    call(
        ctx,
        "POST",
        apipath::GIT_ACCOUNTS_DEFAULT,
        Some(json!({"id": a.id})),
    )?;
    outf!(ctx, "기본 git 계정: {}\n", title(&a));
    Ok(())
}

fn default_host(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let body = json!({"host": pa.pos[0]});
    call(ctx, "PUT", apipath::GIT_ACCOUNTS_DEFAULT_HOST, Some(body))?;
    outf!(ctx, "기본 Git 서버 주소: {}\n", clean(&pa.pos[0]));
    Ok(())
}

fn password(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let mut value = String::new();
    if !pa.has("clear") {
        let _ = ctx.inp.read_to_string(&mut value);
        value.truncate(value.trim_end_matches(['\r', '\n']).len());
        if value.is_empty() {
            return Err(misuse(ctx, "password: 값을 표준 입력으로 주세요"));
        }
    }
    let a = pick(ctx, &pa.pos[0])?;
    let (kind, what) = if pa.has("gh") {
        ("gh", "gh 토큰")
    } else {
        ("password", "비밀번호")
    };
    let did = if value.is_empty() {
        "지웠습니다"
    } else {
        "저장했습니다"
    };
    let body = json!({"id": a.id, "kind": kind, "value": value});
    call(ctx, "PUT", apipath::GIT_ACCOUNTS_SECRET, Some(body))?;
    outf!(ctx, "{what} 값을 {did}: {}\n", title(&a));
    Ok(())
}

fn key(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    let import = pa.flag("import");
    let asked = [pa.has("make"), pa.has("remove"), !import.is_empty()];
    if asked.iter().filter(|on| **on).count() > 1 {
        return Err(misuse(
            ctx,
            "key: --make, --import, --remove 중 하나만 주세요",
        ));
    }
    let a = pick(ctx, &pa.pos[0])?;
    let mut body = json!({"id": a.id});
    if pa.has("make") {
        body["action"] = json!("make");
    } else if pa.has("remove") {
        body["action"] = json!("remove");
    } else if !import.is_empty() {
        body["action"] = json!("import");
        body["key"] = json!(key_text(ctx, import)?);
    } else {
        outf!(ctx, "{}\n", clean(&a.public_key));
        return Ok(());
    }
    let raw = call(ctx, "POST", apipath::GIT_ACCOUNTS_KEY, Some(body))?;
    let after: Account = read(ctx, &raw)?;
    outf!(ctx, "{}\n", clean(&after.public_key));
    Ok(())
}

fn key_text(ctx: &mut Ctx<'_>, path: &str) -> Result<String, i32> {
    std::fs::read_to_string(path).map_err(|e| {
        errf!(
            ctx,
            "{NAME}: 키 파일을 읽지 못했습니다: {}: {e}\n",
            clean(path)
        );
        1
    })
}

fn absolute(ctx: &mut Ctx<'_>, path: &str) -> Result<String, i32> {
    otter_gocompat::filepath::abs(path).map_err(|e| {
        errf!(ctx, "{NAME}: 경로를 알 수 없습니다: {e}\n");
        1
    })
}

fn link(ctx: &mut Ctx<'_>, key: &str, value: &str, account: Option<&Account>) -> Done {
    let id = account.map_or("", |a| a.id.as_str());
    let body = json!({key: value, "accountId": id});
    call(ctx, "PUT", apipath::GIT_ACCOUNTS_MAPPINGS, Some(body))?;
    match account {
        Some(a) => outf!(ctx, "{} → {}\n", clean(value), title(a)),
        None => outf!(ctx, "연결을 풀었습니다: {}\n", clean(value)),
    }
    Ok(())
}

fn pin(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    if pa.pos.len() > 1 || pa.has("clear") == (pa.pos.len() == 1) {
        return Err(misuse(ctx, "pin: <계정> 하나 또는 --clear 가 필요합니다"));
    }
    let mut tool = pa.flag("tab").to_owned();
    if tool.is_empty() {
        tool = self_tool_id(ctx.env);
    }
    if tool.is_empty() {
        return Err(misuse(
            ctx,
            "pin: 이 셸의 탭을 알 수 없습니다. --tab <toolId> 를 주세요",
        ));
    }
    let account = match pa.pos.first() {
        Some(wanted) => Some(pick(ctx, wanted)?),
        None => None,
    };
    link(ctx, "toolId", &tool, account.as_ref())
}

fn folder(ctx: &mut Ctx<'_>, given: Option<&String>) -> Result<String, i32> {
    absolute(ctx, given.map_or(".", String::as_str))
}

fn map(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    if pa.pos.len() > 2 {
        return Err(misuse(ctx, "map: <계정> [경로] 가 필요합니다"));
    }
    let dir = folder(ctx, pa.pos.get(1))?;
    let account = pick(ctx, &pa.pos[0])?;
    link(ctx, "folder", &dir, Some(&account))
}

fn unmap(ctx: &mut Ctx<'_>, pa: &SubArgs) -> Done {
    if pa.pos.len() > 1 {
        return Err(misuse(ctx, "unmap: [경로] 하나만 받습니다"));
    }
    let dir = folder(ctx, pa.pos.first())?;
    link(ctx, "folder", &dir, None)
}

fn maps(ctx: &mut Ctx<'_>, _pa: &SubArgs) -> Done {
    let b = book(ctx)?;
    for (head, links) in [("폴더 연결", &b.folders), ("탭 지정", &b.tabs)] {
        outf!(ctx, "{head}:\n");
        for (at, id) in links {
            let name = b.find(id).map(title).unwrap_or_default();
            outf!(ctx, "  {} → {name}\n", clean(at));
        }
    }
    Ok(())
}

fn which(ctx: &mut Ctx<'_>, _pa: &SubArgs) -> Done {
    #[derive(Deserialize, Default)]
    #[serde(default, rename_all = "camelCase")]
    struct Found {
        account_id: String,
        source: String,
        folder: String,
    }
    let b = book(ctx)?;
    let cwd = folder(ctx, None)?;
    let query = reqwest::Url::parse_with_params(
        "http://x/",
        [("toolId", self_tool_id(ctx.env)), ("cwd", cwd)],
    );
    let query = query.ok().and_then(|u| u.query().map(str::to_owned));
    let path = format!(
        "{}?{}",
        apipath::GIT_ACCOUNTS_RESOLVE,
        query.unwrap_or_default()
    );
    let raw = call(ctx, "GET", &path, None)?;
    let found: Found = read(ctx, &raw)?;
    let Some(a) = b.find(&found.account_id) else {
        outf!(
            ctx,
            "등록한 git 계정이 없습니다. 컴퓨터의 기본 설정을 씁니다.\n"
        );
        return Ok(());
    };
    let why = match found.source.as_str() {
        SOURCE_TAB => "탭 지정".to_owned(),
        SOURCE_FOLDER => format!("폴더 연결 {}", clean(&found.folder)),
        _ => "기본 계정".to_owned(),
    };
    outf!(ctx, "{}  ({why})\n", title(a));
    Ok(())
}
