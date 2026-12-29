use std::fs;
use std::path::Path;
use std::sync::Arc;

use otter_gocompat::time::GoTime;
use otter_webserver_domain_claudeacct::Account;
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use time::OffsetDateTime;

use crate::client::Renewed;
use crate::identity::{claims, identify};

const TOKENS: &str = "tokens";
const ID: &str = "id_token";
const ACCESS: &str = "access_token";
const REFRESH: &str = "refresh_token";
const MADE_BY: &str = "oauth_provenance";
const RENEWED_AT: &str = "last_refresh";
const FINGERPRINT_LEN: usize = 12;

#[derive(Clone, Default)]
struct Parts {
    doc: Value,
    space: String,
}

#[derive(Clone, Default)]
pub struct Login(Arc<Parts>);

#[derive(Deserialize)]
struct Lifetime {
    exp: i64,
}

pub(crate) fn fingerprint(token: &str) -> String {
    if token.is_empty() {
        return String::new();
    }
    hex::encode(Sha256::digest(token.as_bytes()))[..FINGERPRINT_LEN].to_owned()
}

impl Login {
    pub(crate) fn parse(raw: &[u8]) -> Option<Self> {
        let who = identify(raw).ok()?;
        Some(Self(Arc::new(Parts {
            doc: serde_json::from_slice(raw).ok()?,
            space: who.space,
        })))
    }

    pub(crate) fn read(path: &Path, a: &Account) -> Option<Self> {
        let raw = fs::read(path).ok()?;
        identify(&raw).ok().filter(|who| who.owns(a))?;
        Self::parse(&raw)
    }

    fn token(&self, key: &str) -> &str {
        self.0.doc[TOKENS][key].as_str().unwrap_or_default()
    }

    pub(crate) fn access(&self) -> &str {
        self.token(ACCESS)
    }

    pub(crate) fn refresh(&self) -> &str {
        self.token(REFRESH)
    }

    pub(crate) fn space(&self) -> &str {
        &self.0.space
    }

    pub(crate) fn made_by(&self, key: &str) -> Option<&str> {
        self.0.doc[TOKENS][MADE_BY][key].as_str()
    }

    pub(crate) fn expires_at(&self) -> Option<i64> {
        claims::<Lifetime>(self.access()).map(|c| c.exp)
    }

    pub(crate) fn expired(&self, now: OffsetDateTime) -> bool {
        self.expires_at()
            .is_some_and(|at| at <= now.unix_timestamp())
    }

    pub(crate) fn same_tokens(&self, other: &Self) -> bool {
        self.access() == other.access() && self.refresh() == other.refresh()
    }

    pub(crate) fn renewed(&self, got: &Renewed, now: OffsetDateTime) -> Self {
        let mut next = Parts::clone(&self.0);
        for (key, value) in [
            (ID, &got.id_token),
            (ACCESS, &got.access_token),
            (REFRESH, &got.refresh_token),
        ] {
            if !value.is_empty() {
                next.doc[TOKENS][key] = json!(value);
            }
        }
        next.doc[RENEWED_AT] = json!(GoTime(now));
        Self(Arc::new(next))
    }

    pub(crate) fn text(&self) -> serde_json::Result<Vec<u8>> {
        serde_json::to_vec_pretty(&self.0.doc)
    }
}
