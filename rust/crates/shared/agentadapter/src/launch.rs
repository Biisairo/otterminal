use std::path::{Path, PathBuf};

use otter_shared_otterenv as otterenv;

pub type Version = (u32, u32, u32);

pub struct LaunchCtx<'a> {
    pub home: &'a Path,
    pub real: &'a Path,
    pub user_home: &'a Path,
    pub args: &'a [String],
    pub env: &'a dyn Fn(&str) -> String,
    pub version: &'a dyn Fn() -> Option<Version>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct LaunchPlan {
    pub args: Vec<String>,
    pub env: Vec<(String, String)>,
}

pub type LaunchPlanFn = fn(&LaunchCtx<'_>) -> LaunchPlan;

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
