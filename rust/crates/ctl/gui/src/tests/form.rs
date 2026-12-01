use super::*;
use otter_ctl_cli as cli;

fn v(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| (*s).to_owned()).collect()
}

fn common(port: &str, home: &str) -> CommonInput {
    CommonInput {
        port: port.into(),
        home: home.into(),
    }
}

#[test]
fn action_order_matches_cli_table() {
    let gui: Vec<&str> = ActionId::ALL.iter().map(|a| a.name()).collect();
    let cli: Vec<&str> = cli::action_names()
        .into_iter()
        .filter(|n| *n != "gui")
        .collect();
    assert_eq!(gui, cli);
}

#[test]
fn common_flags_follow_action() {
    use ActionId::*;
    for a in [Start, Stop, Migrate, Window, Health, Doctor] {
        assert!(a.takes_port() && a.takes_home(), "{}", a.name());
    }
    for a in [Rollback, Backup, Restore, Uninstall, Service, Config] {
        assert!(!a.takes_port() && a.takes_home(), "{}", a.name());
    }
    for a in [Update, Verify, Otp, Version] {
        assert!(!a.takes_port() && !a.takes_home(), "{}", a.name());
    }
}

#[test]
fn start_round_trip() {
    let mut f = Forms {
        start: StartForm {
            mode: StartMode::ServerOnly,
            expose: true,
            isolated: false,
            foreground: true,
        },
        ..Forms::default()
    };
    let args = f.args(ActionId::Start, &common("8080", "/h"));
    assert_eq!(
        args,
        v(&[
            "start",
            "--server-only",
            "--expose",
            "--foreground",
            "--port",
            "8080",
            "--home",
            "/h"
        ])
    );
    let o = cli::parse_start(&args[1..]).unwrap();
    assert!(o.server_only && o.expose && o.foreground && !o.refresh_daemon && !o.isolated);
    assert_eq!(
        (o.common.port.as_str(), o.common.home.as_str()),
        ("8080", "/h")
    );
    assert!(f.is_foreground(ActionId::Start));
    f.start.mode = StartMode::RefreshDaemon;
    f.start.foreground = false;
    f.start.expose = false;
    let args = f.args(ActionId::Start, &common("", ""));
    assert_eq!(args, v(&["start", "--refresh-daemon"]));
    assert!(!f.is_foreground(ActionId::Start));
    assert_eq!(f.confirm(ActionId::Start), Some(Confirm::RefreshDaemon));
}

#[test]
fn port_and_home_skipped_when_not_taken() {
    let f = Forms::default();
    assert_eq!(
        f.args(ActionId::Update, &common("8080", "/h")),
        v(&["update"])
    );
    assert_eq!(
        f.args(ActionId::Rollback, &common("8080", "/h")),
        v(&["rollback", "--file", "workspace.json", "--home", "/h"])
    );
}

#[test]
fn every_action_validates_with_defaults_except_required_paths() {
    let f = Forms::default();
    let c = common("", "");
    for a in ActionId::ALL {
        let r = f.validate(a, &c);
        match a {
            ActionId::Backup | ActionId::Restore => assert!(r.is_err(), "{}", a.name()),
            _ => assert!(r.is_ok(), "{}: {r:?}", a.name()),
        }
    }
}

#[test]
fn bad_port_is_rejected_by_cli_parser() {
    let f = Forms::default();
    for p in ["0", "65536", "abc", "-1"] {
        assert!(f.validate(ActionId::Stop, &common(p, "")).is_err(), "{p}");
    }
    for p in ["1", "65535"] {
        assert!(f.validate(ActionId::Stop, &common(p, "")).is_ok(), "{p}");
    }
}

