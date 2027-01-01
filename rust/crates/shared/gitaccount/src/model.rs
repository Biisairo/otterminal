use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::error::Error;

pub const COLORS: [&str; 8] = [
    "acct-1", "acct-2", "acct-3", "acct-4", "acct-5", "acct-6", "acct-7", "acct-8",
];
const DEFAULT_GIT_HOST: &str = "github.com";
const TEXT_MAX: usize = 200;
const LABEL: &str = "계정 이름";
const AUTHOR: &str = "커밋 작성자 이름";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub label: String,
    pub name: String,
    pub email: String,
    pub username: String,
    pub hosts: Vec<String>,
    pub color: String,
    pub public_key: String,
    pub has_password: bool,
    pub has_gh_token: bool,
}

impl Account {
    pub fn author(&self) -> &str {
        if self.name.is_empty() {
            &self.label
        } else {
            &self.name
        }
    }

    pub fn serves(&self, host: &str) -> bool {
        let host = host.to_lowercase();
        self.hosts.contains(&host)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Book {
    pub default_id: String,
    pub default_host: String,
    pub accounts: Vec<Account>,
    pub folders: BTreeMap<String, String>,
    pub tabs: BTreeMap<String, String>,
}

impl Book {
    pub fn find(&self, id: &str) -> Option<&Account> {
        self.accounts.iter().find(|a| a.id == id)
    }

    pub(crate) fn find_mut(&mut self, id: &str) -> Result<&mut Account, Error> {
        self.accounts
            .iter_mut()
            .find(|a| a.id == id)
            .ok_or(Error::NotFound)
    }

    pub(crate) fn free_color(&self) -> String {
        COLORS
            .iter()
            .find(|c| !self.accounts.iter().any(|a| a.color == **c))
            .unwrap_or(&COLORS[self.accounts.len() % COLORS.len()])
            .to_string()
    }

    pub(crate) fn settle(&mut self) {
        let known: Vec<String> = self.accounts.iter().map(|a| a.id.clone()).collect();
        self.folders.retain(|_, id| known.contains(id));
        self.tabs.retain(|_, id| known.contains(id));
        if !known.contains(&self.default_id) {
            self.default_id = known.first().cloned().unwrap_or_default();
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default)]
pub struct Draft {
    pub label: Option<String>,
    pub name: Option<String>,
    pub email: Option<String>,
    pub username: Option<String>,
    pub hosts: Option<Vec<String>>,
    pub color: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Access {
    pub key: String,
    pub password: String,
    pub gh_token: String,
}

fn text(value: &str, what: &str) -> Result<String, Error> {
    let value = value.trim();
    if value.chars().any(char::is_control) || value.chars().count() > TEXT_MAX {
        return Err(Error::Invalid(format!("{what} 값을 쓸 수 없습니다")));
    }
    Ok(value.to_owned())
}

fn person(value: &str, what: &str) -> Result<String, Error> {
    let value = text(value, what)?;
    if value.is_empty() {
        return Err(Error::Invalid(format!("{what} 값이 필요합니다")));
    }
    if value.contains(['<', '>']) {
        return Err(Error::Invalid(format!("{what} 값을 쓸 수 없습니다")));
    }
    Ok(value)
}

pub(crate) fn host(value: &str) -> Result<String, Error> {
    let value = value.trim().to_lowercase();
    let fits = |c: char| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']');
    if value.is_empty()
        || value.starts_with('-')
        || value.contains("://")
        || !value.chars().all(fits)
    {
        return Err(Error::invalid("호스트는 github.com 처럼 적어야 합니다"));
    }
    Ok(value)
}

impl Draft {
    pub(crate) fn apply(&self, account: &mut Account, default_host: &str) -> Result<(), Error> {
        if let Some(v) = &self.name {
            account.name = text(v, AUTHOR)?;
        }
        if let Some(v) = &self.email {
            account.email = text(v, "이메일")?;
        }
        if let Some(v) = &self.username {
            account.username = text(v, "ID")?;
        }
        if let Some(v) = &self.label {
            account.label = text(v, LABEL)?;
        }
        if let Some(v) = &self.color {
            if !COLORS.contains(&v.as_str()) {
                return Err(Error::invalid("없는 색입니다"));
            }
            account.color = v.clone();
        }
        if let Some(v) = &self.hosts {
            let mut hosts = v.iter().map(|h| host(h)).collect::<Result<Vec<_>, _>>()?;
            hosts.dedup();
            account.hosts = hosts;
        }
        if account.hosts.is_empty() {
            account.hosts = vec![if default_host.is_empty() {
                DEFAULT_GIT_HOST.to_owned()
            } else {
                default_host.to_owned()
            }];
        }
        account.label = person(&account.label, LABEL)?;
        if !account.name.is_empty() {
            account.name = person(&account.name, AUTHOR)?;
        }
        account.email = person(&account.email, "이메일")?;
        if account.email.contains(char::is_whitespace) {
            return Err(Error::invalid("이메일 값을 쓸 수 없습니다"));
        }
        Ok(())
    }
}
