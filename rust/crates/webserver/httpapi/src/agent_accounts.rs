use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock, Weak};

use http::StatusCode;
use otter_gocompat::json::RawMessage;
use otter_shared_agentadapter::{Accounts, LoginSource, OwnLogin, account_agents};
use otter_shared_httpresp::Response;
use otter_shared_otterlog::infof;
use otter_webserver_apierr as apierr;
use otter_webserver_domain_agentacct::{
    Client, Launch, LoginApi, LoginKind, LoginShape, Logins, Meter, OwnedShape,
};
use otter_webserver_domain_claudeacct as ca;
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use tokio_util::sync::CancellationToken;

use crate::claude_accounts::{
    AddBody, AutoSummary, Entries, IdReq, LaunchReq, MappingReq, OK, OrderReq, SwitchReq,
    claude_user_agent, history_limit, ok_json, tri,
};
use crate::httperr::{code_fail, read_json_body};
use crate::req::Req;
use crate::tools_api::off_thread;
use crate::{Config, Server};

const TOPIC: &str = "agent.accounts";
const AGENT_PARAM: &str = "agent";
const FAILED: &str = "agent accounts operation failed";

pub(crate) struct Limits {
    meter: Arc<Meter>,
    eng: Arc<ca::Engine<Meter>>,
    auto: Arc<ca::Auto<Meter>>,
}

pub(crate) struct Desk {
    logins: Arc<Logins>,
    limits: Option<Limits>,
}

pub(crate) type AgentLogins = BTreeMap<&'static str, Desk>;

fn open_limits(cfg: &Config, id: &str, logins: &Arc<Logins>, me: &Weak<Server>) -> Limits {
    let now: ca::Clock = Arc::new(OffsetDateTime::now_utc);
    let meter = Arc::new(Meter::new(logins.clone()));
    let client = Client::new(&cfg.agent_api, &claude_user_agent(&cfg.version));
    let api: Arc<dyn LoginApi> = Arc::new(client);
    let changed: ca::OnChangeFn = {
        let me = me.clone();
        Arc::new(move || {
            if let Some(s) = me.upgrade() {
                s.agent_accounts_changed();
            }
        })
    };
    let auto_cell: Arc<OnceLock<Weak<ca::Auto<Meter>>>> = Arc::default();
    let mut eng = ca::Engine::with_source(meter.clone(), Arc::new(api), now.clone());
    eng.on_change = Some(changed.clone());
    eng.line_for = Some({
        let cell = auto_cell.clone();
        Arc::new(move |a: &ca::Account| {
            let auto = cell.get().and_then(Weak::upgrade);
            auto.map_or(0.0, |auto| auto.line_for(a))
        })
    });
    eng.models = Some({
        let cell = auto_cell.clone();
        Arc::new(move || {
            let auto = cell.get().and_then(Weak::upgrade);
            auto.map_or_else(Vec::new, |auto| auto.models())
        })
    });
    if let Err(e) = eng.load() {
        infof!(None, "agent-accounts: 한도 기록을 읽지 못했다: {e}");
    }
    let eng = Arc::new(eng);
    let mut auto = ca::Auto::new(eng.clone(), now);
    id.clone_into(&mut auto.agent);
    auto.on_change = Some(changed);
    auto.notify = Some({
        let me = me.clone();
        Arc::new(move |a: &ca::Alert| {
            if let Some(s) = me.upgrade() {
                s.claude_account_alert(a);
            }
        })
    });
    if let Err(e) = auto.load() {
        infof!(None, "agent-accounts: 자동 전환 설정을 읽지 못했다: {e}");
    }
    let auto = Arc::new(auto);
    let _ = auto_cell.set(Arc::downgrade(&auto));
    Limits { meter, eng, auto }
}

pub(crate) fn init_agent_accounts(cfg: &Config, me: &Weak<Server>) -> Option<AgentLogins> {
    if cfg.data_dir.as_os_str().is_empty() {
        return None;
    }
    let root = cfg.data_dir.join(otter_shared_otterenv::AGENT_ACCOUNTS_DIR);
    let open = |id: &str, spec: Accounts| {
        let kind = match spec.source {
            LoginSource::Named { empty } => LoginKind::Bundle { empty },
            LoginSource::Own(own) => LoginKind::Owned(OwnedShape {
                origin: default_place(cfg, &own)?,
                outside_file: own.outside_file,
                alive: Arc::new(|pid| otter_shared_platform::current().process.alive(pid)),
            }),
        };
        let logins = Logins::open(
            &root.join(id),
            LoginShape {
                file: spec.login_file,
                kind,
            },
            Arc::new(OffsetDateTime::now_utc),
            Arc::new(otter_shared_uuid::new_string),
        );
        if let Err(e) = logins.sweep() {
            infof!(
                None,
                "agent-accounts: 남은 로그인 폴더를 지우지 못했다: {e}"
            );
        }
        let logins = Arc::new(logins);
        let limits = logins
            .owns_logins()
            .then(|| open_limits(cfg, id, &logins, me));
        Some(Desk { logins, limits })
    };
    Some(
        account_agents()
            .into_iter()
            .filter_map(|a| Some((a.id, open(a.id, a.accounts?)?)))
            .collect(),
    )
}

