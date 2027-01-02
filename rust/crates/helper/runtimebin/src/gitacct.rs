use std::path::Path;
use std::sync::Arc;

use otter_shared_gitaccount::{Account, Error, SecretKind, Store, ssh_args};
use otter_shared_otterenv as otterenv;
use otter_shared_platform::current;

use crate::ctx::{Ctx, Env, errf, outf};
use crate::http::self_tool_id;
use crate::shim::{exec_with, find_real_command, shim_dir_of};

const SSH: &str = "ssh";
const GH: &str = "gh";
const ACCOUNT_FLAG: &str = "--account";
const SSH_VALUE_FLAGS: [&str; 5] = ["-o", "-p", "-l", "-i", "-F"];
const GH_PLAIN: [&str; 6] = [
    "help",
    "version",
    "alias",
    "completion",
    "config",
    "licenses",
];
const GH_EXTENSION: [&str; 3] = ["extension", "extensions", "ext"];
const GH_EXTENSION_PLAIN: [&str; 4] = ["list", "ls", "remove", "uninstall"];
const GH_LOGIN: [&str; 5] = ["login", "logout", "switch", "refresh", "setup-git"];
const GH_OWN_ENV: [&str; 5] = [
    "GH_TOKEN",
    "GITHUB_TOKEN",
    "GH_ENTERPRISE_TOKEN",
    "GITHUB_ENTERPRISE_TOKEN",
    "GH_CONFIG_DIR",
];
const GITHUB_HOST: &str = "github.com";
const GITHUB_CLOUD_SUFFIX: &str = ".ghe.com";

pub(crate) fn store_of(env: &Env) -> Store {
    let secrets = env
        .secrets
        .clone()
        .unwrap_or_else(|| Arc::new(current().secrets));
    Store::with_secrets(Path::new(&env.get(otterenv::ENV_HOME)), secrets)
}

fn account_here(env: &Env, store: &Store) -> Result<Option<Account>, Error> {
    let cwd = std::env::current_dir()?;
    let found = store.resolve(
        &self_tool_id(env),
        &cwd.to_string_lossy(),
        &env.get("GIT_DIR"),
    )?;
    Ok(found.map(|r| r.account))
}

fn named_or_here<'a>(
    env: &Env,
    store: &Store,
    args: &'a [String],
) -> Result<(Option<Account>, &'a [String]), Error> {
    match args {
        [flag, id, rest @ ..] if flag == ACCOUNT_FLAG => {
            let account = store.book()?.find(id).cloned().ok_or(Error::NotFound)?;
            Ok((Some(account), rest))
        }
        _ => Ok((account_here(env, store)?, args)),
    }
}

fn refuse(ctx: &mut Ctx<'_>, reason: &str) -> i32 {
    errf!(ctx, "otterminal: {reason}\n");
    1
}

fn ssh_host(args: &[String]) -> &str {
    let mut rest = args.iter();
    while let Some(arg) = rest.next() {
        if SSH_VALUE_FLAGS.contains(&arg.as_str()) {
            rest.next();
        } else if !arg.starts_with('-') {
            return arg.rsplit_once('@').map_or(arg, |(_, host)| host);
        }
    }
    ""
}

pub(crate) fn run_git_ssh(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let env = ctx.env;
    let store = store_of(env);
    let (account, rest) = match named_or_here(env, &store, args) {
        Ok(found) => found,
        Err(e) => return refuse(ctx, &format!("git 계정을 정하지 못했습니다 ({e})")),
    };
    let real = find_real_command(env, SSH, &env.get("PATH"), "");
    if real.is_empty() {
        errf!(ctx, "{SSH} 를 찾을 수 없습니다\n");
        return 127;
    }
    let mut argv = vec![real.clone()];
    if let Some(account) = account {
        if account.public_key.is_empty() {
            return refuse(
                ctx,
                &format!(
                    "git 계정 '{}' 에 SSH 키가 없습니다. 설정 → Git 계정에서 키를 만들거나 가져오세요",
                    account.label
                ),
            );
        }
        let host = ssh_host(rest);
        if !host.contains(['.', ':']) && host != "localhost" {
            errf!(
                ctx,
                "otterminal: '{host}' 는 ~/.ssh/config 의 별칭일 수 있습니다. git 계정을 쓰면 ~/.ssh/config 를 읽지 않으므로 원격 주소에 진짜 호스트를 적어야 합니다\n"
            );
        }
        argv.extend(ssh_args(
            &store.key_path(&account.id),
            &store.known_hosts_path(),
        ));
    }
    argv.extend(rest.iter().cloned());
    exec_with(ctx, &real, &argv, &env.environ())
}

