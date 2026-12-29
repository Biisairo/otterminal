use std::fs;
use std::io;
use std::path::Path;

use base64::Engine;
use base64::prelude::BASE64_URL_SAFE_NO_PAD;
use otter_webserver_domain_claudeacct::{Account, Error, Sentinel};
use serde::Deserialize;
use serde::de::{DeserializeOwned, IgnoredAny};

const MANAGED_MODE: &str = "chatgpt";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Identity {
    pub user: String,
    pub space: String,
    pub email: String,
    pub plan: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Refusal {
    Missing,
    NotManaged,
    Several,
    Unreadable,
}

impl Identity {
    pub(crate) fn owns(&self, a: &Account) -> bool {
        a.account_uuid == self.user && a.org_uuid == self.space
    }
}

impl From<Refusal> for Error {
    fn from(r: Refusal) -> Self {
        let (s, text) = match r {
            Refusal::Missing => (
                Sentinel::NotLoggedIn,
                "로그인한 계정이 없습니다. 먼저 로그인하세요",
            ),
            Refusal::NotManaged => (
                Sentinel::LoginUnsupported,
                "API 키 같은 다른 방법으로 로그인한 상태라 등록할 수 없습니다. ChatGPT 계정으로 로그인하세요",
            ),
            Refusal::Several => (
                Sentinel::LoginUnsupported,
                "로그인이 둘 이상 들어 있어 등록할 수 없습니다",
            ),
            Refusal::Unreadable => (
                Sentinel::LoginUnsupported,
                "로그인한 사용자와 작업 공간을 읽을 수 없어 등록할 수 없습니다",
            ),
        };
        Error::tagged(s, text.to_owned())
    }
}

#[derive(Deserialize)]
struct Document {
    #[serde(default)]
    auth_mode: Option<String>,
    #[serde(default, rename = "OPENAI_API_KEY")]
    api_key: Option<IgnoredAny>,
    #[serde(default)]
    tokens: Option<Tokens>,
    #[serde(default)]
    other_sessions: Option<Vec<IgnoredAny>>,
}

#[derive(Deserialize)]
struct Tokens {
    id_token: String,
    refresh_token: String,
    #[serde(default)]
    account_id: Option<String>,
}

#[derive(Deserialize)]
struct Claims {
    #[serde(default)]
    email: Option<String>,
    #[serde(default, rename = "https://api.openai.com/profile")]
    profile: Option<Profile>,
    #[serde(default, rename = "https://api.openai.com/auth")]
    auth: Option<Auth>,
}

#[derive(Deserialize)]
struct Profile {
    #[serde(default)]
    email: Option<String>,
}

#[derive(Deserialize)]
struct Auth {
    #[serde(default)]
    chatgpt_user_id: Option<String>,
    #[serde(default)]
    user_id: Option<String>,
    #[serde(default)]
    chatgpt_account_id: Option<String>,
    #[serde(default)]
    chatgpt_plan_type: Option<String>,
}

pub(crate) fn read(path: &Path) -> Result<Identity, Refusal> {
    match fs::read(path) {
        Ok(raw) => identify(&raw),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Err(Refusal::Missing),
        Err(_) => Err(Refusal::Unreadable),
    }
}

pub(crate) fn identify(raw: &[u8]) -> Result<Identity, Refusal> {
    let doc: Document = serde_json::from_slice(raw).map_err(|_| Refusal::Unreadable)?;
    let managed = match &doc.auth_mode {
        Some(mode) => mode == MANAGED_MODE,
        None => doc.api_key.is_none(),
    };
    if !managed {
        return Err(Refusal::NotManaged);
    }
    if doc.other_sessions.is_some_and(|s| !s.is_empty()) {
        return Err(Refusal::Several);
    }
    let tokens = doc.tokens.ok_or(Refusal::Missing)?;
    if tokens.refresh_token.is_empty() {
        return Err(Refusal::Unreadable);
    }
    owner(tokens).ok_or(Refusal::Unreadable)
}

pub(crate) fn claims<T: DeserializeOwned>(token: &str) -> Option<T> {
    let payload = token.split('.').nth(1)?;
    let payload = BASE64_URL_SAFE_NO_PAD
        .decode(payload.trim_end_matches('='))
        .ok()?;
    serde_json::from_slice(&payload).ok()
}

fn owner(tokens: Tokens) -> Option<Identity> {
    let claims: Claims = claims(&tokens.id_token)?;
    let auth = claims.auth?;
    let filled = |v: Option<String>| v.filter(|v| !v.is_empty());
    Some(Identity {
        user: filled(auth.chatgpt_user_id).or(filled(auth.user_id))?,
        space: filled(tokens.account_id).or(filled(auth.chatgpt_account_id))?,
        email: filled(claims.email)
            .or(claims.profile.and_then(|p| p.email))
            .unwrap_or_default(),
        plan: auth.chatgpt_plan_type.unwrap_or_default(),
    })
}
