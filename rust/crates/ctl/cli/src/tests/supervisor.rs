use std::cell::RefCell;

use otter_shared_platform::OsKind;

use crate::supervisor::{Probe, Supervision, detect};

const PID: u32 = 4242;
const USER_UNIT: &str =
    "0::/user.slice/user-1000.slice/user@1000.service/app.slice/otterminal.service\n";

fn systemd(main: u32, kill: &str, restart: &str) -> String {
    format!("Restart={restart}\nMainPID={main}\nKillMode={kill}\n")
}

fn ask(
    os: OsKind,
    cgroup: &str,
    label: &str,
    answer: Option<String>,
) -> (Supervision, Vec<String>) {
    let calls = RefCell::new(Vec::new());
    let run = |prog: &str, args: &[&str]| {
        calls
            .borrow_mut()
            .push(format!("{prog} {}", args.join(" ")));
        answer.clone()
    };
    let got = detect(&Probe {
        os,
        pid: PID,
        cgroup,
        label,
        run: &run,
    });
    (got, calls.into_inner())
}

#[test]
fn systemd_unit_that_restarts_us() {
    for os in [OsKind::Linux, OsKind::Wsl] {
        let (got, calls) = ask(os, USER_UNIT, "", Some(systemd(PID, "process", "always")));
        assert_eq!(got, Supervision::Restarts);
        assert_eq!(
            calls,
            ["systemctl --user show otterminal.service -p MainPID -p KillMode -p Restart"]
        );
    }
}

#[test]
fn systemd_unit_that_would_kill_the_daemon() {
    for kill in ["control-group", "mixed"] {
        for restart in ["always", "no"] {
            let (got, _) = ask(
                OsKind::Linux,
                USER_UNIT,
                "",
                Some(systemd(PID, kill, restart)),
            );
            assert_eq!(got, Supervision::KillsDaemon, "{kill} {restart}");
        }
    }
}

#[test]
fn system_unit_is_asked_without_user_flag() {
    let (got, calls) = ask(
        OsKind::Linux,
        "0::/system.slice/my-otter.service\n",
        "",
        Some(systemd(PID, "process", "always")),
    );
    assert_eq!(got, Supervision::Restarts);
    assert!(
        calls[0].starts_with("systemctl show my-otter.service "),
        "{calls:?}"
    );
}

#[test]
fn unit_that_does_not_restart_needs_a_runner() {
    for restart in ["no", "on-failure"] {
        let (got, _) = ask(
            OsKind::Linux,
            USER_UNIT,
            "",
            Some(systemd(PID, "process", restart)),
        );
        assert_eq!(got, Supervision::None, "{restart}");
    }
}

#[test]
fn being_inside_a_unit_is_not_being_its_main_process() {
    let (got, _) = ask(
        OsKind::Linux,
        USER_UNIT,
        "",
        Some(systemd(PID + 1, "control-group", "always")),
    );
    assert_eq!(got, Supervision::None);
}

#[test]
fn no_unit_asks_nothing() {
    for cgroup in [
        "",
        "0::/user.slice/user-1000.slice/session-3.scope\n",
        "0::/user.slice/user-1000.slice/user@1000.service/app.slice/app-term.scope\n",
    ] {
        let (got, calls) = ask(OsKind::Linux, cgroup, "", None);
        assert_eq!(got, Supervision::None, "{cgroup}");
        assert!(calls.is_empty(), "{calls:?}");
    }
}

#[test]
fn unanswered_systemctl_is_not_safe_to_restart() {
    let (got, _) = ask(OsKind::Linux, USER_UNIT, "", None);
    assert_eq!(got, Supervision::Unknown);
}

fn launchd(pid: u32, on_demand: bool) -> String {
    format!(
        "{{\n\t\"Label\" = \"com.otterminal.server\";\n\t\"OnDemand\" = {on_demand};\n\t\"PID\" = {pid};\n}};\n"
    )
}

#[test]
fn launchd_job_by_pid_and_keepalive() {
    for (pid, on_demand, want) in [
        (PID, false, Supervision::Restarts),
        (PID, true, Supervision::None),
        (PID + 1, false, Supervision::None),
    ] {
        let (got, calls) = ask(
            OsKind::Darwin,
            "",
            "com.otterminal.server",
            Some(launchd(pid, on_demand)),
        );
        assert_eq!(got, want, "{pid} {on_demand}");
        assert_eq!(calls, ["launchctl list com.otterminal.server"]);
    }
}

#[test]
fn no_launchd_label_asks_nothing() {
    for label in ["", "0"] {
        let (got, calls) = ask(OsKind::Darwin, "", label, None);
        assert_eq!(got, Supervision::None);
        assert!(calls.is_empty());
    }
}

#[test]
fn windows_has_no_supervisor() {
    let (got, calls) = ask(OsKind::Windows, "", "x", None);
    assert_eq!(got, Supervision::None);
    assert!(calls.is_empty());
}