pub(crate) fn run_git_credential(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let env = ctx.env;
    let mut asked = String::new();
    let _ = ctx.inp.read_to_string(&mut asked);
    let store = store_of(env);
    let quit = |ctx: &mut Ctx<'_>, reason: &str| {
        refuse(ctx, reason);
        outf!(ctx, "quit=1\n");
        0
    };
    let (account, rest) = match named_or_here(env, &store, args) {
        Ok(found) => found,
        Err(e) => return quit(ctx, &format!("git 계정을 정하지 못했습니다 ({e})")),
    };
    let field = |name: &str| {
        asked
            .lines()
            .filter_map(|l| l.split_once('='))
            .find_map(|(k, v)| (k == name).then_some(v))
            .unwrap_or_default()
    };
    let Some(account) = account else {
        return 0;
    };
    let wanted = rest.first().is_some_and(|action| action == "get")
        && field("protocol") == "https"
        && account.serves(field("host"));
    if !wanted {
        return 0;
    }
    match store.secret(&account.id, SecretKind::Password) {
        Ok(Some(password)) => {
            let username = if account.username.is_empty() {
                &account.email
            } else {
                &account.username
            };
            outf!(ctx, "username={username}\npassword={password}\n");
            0
        }
        Ok(None) => quit(
            ctx,
            &format!("git 계정 '{}' 에 비밀번호(토큰)가 없습니다", account.label),
        ),
        Err(e) => quit(
            ctx,
            &format!(
                "git 계정 '{}' 의 비밀번호를 읽지 못했습니다 ({e})",
                account.label
            ),
        ),
    }
}

fn gh_runs_plain(env: &Env, args: &[String]) -> bool {
    let word = |i: usize| args.get(i).map(String::as_str).unwrap_or_default();
    args.is_empty()
        || GH_PLAIN.contains(&word(0))
        || (word(0) == "auth" && GH_LOGIN.contains(&word(1)))
        || (GH_EXTENSION.contains(&word(0)) && GH_EXTENSION_PLAIN.contains(&word(1)))
        || args.iter().any(|a| a == "--help" || a == "--version")
        || GH_OWN_ENV.iter().any(|k| !env.get(k).is_empty())
}

fn is_github_cloud(host: &str) -> bool {
    host == GITHUB_HOST || host.ends_with(GITHUB_CLOUD_SUFFIX)
}

fn gh_env(account: &Account, token: &str) -> Vec<String> {
    let cloud = account.hosts.iter().find(|h| is_github_cloud(h));
    let host = cloud.or(account.hosts.first()).map_or(GITHUB_HOST, |h| h);
    let name = if is_github_cloud(host) {
        "GH_TOKEN"
    } else {
        "GH_ENTERPRISE_TOKEN"
    };
    let mut out = vec![format!("{name}={token}")];
    if host != GITHUB_HOST && !account.serves(GITHUB_HOST) {
        out.push(format!("GH_HOST={host}"));
    }
    out
}

fn gh_token(store: &Store, account: &Account) -> Result<Option<String>, Error> {
    let own = store.secret(&account.id, SecretKind::GhToken)?;
    if own.is_some() {
        return Ok(own);
    }
    store.secret(&account.id, SecretKind::Password)
}

pub(crate) fn run_gh(ctx: &mut Ctx<'_>, args: &[String]) -> i32 {
    let env = ctx.env;
    let home = env.get(otterenv::ENV_HOME);
    let real = find_real_command(env, GH, &env.get("PATH"), &shim_dir_of(&home));
    if real.is_empty() {
        errf!(ctx, "{GH} 를 찾을 수 없습니다\n");
        return 127;
    }
    let mut environ = env.environ();
    if !home.is_empty() && !gh_runs_plain(env, args) {
        let store = store_of(env);
        let account = match account_here(env, &store) {
            Ok(account) => account,
            Err(e) => return refuse(ctx, &format!("git 계정을 정하지 못했습니다 ({e})")),
        };
        if let Some(account) = account {
            match gh_token(&store, &account) {
                Ok(Some(token)) => environ.extend(gh_env(&account, &token)),
                Ok(None) => {
                    return refuse(
                        ctx,
                        &format!(
                            "git 계정 '{}' 에 gh 가 쓸 토큰이 없습니다. 설정 ▸ Git ▸ 편집 ▸ 더 보기 에서 gh 토큰을 넣으세요",
                            account.label
                        ),
                    );
                }
                Err(e) => {
                    return refuse(
                        ctx,
                        &format!(
                            "git 계정 '{}' 의 토큰을 읽지 못했습니다 ({e})",
                            account.label
                        ),
                    );
                }
            }
        }
    }
    let mut argv = vec![real.clone()];
    argv.extend(args.iter().cloned());
    exec_with(ctx, &real, &argv, &environ)
}
