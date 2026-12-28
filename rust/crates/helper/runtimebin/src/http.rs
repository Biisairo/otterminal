//! 서버 주소, HTTP 왕복, 응답 → 종료 코드 (REFACTOR3_DEDUP_GO_SRS FR-RDG-20·21).

use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::Duration;

use otter_gocompat::json::{self, RawMessage};
use otter_gocompat::neturl_err::{self, UrlError};
use otter_shared_otterenv as otterenv;
use otter_shared_serverconf as serverconf;
use serde::Deserialize;
use serde_json::Value;

use crate::budgets::HTTP_DEFAULT_BUDGET;
use crate::ctx::{Ctx, Env, errf};

/// HTTP 한 번의 결과. Go `(status, body, err)` 와 같다 — 본문을 읽다 실패하면 셋이 모두 찬다.
pub(crate) struct HttpOut {
    pub status: u16,
    pub body: Vec<u8>,
    pub err: Option<String>,
    /// Go `net.Error.Timeout()` — 예산 안에 끝나지 않았다.
    pub timeout: bool,
    /// Go `errors.Is(err, ECONNREFUSED)` — 서버가 연결을 거부했다.
    pub refused: bool,
}

impl HttpOut {
    pub fn ok(status: u16, body: &[u8]) -> Self {
        Self {
            status,
            body: body.to_vec(),
            err: None,
            timeout: false,
            refused: false,
        }
    }
    pub(crate) fn failed(err: String) -> Self {
        Self {
            status: 0,
            body: Vec::new(),
            err: Some(err),
            timeout: false,
            refused: false,
        }
    }
}

/// 이 셸이 붙을 서버 주소다 (HOT_REBIND_SRS FR-HRB-12·13·14). 주소 파일 → `server.json` →
/// 기본값 순서이고 요청마다 다시 읽는다. 샌드박스 컨테이너 안은 마운트된 주소 파일, 없으면
/// 기동 때 심은 `OTTERMINAL_PORT` 다.
pub(crate) fn server_addr(env: &Env) -> (String, String) {
    if env.get(otterenv::ENV_HOST) == otterenv::CONTAINER_HOST {
        if let Some((_, p)) = serverconf::read_addr_file(&container_addr_file(env)) {
            return (otterenv::CONTAINER_HOST.to_owned(), p);
        }
        let port = env.get(otterenv::ENV_PORT);
        let port = if port.is_empty() {
            otterenv::DEFAULT_PORT.to_owned()
        } else {
            port
        };
        return (otterenv::CONTAINER_HOST.to_owned(), port);
    }
    let home = helper_home(env);
    let home = Path::new(&home);
    if let Some(hp) = serverconf::read_addr(home) {
        return hp;
    }
    let getenv = |k: &str| env.get(k);
    let conf = serverconf::resolve(&serverconf::Inputs {
        home,
        getenv: Some(&getenv),
        ..Default::default()
    });
    (conf.host.value, conf.port.value)
}

fn container_addr_file(env: &Env) -> PathBuf {
    env.container_addr_file.clone().unwrap_or_else(|| {
        PathBuf::from(otter_gocompat::path::join(&[
            otterenv::CONTAINER_ADDR_DIR,
            serverconf::ADDR_FILE_NAME,
        ]))
    })
}

/// 인스턴스 홈이다. 서버가 셸에 `OTTERMINAL_HOME` 을 넣는다. 없으면 기본 홈이다.
pub(crate) fn helper_home(env: &Env) -> String {
    let h = env.get(otterenv::ENV_HOME);
    if !h.is_empty() {
        return h;
    }
    if let Some(fb) = &env.fallback_home {
        return fb.to_string_lossy().into_owned();
    }
    let user = user_home_dir(env);
    if user.is_empty() {
        return String::new();
    }
    otter_gocompat::filepath::join(&[user.as_str(), otterenv::DEFAULT_HOME_DIR])
}

/// Go `os.UserHomeDir` — 비어 있으면 실패다.
pub(crate) fn user_home_dir(env: &Env) -> String {
    if cfg!(windows) {
        env.get("USERPROFILE")
    } else {
        env.get("HOME")
    }
}

pub(crate) fn base_url(env: &Env) -> String {
    let (h, p) = server_addr(env);
    otterenv::base_url(&h, &p)
}

/// 이 셸이 속한 도구다. runtimebin 안에서 도구 식별자를 읽는 유일한 자리다.
pub(crate) fn self_tool_id(env: &Env) -> String {
    env.get(otterenv::ENV_TOOL_ID)
}

