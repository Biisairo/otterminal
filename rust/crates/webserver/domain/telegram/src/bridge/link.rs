use serde_json::json;

use super::{Bridge, HTTP_TOO_MANY};
use crate::client::{Error, POLL_TIMEOUT};

const HTTP_UNAUTHORIZED: i64 = 401;
const HTTP_NOT_FOUND: i64 = 404;
const HTTP_CONFLICT: i64 = 409;
const HTTP_SERVER_ERROR: i64 = 500;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Link {
    Connected,
    TokenRejected,
    Conflict,
    Unreachable,
}

impl Link {
    pub fn key(self) -> &'static str {
        match self {
            Link::Connected => "connected",
            Link::TokenRejected => "token_rejected",
            Link::Conflict => "conflict",
            Link::Unreachable => "unreachable",
        }
    }

    fn of(e: &Error) -> Option<Link> {
        match e.api().map(|a| a.code) {
            Some(HTTP_UNAUTHORIZED | HTTP_NOT_FOUND) => Some(Link::TokenRejected),
            Some(HTTP_CONFLICT) => Some(Link::Conflict),
            Some(HTTP_TOO_MANY) => None,
            _ => Some(Link::Unreachable),
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TestError {
    NotReady,
    TokenRejected,
    Refused,
    Unreachable,
}

impl TestError {
    fn of(e: &Error) -> TestError {
        match e.api().map(|a| a.code) {
            Some(HTTP_UNAUTHORIZED | HTTP_NOT_FOUND) => TestError::TokenRejected,
            Some(code) if code < HTTP_SERVER_ERROR => TestError::Refused,
            _ => TestError::Unreachable,
        }
    }
}

impl Bridge {
    pub fn link(&self) -> Option<Link> {
        let c = self.st.config();
        let g = self.link.lock().unwrap_or_else(|p| p.into_inner());
        g.as_ref()
            .filter(|(token, _)| c.enabled && !c.token.is_empty() && *token == c.token)
            .map(|(_, link)| *link)
    }

    pub fn config_changed(&self) {
        self.repoll.notify_one();
    }

    pub(super) fn poll_secs(&self) -> i64 {
        match self.link() {
            Some(Link::Connected | Link::Conflict) => POLL_TIMEOUT.as_secs() as i64,
            _ => 0,
        }
    }

    pub(super) fn polled<T>(&self, token: &str, res: &Result<T, Error>) {
        let link = match res {
            Ok(_) => Some(Link::Connected),
            Err(e) => Link::of(e),
        };
        let Some(link) = link else {
            return;
        };
        let next = Some((token.to_owned(), link));
        {
            let mut g = self.link.lock().unwrap_or_else(|p| p.into_inner());
            if *g == next {
                return;
            }
            *g = next;
        }
        self.host.link_changed();
    }

    pub async fn send_test(&self) -> Result<(), TestError> {
        let Some(c) = self.active() else {
            return Err(TestError::NotReady);
        };
        let p = json!({"chat_id": c.user_id, "text": self.tx().test_alarm});
        self.call(&c, "sendMessage", &p)
            .await
            .map_err(|e| TestError::of(&e))
    }
}

#[cfg(test)]
mod tests;
