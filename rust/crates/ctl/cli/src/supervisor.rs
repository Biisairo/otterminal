use std::process::Command;

use otter_shared_platform::OsKind;

const ENV_LAUNCHD_LABEL: &str = "XPC_SERVICE_NAME";
const NO_LAUNCHD_LABEL: &str = "0";
const UNIT_SUFFIX: &str = ".service";
const USER_MANAGER: &str = "/user@";
const SAFE_KILL_MODES: [&str; 2] = ["process", "none"];
const RESTART_ALWAYS: &str = "always";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Supervision {
    None,
    Restarts,
    KillsDaemon,
    Unknown,
}

pub(crate) type Run<'a> = &'a dyn Fn(&str, &[&str]) -> Option<String>;

pub(crate) struct Probe<'a> {
    pub(crate) os: OsKind,
    pub(crate) pid: u32,
    pub(crate) cgroup: &'a str,
    pub(crate) label: &'a str,
    pub(crate) run: Run<'a>,
}

pub fn supervision() -> Supervision {
    let cgroup = otter_shared_platform::own_cgroup();
    let label = std::env::var(ENV_LAUNCHD_LABEL).unwrap_or_default();
    detect(&Probe {
        os: otter_shared_platform::current().os,
        pid: std::process::id(),
        cgroup: &cgroup,
        label: &label,
        run: &output,
    })
}

fn output(program: &str, args: &[&str]) -> Option<String> {
    let program = otter_shared_platform::command_path(program).ok()?;
    let out = Command::new(program).args(args).output().ok()?;
    out.status
        .success()
        .then(|| String::from_utf8_lossy(&out.stdout).into_owned())
}

pub(crate) fn detect(p: &Probe<'_>) -> Supervision {
    match p.os {
        OsKind::Darwin => launchd(p),
        OsKind::Linux | OsKind::Wsl => systemd(p),
        OsKind::Windows => Supervision::None,
    }
}

fn systemd(p: &Probe<'_>) -> Supervision {
    let Some((unit, user)) = own_unit(p.cgroup) else {
        return Supervision::None;
    };
    let mut args = Vec::new();
    if user {
        args.push("--user");
    }
    args.extend([
        "show", unit, "-p", "MainPID", "-p", "KillMode", "-p", "Restart",
    ]);
    let Some(out) = (p.run)("systemctl", &args) else {
        return Supervision::Unknown;
    };
    let value = |key: &str| {
        out.lines()
            .find_map(|l| l.split_once('=').filter(|(k, _)| *k == key))
            .map_or("", |(_, v)| v.trim())
    };
    if value("MainPID") != p.pid.to_string() {
        Supervision::None
    } else if !SAFE_KILL_MODES.contains(&value("KillMode")) {
        Supervision::KillsDaemon
    } else if value("Restart") == RESTART_ALWAYS {
        Supervision::Restarts
    } else {
        Supervision::None
    }
}

fn own_unit(cgroup: &str) -> Option<(&str, bool)> {
    cgroup.lines().find_map(|line| {
        let path = line.splitn(3, ':').nth(2)?;
        let (_, unit) = path.rsplit_once('/')?;
        unit.ends_with(UNIT_SUFFIX)
            .then(|| (unit, path.contains(USER_MANAGER)))
    })
}

fn launchd(p: &Probe<'_>) -> Supervision {
    if p.label.is_empty() || p.label == NO_LAUNCHD_LABEL {
        return Supervision::None;
    }
    let Some(out) = (p.run)("launchctl", &["list", p.label]) else {
        return Supervision::None;
    };
    let has = |line: String| out.lines().any(|l| l.trim() == line);
    if has(format!("\"PID\" = {};", p.pid)) && has("\"OnDemand\" = false;".to_owned()) {
        Supervision::Restarts
    } else {
        Supervision::None
    }
}
