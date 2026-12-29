use std::time::Duration;

use futures_util::future::BoxFuture;
use otter_webserver_domain_claudeacct::{self as ca, Error, HttpStatusError, Reply, Sentinel};
use reqwest::Method;
use serde::Deserialize;
use serde_json::{Value, json};

use crate::Login;

const LIMITS_BASE: &str = "https://chatgpt.com/backend-api";
const LIMITS_PATH: &str = "/wham/usage";
const LIMITS_WAIT: Duration = Duration::from_secs(10);
const ISSUER: &str = "https://auth.openai.com";
const TOKEN_PATH: &str = "/oauth/token";
const CLIENT_ID: &str = "app_EMoamEEZ73f0CkXaXp7hrann";
const RENEW_WAIT: Duration = Duration::from_secs(45);
const SPACE_HEADER: &str = "chatgpt-account-id";
const JSON: (&str, &str) = ("Content-Type", "application/json");

const UNAUTHORIZED: u16 = 401;
const BAD_REQUEST: u16 = 400;
const INVALID_GRANT: &str = "invalid_grant";
const DEAD_TOKENS: &[&str] = &[
    "refresh_token_expired",
    "refresh_token_reused",
    "refresh_token_invalidated",
];

#[derive(Clone, Default, Deserialize)]
#[serde(default)]
pub struct Renewed {
    pub id_token: String,
    pub access_token: String,
    pub refresh_token: String,
}

pub trait LoginApi: Send + Sync {
    fn limits<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Vec<u8>, Error>>;
    fn renew<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Renewed, Error>>;
}

pub struct Client {
    base: String,
    http: ca::Client,
}

fn is_ok(r: &Reply) -> bool {
    (200..300).contains(&r.status)
}

fn refused(r: Reply) -> Error {
    HttpStatusError {
        status: r.status,
        retry_after: r.retry_after,
    }
    .into()
}

fn code_of(body: &[u8]) -> String {
    let v: Value = serde_json::from_slice(body).unwrap_or_default();
    [&v["error"], &v["error"]["code"], &v["code"]]
        .into_iter()
        .find_map(Value::as_str)
        .unwrap_or_default()
        .to_ascii_lowercase()
}

fn is_final(r: &Reply) -> bool {
    let code = code_of(&r.body);
    r.status == UNAUTHORIZED
        || DEAD_TOKENS.contains(&code.as_str())
        || (r.status == BAD_REQUEST && code == INVALID_GRANT)
}

impl Client {
    pub fn new(base: &str, user_agent: &str) -> Self {
        Self {
            base: base.trim_end_matches('/').to_owned(),
            http: ca::Client {
                user_agent: user_agent.to_owned(),
                ..ca::Client::default()
            },
        }
    }

    pub(crate) fn limits_url(&self) -> String {
        let base = if self.base.is_empty() {
            LIMITS_BASE
        } else {
            &self.base
        };
        format!("{base}{LIMITS_PATH}")
    }

    pub(crate) fn token_url(&self, login: &Login) -> String {
        let base = if self.base.is_empty() {
            login.made_by("issuer").unwrap_or(ISSUER)
        } else {
            &self.base
        };
        format!("{}{TOKEN_PATH}", base.trim_end_matches('/'))
    }

    async fn ask_limits(&self, login: &Login) -> Result<Vec<u8>, Error> {
        let bearer = format!("Bearer {}", login.access());
        let headers = [
            ("Authorization", bearer.as_str()),
            (SPACE_HEADER, login.space()),
        ];
        let url = self.limits_url();
        let r = self
            .http
            .send(Method::GET, url, &headers, None, LIMITS_WAIT)
            .await?;
        if is_ok(&r) {
            Ok(r.body)
        } else {
            Err(refused(r))
        }
    }

    async fn ask_renewal(&self, login: &Login) -> Result<Renewed, Error> {
        let body = json!({
            "grant_type": "refresh_token",
            "refresh_token": login.refresh(),
            "client_id": login.made_by("client_id").unwrap_or(CLIENT_ID),
        });
        let url = self.token_url(login);
        let body = Some(body.to_string().into_bytes());
        let r = self
            .http
            .send(Method::POST, url, &[JSON], body, RENEW_WAIT)
            .await?;
        if !is_ok(&r) {
            return Err(if is_final(&r) {
                Sentinel::ReloginRequired.into()
            } else {
                refused(r)
            });
        }
        serde_json::from_slice::<Renewed>(&r.body)
            .ok()
            .filter(|got| !got.access_token.is_empty() || !got.refresh_token.is_empty())
            .ok_or_else(|| Error::new("토큰 갱신의 응답을 읽을 수 없습니다"))
    }
}

impl LoginApi for Client {
    fn limits<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Vec<u8>, Error>> {
        Box::pin(self.ask_limits(login))
    }

    fn renew<'a>(&'a self, login: &'a Login) -> BoxFuture<'a, Result<Renewed, Error>> {
        Box::pin(self.ask_renewal(login))
    }
}
