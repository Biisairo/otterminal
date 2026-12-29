use std::io;
use std::path::{Path, PathBuf};

use otter_shared_otterenv as otterenv;

use crate::homes;

pub type Version = (u32, u32, u32);

#[derive(Debug, Clone, Copy)]
pub struct LaunchAccount<'a> {
    pub id: &'a str,
    pub login: &'a Path,
    pub pinned: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct OwnLogin {
    pub dir_env: &'static str,
    pub default_dir: &'static str,
    pub args: &'static [&'static str],
    pub config: (&'static str, &'static str),
    pub outside_file: fn(&Path) -> bool,
}

impl OwnLogin {
    pub fn origin(&self, set: &str, home: &Path, user_home: &Path) -> PathBuf {
        homes::origin_of(set, &homes::root(home), &user_home.join(self.default_dir))
    }
}

#[derive(Debug, Clone, Copy)]
pub enum LoginSource {
    Named { empty: &'static str },
    Own(OwnLogin),
}

#[derive(Debug, Clone, Copy)]
pub struct Accounts {
    pub login_file: &'static str,
    pub source: LoginSource,
    pub asks: fn(&LaunchCtx<'_>) -> bool,
}

pub struct LaunchCtx<'a> {
    pub home: &'a Path,
    pub real: &'a Path,
    pub user_home: &'a Path,
    pub args: &'a [String],
    pub env: &'a dyn Fn(&str) -> String,
    pub version: &'a dyn Fn() -> Option<Version>,
    pub account: Option<LaunchAccount<'a>>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LaunchPlan {
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

pub type LaunchPlanFn = fn(&LaunchCtx<'_>) -> io::Result<LaunchPlan>;

impl LaunchCtx<'_> {
    pub(crate) fn bin(&self) -> PathBuf {
        self.home.join(otterenv::BIN_DIR)
    }

    pub(crate) fn otterctl(&self) -> Option<String> {
        let suffix = otter_shared_platform::current().paths.exe_suffix();
        let path = self.bin().join(format!("otterctl{suffix}"));
        path.is_file().then(|| path.to_string_lossy().into_owned())
    }

    pub(crate) fn asset(&self, name: &str) -> Option<String> {
        let path = otterenv::agent_hooks_dir_in(&self.bin()).join(name);
        path.is_file().then(|| path.to_string_lossy().into_owned())
    }

    pub(crate) fn has_flag(&self, names: &[&str]) -> bool {
        self.args.iter().take_while(|a| *a != "--").any(|a| {
            let name = a.split_once('=').map_or(a.as_str(), |(n, _)| n);
            names.contains(&name)
        })
    }
}

pub fn parse_version(out: &str) -> Option<Version> {
    out.split_whitespace().rev().find_map(|word| {
        let core = word.split(['-', '+']).next()?;
        let mut parts = core.split('.').map(str::parse::<u32>);
        match (parts.next(), parts.next(), parts.next(), parts.next()) {
            (Some(Ok(a)), Some(Ok(b)), Some(Ok(c)), None) => Some((a, b, c)),
            _ => None,
        }
    })
}
