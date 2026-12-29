use std::collections::BTreeMap;
use std::sync::Arc;

use http::StatusCode;
use otter_gocompat::json::RawMessage;
use otter_shared_agentadapter::{Accounts, account_agents};
use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_agentacct::{Launch, LoginKind, LoginShape, Logins};
use otter_webserver_domain_claudeacct as ca;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use crate::claude_accounts::{AddBody, IdReq, LaunchReq, MappingReq, OK, OrderReq, ok_json, tri};
use crate::httperr::{code_fail, read_json_body};
use crate::req::Req;
use crate::tools_api::off_thread;
use crate::{Config, Server};

const TOPIC: &str = "agent.accounts";
const AGENT_PARAM: &str = "agent";
const FAILED: &str = "agent accounts operation failed";

pub(crate) type AgentLogins = BTreeMap<&'static str, Arc<Logins>>;

pub(crate) fn init_agent_accounts(cfg: &Config) -> Option<AgentLogins> {
    if cfg.data_dir.as_os_str().is_empty() {
        return None;
    }
    let root = cfg.data_dir.join(otter_shared_otterenv::AGENT_ACCOUNTS_DIR);
    let open = |id: &str, spec: Accounts| {
        let shape = LoginShape {
            file: spec.login_file,
            kind: LoginKind::Bundle {
                empty: spec.empty_login,
            },
        };
        Arc::new(Logins::open(
            &root.join(id),
            shape,
            Arc::new(OffsetDateTime::now_utc),
            Arc::new(otter_shared_uuid::new_string),
        ))
    };
    Some(
        account_agents()
            .into_iter()
            .filter_map(|a| Some((a.id, open(a.id, a.accounts?))))
            .collect(),
    )
}

#[derive(Serialize)]
struct AccountsView {
    accounts: Vec<ca::Account>,
    ranges: &'static BTreeMap<&'static str, ca::AutoRange>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AddReq {
    alias: String,
}

#[derive(Serialize)]
struct LaunchBody {
    #[serde(flatten)]
    resolution: ca::Resolution,
    #[serde(rename = "loginFile", skip_serializing_if = "Option::is_none")]
    login_file: Option<String>,
}

fn fail(err: &ca::Error) -> Response {
    use ca::Sentinel as S;
    let (status, code) = if err.is(S::NotFound) {
        (StatusCode::NOT_FOUND, apierr::CODE_AGENT_ACCOUNT_NOT_FOUND)
    } else if err.is(S::Invalid) || err.is(S::InvalidId) {
        (StatusCode::BAD_REQUEST, apierr::CODE_AGENT_ACCOUNT_INVALID)
    } else {
        infof!(None, "agent-accounts: {err}");
        return internal();
    };
    code_fail(status, code, &err.to_string())
}

fn internal() -> Response {
    code_fail(
        StatusCode::INTERNAL_SERVER_ERROR,
        apierr::CODE_INTERNAL,
        FAILED,
    )
}

fn invalid(message: &str) -> Response {
    code_fail(
        StatusCode::BAD_REQUEST,
        apierr::CODE_AGENT_ACCOUNT_INVALID,
        message,
    )
}

async fn blocking<T: Send + 'static>(
    logins: &Arc<Logins>,
    f: impl FnOnce(&Logins) -> Result<T, ca::Error> + Send + 'static,
) -> Result<T, Response> {
    let logins = logins.clone();
    match off_thread(move || f(&logins)).await {
        Some(Ok(v)) => Ok(v),
        Some(Err(e)) => Err(fail(&e)),
        None => Err(internal()),
    }
}

async fn view(logins: &Arc<Logins>) -> Result<AccountsView, Response> {
    Ok(AccountsView {
        accounts: blocking(logins, Logins::state).await?.accounts,
        ranges: &ca::ACCOUNT_RANGES,
    })
}

impl Server {
    fn all_logins(&self) -> Result<&AgentLogins, Response> {
        self.agent_logins.as_ref().ok_or_else(|| {
            code_fail(
                StatusCode::SERVICE_UNAVAILABLE,
                apierr::CODE_AGENT_ACCOUNTS_UNAVAILABLE,
                "agent accounts unavailable",
            )
        })
    }

    fn logins_for(&self, r: &Req) -> Result<&Arc<Logins>, Response> {
        let all = self.all_logins()?;
        all.get(r.q(AGENT_PARAM).as_str()).ok_or_else(|| {
            let known: Vec<_> = all.keys().copied().collect();
            invalid(&format!(
                "{AGENT_PARAM} 는 다음 중 하나입니다: {}",
                known.join(", ")
            ))
        })
    }