#[test]
fn stop_migrate_health_doctor_verify_window() {
    let mut f = Forms::default();
    f.stop.all = true;
    f.migrate.dry_run = true;
    f.health.daemon = true;
    f.doctor.bundle = "/tmp/b 1.zip".into();
    f.verify.repo = "/r".into();
    let c = common("", "");
    assert_eq!(f.args(ActionId::Stop, &c), v(&["stop", "--all"]));
    assert!(
        cli::parse_stop(&f.args(ActionId::Stop, &c)[1..])
            .unwrap()
            .all
    );
    assert_eq!(f.confirm(ActionId::Stop), Some(Confirm::StopAll));
    assert_eq!(f.args(ActionId::Migrate, &c), v(&["migrate", "--dry-run"]));
    assert_eq!(f.args(ActionId::Health, &c), v(&["health", "--daemon"]));
    assert_eq!(
        f.args(ActionId::Doctor, &c),
        v(&["doctor", "--bundle", "/tmp/b 1.zip"])
    );
    assert_eq!(f.args(ActionId::Verify, &c), v(&["verify", "--repo", "/r"]));
    assert_eq!(f.args(ActionId::Window, &c), v(&["window"]));
    for a in [
        ActionId::Stop,
        ActionId::Migrate,
        ActionId::Health,
        ActionId::Doctor,
        ActionId::Verify,
        ActionId::Window,
    ] {
        assert!(f.validate(a, &c).is_ok(), "{}", a.name());
    }
}

#[test]
fn rollback_generation() {
    let mut f = Forms::default();
    f.rollback.file = RollbackFile::Settings;
    let c = common("", "/h");
    assert_eq!(f.confirm(ActionId::Rollback), None);
    f.rollback.generation = "2".into();
    let args = f.args(ActionId::Rollback, &c);
    assert_eq!(
        args,
        v(&[
            "rollback",
            "--file",
            "settings.json",
            "--gen",
            "2",
            "--home",
            "/h"
        ])
    );
    let o = cli::parse_rollback(&args[1..]).unwrap();
    assert_eq!((o.file.as_str(), o.gen_no), ("settings.json", 2));
    assert_eq!(f.confirm(ActionId::Rollback), Some(Confirm::Rollback));
    f.rollback.generation = "x".into();
    assert!(f.validate(ActionId::Rollback, &c).is_err());
}

#[test]
fn backup_restore_paths() {
    let mut f = Forms::default();
    let c = common("", "");
    f.backup.out = "/tmp/a b.zip".into();
    assert_eq!(
        cli::parse_backup(&f.args(ActionId::Backup, &c)[1..])
            .unwrap()
            .out,
        "/tmp/a b.zip"
    );
    f.restore.zip = "/tmp/x.zip".into();
    let args = f.args(ActionId::Restore, &c);
    assert_eq!(args, v(&["restore", "/tmp/x.zip", "--yes"]));
    let o = cli::parse_restore(&args[1..]).unwrap();
    assert!(o.yes && o.zip == "/tmp/x.zip");
    assert_eq!(f.confirm(ActionId::Restore), Some(Confirm::Restore));
    assert!(f.validate(ActionId::Restore, &c).is_ok());
}

#[test]
fn uninstall_two_steps() {
    let mut f = Forms::default();
    f.uninstall.purge = true;
    let c = common("", "/h");
    let dry = f.uninstall_args(&c, UninstallStep::DryRun);
    assert_eq!(
        dry,
        v(&["uninstall", "--purge", "--dry-run", "--home", "/h"])
    );
    let o = cli::parse_uninstall(&dry[1..]).unwrap();
    assert!(o.purge && o.dry_run && !o.yes);
    let apply = f.uninstall_args(&c, UninstallStep::Apply);
    let o = cli::parse_uninstall(&apply[1..]).unwrap();
    assert!(o.purge && o.yes && !o.dry_run);
    assert_eq!(f.args(ActionId::Uninstall, &c), dry);
    assert_eq!(f.confirm(ActionId::Uninstall), Some(Confirm::Uninstall));
}

