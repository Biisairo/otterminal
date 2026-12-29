use std::fs;
use std::io;
use std::path::Path;

use otter_gocompat::{filepath, oserr};
use otter_shared_agentadapter::{Accounts, Adapter, LoginSource, OwnLogin, account_agents};
use otter_shared_apipath as apipath;
use otter_shared_otterenv as otterenv;
use otter_shared_platform::{hold_interrupt, restrict_dir, write_file_atomic};
use serde_json::json;
use tempfile::TempDir;

use super::{AddResp, account_api, decode, load_accounts_at, no_such_account};
use crate::ctx::{Ctx, errf, outf};
use crate::http::{clean, helper_home};
use crate::otterctl::edge::SubArgs;
use crate::shim::{find_real_command, shim_dir_of, wait_with};

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;

fn own_login(a: &'static Adapter) -> Option<(&'static Adapter, OwnLogin)> {
    match a.accounts {
        Some(Accounts {
            source: LoginSource::Own(own),
            ..
        }) => Some((a, own)),
        _ => None,
    }
}

fn agent_path(path: &str, agent: &str) -> String {
    format!("{path}?agent={agent}")
}

fn login_folder(home: &str, agent: &str, own: &OwnLogin) -> io::Result<TempDir> {
    let root = filepath::join(&[home, otterenv::AGENT_ACCOUNTS_DIR, agent]);
    oserr::mkdir_all(&root, DIR_MODE)?;
    let dir = tempfile::Builder::new()
        .prefix(otterenv::AGENT_LOGIN_DIR_PREFIX)
        .tempdir_in(&root)?;
    restrict_dir(dir.path(), DIR_MODE)?;
    let (name, text) = own.config;
    write_file_atomic(&dir.path().join(name), text.as_bytes(), FILE_MODE)?;
    Ok(dir)
}

fn drop_folder(ctx: &mut Ctx<'_>, dir: TempDir) {
    let path = dir.keep();
    if let Err(e) = fs::remove_dir_all(&path)
        && e.kind() != io::ErrorKind::NotFound
    {
        errf!(
            ctx,
            "otterctl account login: 로그인 폴더를 지우지 못했습니다: {} ({e})\n",
            path.display()
        );
    }
}

pub(super) fn account_login(ctx: &mut Ctx<'_>, pa: &SubArgs) -> i32 {
    let able: Vec<_> = account_agents().into_iter().filter_map(own_login).collect();
    let Some((adapter, own)) = able.iter().find(|(a, _)| a.id == pa.flag("agent")) else {
        let names: Vec<_> = able.iter().map(|(a, _)| a.id).collect();
        errf!(
            ctx,
            "otterctl account login: --agent 가 필요합니다. 쓸 수 있는 값: {}\n",
            names.join(", ")
        );
        return 2;
    };
    if pa.pos.len() > 1 {
        errf!(ctx, "otterctl account login: 계정은 하나까지입니다\n");
        return 2;
    }
    let accounts = match load_accounts_at(ctx, &agent_path(apipath::AGENT_ACCOUNTS, adapter.id)) {
        Ok((accounts, _)) => accounts,
        Err(rc) => return rc,
    };
    let want = match pa.pos.first() {
        None => None,
        Some(name) => match accounts.resolve(name) {
            Some(a) => Some(a.id.clone()),
            None => return no_such_account(ctx, name),
        },
    };
    let home = helper_home(ctx.env);
    let path = ctx.env.get("PATH");
    let real = find_real_command(ctx.env, adapter.detect_cmd, &path, &shim_dir_of(&home));
    if real.is_empty() {
        errf!(
            ctx,
            "otterctl account login: {} 를 찾을 수 없습니다\n",
            adapter.detect_cmd
        );
        return 1;
    }
    let made = hold_interrupt().and_then(|hold| Ok((hold, login_folder(&home, adapter.id, own)?)));
    let (_hold, dir) = match made {
        Ok(made) => made,
        Err(e) => {
            errf!(
                ctx,
                "otterctl account login: 로그인할 폴더를 만들지 못했습니다: {e}\n"
            );
            return 1;
        }
    };
    let code = sign_in(ctx, adapter.id, own, &real, dir.path(), want.as_deref());
    drop_folder(ctx, dir);
    code
}

fn sign_in(
    ctx: &mut Ctx<'_>,
    agent: &str,
    own: &OwnLogin,
    real: &str,
    dir: &Path,
    want: Option<&str>,
) -> i32 {
    let mut argv = vec![real.to_owned()];
    argv.extend(own.args.iter().map(|a| (*a).to_owned()));
    let mut environ = ctx.env.environ();
    environ.push(format!("{}={}", own.dir_env, dir.display()));
    if wait_with(ctx, real, &argv, &environ) != 0 {
        errf!(
            ctx,
            "otterctl account login: 로그인을 마치지 못했습니다. 바뀐 것은 없습니다\n"
        );
        return 1;
    }
    let name = dir.file_name().unwrap_or_default().to_string_lossy();
    let mut body = json!({"login": name});
    if let Some(id) = want {
        body["id"] = json!(id);
    }
    let add = agent_path(apipath::AGENT_ACCOUNTS_ADD, agent);
    let raw = match account_api(ctx, "POST", &add, Some(body)) {
        Ok(raw) => raw,
        Err(rc) => return rc,
    };
    let v: AddResp = decode(&raw).unwrap_or_default();
    let verb = if v.created {
        "등록"
    } else {
        "다시 로그인"
    };
    outf!(
        ctx,
        "{verb}: {}  id={}\n",
        clean(&v.account.label()),
        clean(&v.account.id)
    );
    0
}