    fn agent_accounts_changed(&self) {
        self.refresh_full_topic(TOPIC);
    }

    pub(crate) async fn api_agent_accounts_list(&self, r: &mut Req) -> Response {
        let all = tri!(self.all_logins());
        if !r.q(AGENT_PARAM).is_empty() {
            return ok_json(&tri!(view(tri!(self.logins_for(r))).await));
        }
        let mut out = BTreeMap::new();
        for (id, logins) in all {
            out.insert(*id, tri!(view(logins).await));
        }
        ok_json(&out)
    }

    pub(crate) async fn api_agent_accounts_add(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let req: AddReq = tri!(read_json_body(r).await);
        let account = tri!(blocking(logins, move |l| l.add(&req.alias)).await);
        self.agent_accounts_changed();
        ok_json(&AddBody {
            account,
            created: true,
        })
    }

    pub(crate) async fn api_agent_accounts_item(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let raw: RawMessage = tri!(read_json_body(r).await);
        let (Ok(id), Ok(patch)) = (
            otter_gocompat::json::unmarshal::<IdReq>(&raw.0),
            otter_gocompat::json::unmarshal::<ca::Patch>(&raw.0),
        ) else {
            return code_fail(
                StatusCode::BAD_REQUEST,
                apierr::CODE_INVALID_JSON,
                "invalid json",
            );
        };
        let account = tri!(blocking(logins, move |l| l.update(&id.id, &patch)).await);
        self.agent_accounts_changed();
        ok_json(&account)
    }

    pub(crate) async fn api_agent_accounts_remove(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let req: IdReq = tri!(read_json_body(r).await);
        tri!(blocking(logins, move |l| l.remove(&req.id)).await);
        self.agent_accounts_changed();
        ok_json(&OK)
    }

    pub(crate) async fn api_agent_accounts_order(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let req: OrderReq = tri!(read_json_body(r).await);
        tri!(blocking(logins, move |l| l.reorder(&req.ids)).await);
        self.agent_accounts_changed();
        ok_json(&OK)
    }

    async fn prune_login_tabs(&self, logins: &Arc<Logins>) {
        let l = logins.clone();
        match self
            .prune_dead_tabs(move |live| l.mappings().prune_tabs(live))
            .await
        {
            Some(Ok(true)) => self.agent_accounts_changed(),
            Some(Err(e)) => infof!(None, "agent-accounts: 탭 지정을 정리하지 못했다: {e}"),
            _ => {}
        }
    }

    pub(crate) async fn api_agent_accounts_mappings_get(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        self.prune_login_tabs(logins).await;
        ok_json(&tri!(blocking(logins, |l| l.mappings().mappings()).await))
    }

    pub(crate) async fn api_agent_accounts_mappings_put(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let req: MappingReq = tri!(read_json_body(r).await);
        if req.folder.is_empty() == req.tool_id.is_empty() {
            return invalid("folder 와 toolId 중 하나만 주세요");
        }
        let maps = blocking(logins, move |l| {
            let m = l.mappings();
            if req.folder.is_empty() {
                m.set_tab(&req.tool_id, &req.account_id)?;
            } else {
                m.set_folder(&req.folder, &req.account_id)?;
            }
            m.mappings()
        })
        .await;
        let maps = tri!(maps);
        self.agent_accounts_changed();
        ok_json(&maps)
    }

    pub(crate) async fn api_agent_accounts_resolve(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        self.prune_login_tabs(logins).await;
        let (tool_id, cwd) = (r.q("toolId"), r.q("cwd"));
        ok_json(&tri!(
            blocking(logins, move |l| l.resolve(&tool_id, &cwd)).await
        ))
    }

    pub(crate) async fn api_agent_accounts_launch(&self, r: &mut Req) -> Response {
        let logins = tri!(self.logins_for(r));
        let req: LaunchReq = tri!(read_json_body(r).await);
        self.prune_login_tabs(logins).await;
        let Launch { resolution, login } =
            tri!(blocking(logins, move |l| l.launch(&req.tool_id, &req.cwd, None)).await);
        ok_json(&LaunchBody {
            resolution,
            login_file: login.map(|p| p.to_string_lossy().into_owned()),
        })
    }
}