#[test]
fn service_update_version() {
    let mut f = Forms::default();
    let c = common("", "");
    assert_eq!(f.args(ActionId::Service, &c), v(&["service", "install"]));
    f.service.out = "/tmp/s.plist".into();
    assert_eq!(
        cli::parse_service(&f.args(ActionId::Service, &c)[1..])
            .unwrap()
            .out,
        "/tmp/s.plist"
    );
    f.update.check = true;
    assert_eq!(f.args(ActionId::Update, &c), v(&["update", "--check"]));
    assert!(cli::parse_update(&["--check".to_owned()]).unwrap().check);
    assert_eq!(f.args(ActionId::Version, &c), v(&["version"]));
}

#[test]
fn config_forms() {
    let mut f = Forms::default();
    let c = common("", "/h");
    assert_eq!(
        f.args(ActionId::Config, &c),
        v(&["config", "show", "--home", "/h"])
    );
    f.config.json = true;
    f.config.sub = ConfigSub::Validate;
    assert_eq!(
        f.args(ActionId::Config, &c),
        v(&["config", "validate", "--json", "--home", "/h"])
    );
    f.config.sub = ConfigSub::Get;
    assert_eq!(
        f.args(ActionId::Config, &c),
        v(&["config", "get", "--home", "/h"])
    );
    f.config.sub = ConfigSub::Set;
    f.config.key = ConfigKey::Port;
    f.config.value = "9000".into();
    let args = f.args(ActionId::Config, &c);
    assert_eq!(args, v(&["config", "set", "port", "9000", "--home", "/h"]));
    let o = cli::parse_config(&args[1..]).unwrap();
    assert_eq!((o.key.as_str(), o.value.as_str()), ("port", "9000"));
    f.config.value = "80".into();
    assert!(f.validate(ActionId::Config, &c).is_err());
    f.config.key = ConfigKey::Expose;
    f.config.value = "on".into();
    assert!(f.validate(ActionId::Config, &c).is_ok());
    f.config.value = "maybe".into();
    assert!(f.validate(ActionId::Config, &c).is_err());
}

#[test]
fn otp_args() {
    let mut f = Forms::default();
    let c = common("", "");
    assert_eq!(f.args(ActionId::Otp, &c), v(&["otp", "status"]));
    f.otp = OtpCmd::Install;
    assert_eq!(f.args(ActionId::Otp, &c), v(&["otp", "install"]));
    assert!(f.is_elevated(ActionId::Otp));
    f.otp = OtpCmd::Uninstall;
    assert_eq!(f.args(ActionId::Otp, &c), v(&["otp", "uninstall"]));
    f.otp = OtpCmd::Status;
    assert!(!f.is_elevated(ActionId::Otp));
}

#[test]
fn invalid_reason_has_message() {
    let f = Forms::default();
    let e = f.validate(ActionId::Backup, &common("", "")).unwrap_err();
    assert!(e.contains("--out"), "{e}");
}

#[test]
fn invalid_reason_is_a_launcher_key() {
    let mut f = Forms::default();
    let c = common("", "");
    assert_eq!(
        f.invalid_key(ActionId::Backup, &c),
        Some("invalid.backup_out")
    );
    assert_eq!(
        f.invalid_key(ActionId::Restore, &c),
        Some("invalid.restore_zip")
    );
    assert_eq!(
        f.invalid_key(ActionId::Stop, &common("0", "")),
        Some("invalid.port")
    );
    f.rollback.generation = "x".into();
    assert_eq!(
        f.invalid_key(ActionId::Rollback, &c),
        Some("invalid.rollback_gen")
    );
    f.config.sub = ConfigSub::Set;
    f.config.key = ConfigKey::Port;
    f.config.value = "80".into();
    assert_eq!(
        f.invalid_key(ActionId::Config, &c),
        Some("invalid.config_value")
    );
    assert_eq!(f.invalid_key(ActionId::Window, &c), None);
    for a in ActionId::ALL {
        if let Some(k) = f.invalid_key(a, &c) {
            for loc in [crate::i18n::Locale::Ko, crate::i18n::Locale::En] {
                assert_ne!(crate::i18n::t(loc, k), k, "{k}");
            }
        }
    }
}