/// 요청 하나. budget 이 0 이면 공용 예산(10초)이다.
pub(crate) fn http_do(
    method: &str,
    url: &str,
    body: Option<Vec<u8>>,
    json_ct: bool,
    budget: Duration,
) -> HttpOut {
    let budget = if budget.is_zero() {
        HTTP_DEFAULT_BUDGET
    } else {
        budget
    };
    let rt = match tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
    {
        Ok(rt) => rt,
        Err(e) => return HttpOut::failed(UrlError::new(method, url, e.to_string()).to_string()),
    };
    rt.block_on(send(method, url, body, json_ct, budget))
}

async fn send(
    method: &str,
    url: &str,
    body: Option<Vec<u8>>,
    json_ct: bool,
    budget: Duration,
) -> HttpOut {
    // reqwest 의 rustls-no-provider 는 프로세스 공통 암호 공급자를 요구한다. 이미 있으면 그대로 쓴다.
    let _ = rustls::crypto::ring::default_provider().install_default();
    let failed = |e: reqwest::Error| {
        let refused = conn_refused(&e);
        let told = if refused {
            refused_text(url)
        } else {
            UrlError::from_reqwest(method, url, &e).to_string()
        };
        HttpOut {
            timeout: e.is_timeout(),
            refused,
            ..HttpOut::failed(told)
        }
    };
    let client = match reqwest::Client::builder()
        .timeout(budget)
        .redirect(neturl_err::redirect_policy())
        .no_proxy()
        .build()
    {
        Ok(c) => c,
        Err(e) => return failed(e),
    };
    let m = reqwest::Method::from_bytes(method.as_bytes()).unwrap_or(reqwest::Method::GET);
    let mut req = client.request(m, url);
    if json_ct {
        req = req.header(reqwest::header::CONTENT_TYPE, "application/json");
    }
    if let Some(b) = body {
        req = req.body(b);
    }
    let mut res = match req.send().await {
        Ok(r) => r,
        Err(e) => return failed(e),
    };
    let status = res.status().as_u16();
    let mut data = Vec::new();
    loop {
        match res.chunk().await {
            Ok(Some(c)) => data.extend_from_slice(&c),
            Ok(None) => break,
            Err(e) => {
                return HttpOut {
                    status,
                    body: data,
                    err: Some(neturl_err::body_error(&e)),
                    timeout: e.is_timeout(),
                    refused: false,
                };
            }
        }
    }
    HttpOut::ok(status, &data)
}

fn refused_text(url: &str) -> String {
    let base = url.split('/').take(3).collect::<Vec<_>>().join("/");
    format!("서버가 돌고 있지 않습니다 ({base}) — otterminal start 로 켜세요")
}

fn conn_refused(e: &reqwest::Error) -> bool {
    let mut cur: Option<&(dyn std::error::Error + 'static)> = Some(e);
    while let Some(x) = cur {
        if x.downcast_ref::<std::io::Error>()
            .is_some_and(|io| io.kind() == std::io::ErrorKind::ConnectionRefused)
        {
            return true;
        }
        cur = x.source();
    }
    false
}

/// JSON 본문을 싣는 요청이다.
pub(crate) fn http_json_within(method: &str, url: &str, body: &Value, budget: Duration) -> HttpOut {
    match json::marshal(body) {
        Ok(buf) => http_do(method, url, Some(buf), true, budget),
        Err(e) => HttpOut::failed(e.to_string()),
    }
}

pub(crate) fn http_post_json_within(url: &str, body: &Value, budget: Duration) -> HttpOut {
    http_json_within("POST", url, body, budget)
}

pub(crate) fn http_post_json(url: &str, body: &Value) -> HttpOut {
    http_post_json_within(url, body, Duration::ZERO)
}

pub(crate) fn http_get_within(url: &str, budget: Duration) -> HttpOut {
    http_do("GET", url, None, false, budget)
}

pub(crate) fn http_get(url: &str) -> HttpOut {
    http_get_within(url, Duration::ZERO)
}

// ── 응답 → 종료 코드 ──────────────────────────────────

pub(crate) type OnErr<'r> = Box<dyn FnMut(&mut Ctx<'_>, &str) -> i32 + 'r>;
type Accept = fn(u16) -> bool;
type Refuse<'r> = Box<dyn FnMut(&mut Ctx<'_>, u16, &[u8]) -> i32 + 'r>;

