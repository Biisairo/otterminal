use std::sync::Arc;

use http::StatusCode;
use otter_shared_gitaccount::{Access, Account, Book, Draft, Error, SecretKind, Store};
use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use otter_shared_platform::{FOLD_FOLDER_CASE, normalize_folder};
use otter_webserver_apierr as apierr;
use serde::{Deserialize, Serialize};

use crate::claude_accounts::{IdReq, MappingReq, OK, ok_json, tri};
use crate::httperr::{code_fail, read_json_body};
use crate::req::Req;
use crate::tools_api::off_thread;
use crate::{ClaudeHooks, Config, Server};

const TOPIC: &str = "git.accounts";
const FAILED: &str = "git accounts operation failed";
const SOURCE_NONE: &str = "none";

#[derive(Deserialize, Default)]
#[serde(default)]
struct ItemReq {
    id: String,
    #[serde(flatten)]
    draft: Draft,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct SecretReq {
    id: String,
    kind: String,
    value: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct HostReq {
    host: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct KeyReq {
    id: String,
    action: String,
    key: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AddReq {
    #[serde(flatten)]
    access: Access,
    #[serde(flatten)]
    draft: Draft,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ResolveBody {
    account_id: String,
    source: &'static str,
    folder: String,
    path: String,
}

pub(crate) fn init_git_accounts(cfg: &Config, hooks: &ClaudeHooks) -> Option<Arc<Store>> {
    if cfg.data_dir.as_os_str().is_empty() {
        return None;
    }
    let store = match &hooks.secrets {
        Some(secrets) => Store::with_secrets(&cfg.data_dir, secrets.clone()),
        None => Store::open(&cfg.data_dir),
    };
    if let Err(e) = store.sync() {
        infof!(None, "git-accounts: 관리 설정을 맞추지 못했다: {e}");
    }
    Some(Arc::new(store))
}

fn invalid(message: &str) -> Response {
    code_fail(
        StatusCode::BAD_REQUEST,
        apierr::CODE_GIT_ACCOUNT_INVALID,
        message,
    )
}

fn internal() -> Response {
    code_fail(
        StatusCode::INTERNAL_SERVER_ERROR,
        apierr::CODE_INTERNAL,
        FAILED,
    )
}

fn fail(e: &Error) -> Response {
    match e {
        Error::Invalid(_) | Error::KeyLocked => invalid(&e.to_string()),
        Error::NotFound => code_fail(
            StatusCode::NOT_FOUND,
            apierr::CODE_GIT_ACCOUNT_NOT_FOUND,
            &e.to_string(),
        ),
        Error::Failed(reason) => {
            infof!(None, "git-accounts: {reason}");
            internal()
        }
    }
}

async fn blocking<T: Send + 'static>(
    store: &Arc<Store>,
    f: impl FnOnce(&Store) -> Result<T, Error> + Send + 'static,
) -> Result<T, Response> {
    let store = store.clone();
    match off_thread(move || f(&store)).await {
        Some(Ok(v)) => Ok(v),
        Some(Err(e)) => Err(fail(&e)),
        None => Err(internal()),
    }
}

fn account_of(book: Book, id: &str) -> Result<Account, Error> {
    book.find(id).cloned().ok_or(Error::NotFound)
}

impl Server {
    fn git_store(&self) -> Result<&Arc<Store>, Response> {
        self.git_accounts.as_ref().ok_or_else(|| {
            code_fail(
                StatusCode::SERVICE_UNAVAILABLE,
                apierr::CODE_GIT_ACCOUNTS_UNAVAILABLE,
                "git accounts unavailable",
            )
        })
    }

    fn git_accounts_changed(&self) {
        self.refresh_full_topic(TOPIC);
    }

    async fn prune_git_tabs(&self, store: &Arc<Store>) {
        let s = store.clone();
        match self.prune_dead_tabs(move |live| s.prune_tabs(live)).await {
            Some(Ok(true)) => self.git_accounts_changed(),
            Some(Err(e)) => infof!(None, "git-accounts: 탭 지정을 정리하지 못했다: {e}"),
            _ => {}
        }
    }

    async fn change_git_accounts<T: Serialize + Send + 'static>(
        &self,
        f: impl FnOnce(&Store) -> Result<T, Error> + Send + 'static,
    ) -> Response {
        let store = tri!(self.git_store());
        let out = tri!(blocking(store, f).await);
        self.git_accounts_changed();
        ok_json(&out)
    }

    pub(crate) async fn api_git_accounts_list(&self, _r: &mut Req) -> Response {
        let store = tri!(self.git_store());
        self.prune_git_tabs(store).await;
        ok_json(&tri!(blocking(store, Store::book).await))
    }

    pub(crate) async fn api_git_accounts_add(&self, r: &mut Req) -> Response {
        let AddReq { access, draft } = tri!(read_json_body(r).await);
        self.change_git_accounts(move |s| s.register(draft, &access))
            .await
    }

    pub(crate) async fn api_git_accounts_item(&self, r: &mut Req) -> Response {
        let ItemReq { id, draft } = tri!(read_json_body(r).await);
        self.change_git_accounts(move |s| s.edit(&id, draft)).await
    }

    pub(crate) async fn api_git_accounts_remove(&self, r: &mut Req) -> Response {
        let req: IdReq = tri!(read_json_body(r).await);
        self.change_git_accounts(move |s| s.remove(&req.id).map(|()| OK))
            .await
    }

    pub(crate) async fn api_git_accounts_default(&self, r: &mut Req) -> Response {
        let req: IdReq = tri!(read_json_body(r).await);
        self.change_git_accounts(move |s| s.set_default(&req.id).map(|()| OK))
            .await
    }

    pub(crate) async fn api_git_accounts_default_host(&self, r: &mut Req) -> Response {
        let req: HostReq = tri!(read_json_body(r).await);
        self.change_git_accounts(move |s| s.set_default_host(&req.host).map(|()| OK))
            .await
    }

    pub(crate) async fn api_git_accounts_secret(&self, r: &mut Req) -> Response {
        let req: SecretReq = tri!(read_json_body(r).await);
        let kind = match req.kind.as_str() {
            "password" => SecretKind::Password,
            "gh" => SecretKind::GhToken,
            _ => return invalid("kind 는 password 나 gh 입니다"),
        };
        self.change_git_accounts(move |s| {
            s.set_secret(&req.id, kind, &req.value)?;
            account_of(s.book()?, &req.id)
        })
        .await
    }

    pub(crate) async fn api_git_accounts_key(&self, r: &mut Req) -> Response {
        let req: KeyReq = tri!(read_json_body(r).await);
        if !["make", "import", "remove"].contains(&req.action.as_str()) {
            return invalid("action 은 make, import, remove 중 하나입니다");
        }
        self.change_git_accounts(move |s| {
            match req.action.as_str() {
                "make" => s.make_key(&req.id)?,
                "import" => s.import_key(&req.id, &req.key)?,
                _ => s.drop_key(&req.id)?,
            }
            account_of(s.book()?, &req.id)
        })
        .await
    }

    pub(crate) async fn api_git_accounts_mappings(&self, r: &mut Req) -> Response {
        let req: MappingReq = tri!(read_json_body(r).await);
        if req.folder.is_empty() == req.tool_id.is_empty() {
            return invalid("folder 와 toolId 중 하나만 주세요");
        }
        let folder = self.expand_home(&req.folder);
        self.change_git_accounts(move |s| {
            if folder.is_empty() {
                s.set_tab(&req.tool_id, &req.account_id)?;
            } else {
                s.set_folder(&folder, &req.account_id)?;
            }
            s.book()
        })
        .await
    }

    pub(crate) async fn api_git_accounts_resolve(&self, r: &mut Req) -> Response {
        let store = tri!(self.git_store());
        self.prune_git_tabs(store).await;
        let (tool_id, cwd) = (r.q("toolId"), r.q("cwd"));
        let Some(path) = normalize_folder(&cwd, FOLD_FOLDER_CASE) else {
            return invalid("절대 경로가 필요합니다");
        };
        let found = tri!(blocking(store, move |s| s.resolve(&tool_id, &cwd, "")).await);
        ok_json(&match found {
            Some(hit) => ResolveBody {
                account_id: hit.account.id,
                source: hit.source,
                folder: hit.folder,
                path,
            },
            None => ResolveBody {
                account_id: String::new(),
                source: SOURCE_NONE,
                folder: String::new(),
                path,
            },
        })
    }
}