fn default_place(cfg: &Config, own: &OwnLogin) -> Option<PathBuf> {
    if !cfg.claude_home.as_os_str().is_empty() {
        return Some(cfg.claude_home.join(own.default_dir));
    }
    let user_home = std::env::home_dir().filter(|h| !h.as_os_str().is_empty())?;
    let set = std::env::var_os(own.dir_env).unwrap_or_default();
    Some(own.origin(&set.to_string_lossy(), &cfg.data_dir, &user_home))
}

#[derive(Serialize)]
struct AccountsView {
    #[serde(rename = "activeId")]
    active_id: String,
    accounts: Vec<ca::AccountView>,
    #[serde(skip_serializing_if = "Option::is_none")]
    autoswitch: Option<AutoSummary>,
    ranges: &'static BTreeMap<&'static str, ca::AutoRange>,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AddReq {
    alias: String,
    login: String,
    id: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct AgentLaunchReq {
    #[serde(flatten)]
    at: LaunchReq,
    pid: Option<i32>,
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
    } else if err.is(S::NotLoggedIn) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_NOT_LOGGED_IN)
    } else if err.is(S::LoginUnsupported) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_LOGIN_UNSUPPORTED)
    } else if err.is(S::AccountMismatch) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_ACCOUNT_MISMATCH)
    } else if err.is(S::ClaudeLockTimeout) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_LOGIN_BUSY)
    } else if err.is(S::ReloginRequired) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_RELOGIN_REQUIRED)
    } else if err.is(S::NoCandidate) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_NO_CANDIDATE)
    } else if err.is(S::TooSoon) {
        (StatusCode::CONFLICT, apierr::CODE_AGENT_TOO_SOON)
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

async fn view(desk: &Desk) -> Result<AccountsView, Response> {
    let (st, lost) = blocking(&desk.logins, |l| Ok((l.state()?, l.needing_login()?))).await?;
    let mut rows = desk
        .limits
        .as_ref()
        .map(|l| l.eng.rows())
        .unwrap_or_default();
    for (id, row) in &mut rows {
        if row.status == ca::STATUS_NO_CREDENTIALS && !lost.contains(id) {
            row.status.clear();
        }
    }
    for id in lost {
        ca::STATUS_RELOGIN_REQUIRED.clone_into(&mut rows.entry(id).or_default().status);
    }
    let now = OffsetDateTime::now_utc().unix_timestamp();
    Ok(AccountsView {
        accounts: ca::build_views(&st, &rows, now),
        active_id: st.active_id,
        autoswitch: desk.limits.as_ref().map(|l| l.auto.view().into()),
        ranges: &ca::ACCOUNT_RANGES,
    })
}

fn enter(l: &Logins, req: &AddReq) -> Result<(ca::Account, bool), ca::Error> {
    if !l.owns_logins() {
        return Ok((l.add(&req.alias)?, true));
    }
    let want = (!req.id.is_empty()).then_some(req.id.as_str());
    if !req.login.is_empty() {
        return l.add_login(&req.login, want);
    }
    if want.is_some() {
        return Err(ca::Error::with_detail(
            ca::Sentinel::Invalid,
            "id 는 login 과 함께 주세요",
        ));
    }
    l.add_current()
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

    fn desk_for(&self, r: &Req) -> Result<&Desk, Response> {
        let all = self.all_logins()?;
        all.get(r.q(AGENT_PARAM).as_str()).ok_or_else(|| {
            let known: Vec<_> = all.keys().copied().collect();
            invalid(&format!(
                "{AGENT_PARAM} 는 다음 중 하나입니다: {}",
                known.join(", ")
            ))
        })
    }

    fn logins_for(&self, r: &Req) -> Result<&Arc<Logins>, Response> {
        self.desk_for(r).map(|d| &d.logins)
    }

    fn limits_for(&self, r: &Req) -> Result<&Limits, Response> {
        let limits = self.desk_for(r)?.limits.as_ref();
        limits.ok_or_else(|| invalid("한도와 전환이 없는 에이전트입니다"))
    }

    fn all_limits(&self) -> impl Iterator<Item = &Limits> {
        let desks = self.agent_logins.iter().flat_map(BTreeMap::values);
        desks.filter_map(|d| d.limits.as_ref())
    }

    pub fn start_agent_accounts(&self, stop: CancellationToken) {
        for l in self.all_limits() {
            let (eng, auto) = (l.eng.clone(), l.auto.clone());
            let (asking, switching) = (stop.clone(), stop.clone());
            tokio::spawn(async move { eng.run(asking).await });
            tokio::spawn(async move { auto.run(switching).await });
        }
    }

    pub async fn finish_agent_accounts(&self) {
        for l in self.all_limits() {
            l.meter.finish().await;
        }
    }

    pub(crate) fn asks_limits_of(&self, agent: &str) -> bool {
        let desk = self.agent_logins.as_ref().and_then(|all| all.get(agent));
        desk.is_some_and(|d| d.limits.is_some() && d.logins.has_accounts())
    }

    fn agent_accounts_changed(&self) {
        self.refresh_full_topic(TOPIC);
    }

    fn agent_accounts_counted(&self) {
        self.agent_accounts_changed();
        self.mark_state_topics(crate::state_topics::T_ACTIVITY);
    }

    pub(crate) async fn api_agent_accounts_list(&self, r: &mut Req) -> Response {
        let all = tri!(self.all_logins());
        if !r.q(AGENT_PARAM).is_empty() {
            return ok_json(&tri!(view(tri!(self.desk_for(r))).await));
        }
        let mut out = BTreeMap::new();
        for (id, desk) in all {
            out.insert(*id, tri!(view(desk).await));
        }
        ok_json(&out)
    }

    pub(crate) async fn api_agent_accounts_installed(&self, _r: &mut Req) -> Response {
        tri!(self.all_logins());
        let Some(srv) = self.arc() else {
            return internal();
        };
        let found = off_thread(move || {
            let agents = account_agents().into_iter();
            agents
                .map(|a| (a.id, srv.home_installed(a)))
                .collect::<BTreeMap<_, _>>()
        });
        match found.await {
            Some(found) => ok_json(&found),
            None => internal(),
        }
    }

    pub(crate) async fn api_agent_accounts_add(&self, r: &mut Req) -> Response {
        let desk = tri!(self.desk_for(r));
        let req: AddReq = tri!(read_json_body(r).await);
        let (account, created) = tri!(blocking(&desk.logins, move |l| enter(l, &req)).await);
        if let Some(l) = &desk.limits {
            l.eng.wake();
        }
        self.agent_accounts_counted();
        ok_json(&AddBody { account, created })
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
        self.agent_accounts_counted();
        ok_json(&OK)
    }

    pub(crate) async fn api_agent_accounts_switch(&self, r: &mut Req) -> Response {
        let limits = tri!(self.limits_for(r));
        let req: SwitchReq = tri!(read_json_body(r).await);
        let result = tri!(limits.eng.switch(&req.into()).await.map_err(|e| fail(&e)));
        if !result.no_op {
            limits.eng.wake();
        }
        self.agent_accounts_changed();
        ok_json(&result)
    }

    pub(crate) async fn api_agent_accounts_refresh(&self, r: &mut Req) -> Response {
        let limits = tri!(self.limits_for(r));
        let req: IdReq = tri!(read_json_body(r).await);
        tri!(limits.eng.fetch_now(&req.id).await.map_err(|e| fail(&e)));
        ok_json(&OK)
    }

    pub(crate) async fn api_agent_accounts_history(&self, r: &mut Req) -> Response {
        let desk = tri!(self.desk_for(r));
        tri!(self.limits_for(r));
        let Some(limit) = history_limit(&r.q("limit")) else {
            return invalid("limit 은 1~1000 입니다");
        };
        let entries = tri!(blocking(&desk.logins, move |l| l.history(limit)).await);
        ok_json(&Entries { entries })
    }

    pub(crate) async fn api_agent_accounts_autoswitch_get(&self, r: &mut Req) -> Response {
        ok_json(&tri!(self.limits_for(r)).auto.view())
    }

    pub(crate) async fn api_agent_accounts_autoswitch_put(&self, r: &mut Req) -> Response {
        let desk = tri!(self.desk_for(r));
        let auto = tri!(self.limits_for(r)).auto.clone();
        let raw: RawMessage = tri!(read_json_body(r).await);
        ok_json(&tri!(
            blocking(&desk.logins, move |_| auto.put(&raw.0)).await
        ))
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
        let AgentLaunchReq { at, pid } = tri!(read_json_body(r).await);
        self.prune_login_tabs(logins).await;
        let Launch { resolution, login } =
            tri!(blocking(logins, move |l| l.launch(&at.tool_id, &at.cwd, pid)).await);
        ok_json(&LaunchBody {
            resolution,
            login_file: login.map(|p| p.to_string_lossy().into_owned()),
        })
    }
}