/// 한 종단의 응답 해석이다.
pub(crate) struct ExitRule<'r> {
    /// 연결 실패 줄의 머리다: "<prefix>: <err>" 를 쓰고 1.
    pub prefix: &'r str,
    /// 있으면 prefix 대신 이것이 연결 실패를 답한다.
    pub on_err: Option<OnErr<'r>>,
    /// `None` 이면 2xx 가 성공이다.
    pub ok: Option<Accept>,
    /// 성공이 아닌 상태를 답한다. 돌려준 값이 종료 코드다.
    pub refuse: Refuse<'r>,
}

/// HTTP 결과 하나를 종료 코드로 옮긴다. `Ok(본문)` 일 때만 호출자가 이어 읽는다.
pub(crate) fn http_exit(
    ctx: &mut Ctx<'_>,
    r: HttpOut,
    mut rule: ExitRule<'_>,
) -> Result<Vec<u8>, i32> {
    if let Some(e) = r.err {
        if let Some(on_err) = rule.on_err.as_mut() {
            return Err(on_err(ctx, &e));
        }
        errf!(ctx, "{}: {}\n", rule.prefix, e);
        return Err(1);
    }
    let accept = rule.ok.unwrap_or(is_2xx);
    if !accept(r.status) {
        return Err((rule.refuse)(ctx, r.status, &r.body));
    }
    Ok(r.body)
}

pub(crate) fn is_2xx(status: u16) -> bool {
    (200..300).contains(&status)
}

/// `/api/commands` 계열의 성공 판정이다 — 400 미만을 성공으로 읽는다.
pub(crate) fn below_400(status: u16) -> bool {
    status < 400
}

/// 거절을 찍고 1 로 끝나는 refuse 다.
pub(crate) fn refuse_with<'r>(render: impl Fn(&mut dyn Write, u16, &[u8]) + 'r) -> Refuse<'r> {
    Box::new(move |ctx: &mut Ctx<'_>, st, b| {
        render(ctx.err, st, b);
        1
    })
}

/// 2xx 가 성공이고, 거절은 [`print_refusal`] 한 줄이다 (FR-OPT-9-2).
pub(crate) fn api_rule(prefix: &str) -> ExitRule<'_> {
    ExitRule {
        prefix,
        on_err: None,
        ok: None,
        refuse: refuse_with(move |w, st, b| print_refusal(w, prefix, st, b)),
    }
}

/// apiRule 로 결과 하나를 옮긴다.
pub(crate) fn api_result(ctx: &mut Ctx<'_>, r: HttpOut) -> Result<Vec<u8>, i32> {
    http_exit(ctx, r, api_rule("otterctl"))
}

/// 서버 거절 본문의 세 방언을 한 번에 읽은 것이다. 필드를 날것으로 두고 렌더러가 자기가
/// 쓰는 것만 푼다.
#[derive(Default, Deserialize)]
#[serde(default, rename = "runtimebin.refusal")]
pub(crate) struct Refusal {
    pub error: Option<RawMessage>,
    pub detail: Option<RawMessage>,
    pub code: Option<RawMessage>,
    pub message: Option<RawMessage>,
}

/// 본문이 JSON 객체(또는 null)일 때만 `Some` 이다.
pub(crate) fn parse_refusal(raw: &[u8]) -> Option<Refusal> {
    json::unmarshal::<Option<Refusal>>(raw)
        .ok()
        .map(Option::unwrap_or_default)
}

/// 날것 필드 하나를 푼다. 필드가 없으면 성공이고 기본값이다.
pub(crate) fn take_field<T: serde::de::DeserializeOwned + Default>(
    f: &Option<RawMessage>,
) -> Option<T> {
    match f {
        None => Some(T::default()),
        Some(m) if m.0.is_empty() => Some(T::default()),
        Some(m) => json::unmarshal::<Option<T>>(&m.0)
            .ok()
            .map(Option::unwrap_or_default),
    }
}

pub(crate) fn print_refusal(w: &mut dyn Write, prefix: &str, status: u16, raw: &[u8]) {
    let told = parse_refusal(raw).and_then(|r| {
        let field = |f| take_field::<String>(f).filter(|s| !s.is_empty());
        if let Some(e) = field(&r.error) {
            return Some(match code_text(&e) {
                Some(t) => format!("{t} ({e})"),
                None => e,
            });
        }
        match (field(&r.code), field(&r.message)) {
            (Some(c), Some(m)) => Some(match code_text(&c) {
                Some(t) => format!("{t} ({c}: {m})"),
                None => format!("{m} ({c})"),
            }),
            (Some(c), None) => Some(match code_text(&c) {
                Some(t) => format!("{t} ({c})"),
                None => c,
            }),
            (None, m) => m,
        }
    });
    let text = clean(&told.unwrap_or_else(|| plain_text(status, raw)));
    let _ = writeln!(w, "{prefix}: {text}");
}

fn plain_text(status: u16, raw: &[u8]) -> String {
    let body = String::from_utf8_lossy(raw);
    let body = body.trim();
    if let Some(max) = body.strip_prefix("name_too_long: max ") {
        return format!("이름이 너무 깁니다 — {max}자까지 쓸 수 있습니다");
    }
    if let Some(action) = body.strip_prefix("unknown action: ") {
        return format!("모르는 action 입니다: {action}");
    }
    match body {
        "" => format!("서버 오류 {status}"),
        b if b.starts_with(['{', '[']) => format!("서버 오류 {status}: {b}"),
        b => b.to_owned(),
    }
}

fn code_text(code: &str) -> Option<&'static str> {
    Some(match code {
        "edge_unavailable" => "이 서버에서 간선을 쓸 수 없습니다 — 노드 인증서를 읽지 못했습니다",
        "edge_port_closed" => "노드 포트가 닫혀 있습니다 — 설정의 간선에서 노드 포트 열기를 켜세요",
        "edge_addr_required" => "상대가 접속할 이 기기의 주소가 필요합니다 — --addr 로 주세요",
        "edge_self" => "이 기기가 만든 초대 코드입니다 — 다른 기기에서 넣으세요",
        "edge_invite_invalid" => {
            "초대 코드의 모양이 틀렸습니다 — 코드를 처음부터 끝까지 다시 복사하세요"
        }
        "edge_no_invite" => {
            "상대에 살아 있는 초대가 없습니다 — 만료됐거나 이미 쓰였으니 새 초대를 받으세요"
        }
        "edge_token_invalid" => {
            "초대가 맞지 않습니다 — 상대가 가장 최근에 만든 코드인지 확인하세요"
        }
        "edge_fingerprint_mismatch" => {
            "그 주소의 노드가 초대를 만든 노드와 다릅니다 — 새 초대를 받으세요"
        }
        "edge_unreachable" => {
            "상대 노드에 닿지 못했습니다 — 상대가 켜져 있는지, 노드 포트·주소·방화벽이 맞는지 확인하세요"
        }
        "edge_rejected" => {
            "상대 노드가 받지 않았습니다 — 상대의 Otterminal 을 새 판으로 올린 뒤 다시 하세요"
        }
        "edge_not_found" => "그 간선이 없습니다 — otterctl edges 로 확인하세요",
        "edge_not_edge" => "상대가 간선을 지웠습니다 — 필요하면 새 초대로 다시 맺으세요",
        "edge_ambiguous" => "지문 앞자리가 간선 둘 이상에 맞습니다 — 더 길게 넣으세요",
        "edge_rate_limited" => "요청이 너무 잦습니다 — 1분 뒤 다시 하세요",
        "edge_daemon_restart" => "간선을 쓰려면 데몬을 다시 시작해야 합니다",
        "edge_addr_unknown" => {
            "상대의 주소를 모릅니다 — 상대의 노드 포트를 켜거나 설정의 간선에서 주소를 넣으세요"
        }
        "edge_peer_outdated" => "상대의 Otterminal 이 옛 판입니다 — 상대를 업데이트하세요",
        "edge_already_edge" => "이미 간선을 맺은 노드입니다",
        "unknown_item" => "그런 항목이 없습니다 — otterctl todo 로 id 를 확인하세요",
        "item_not_ready" => "선행 항목이 끝나지 않아 doing·done 으로 바꿀 수 없습니다",
        "dependency_cycle" => "선행 항목이 서로를 기다리게 됩니다 — --after 를 확인하세요",
        "reason_required" => "blocked 에는 --reason 이 필요합니다",
        "bad_title" => "제목이 비었거나 너무 깁니다",
        "already_delegated" => "이미 맡긴 항목입니다",
        "delegated_item" => {
            "맡은 항목은 통째로 다시 맡길 수 없습니다 — 나누려면 새 항목을 만드세요"
        }
        _ => return None,
    })
}

pub(crate) fn clean(s: &str) -> String {
    otter_shared_termtext::strip(s)
}
