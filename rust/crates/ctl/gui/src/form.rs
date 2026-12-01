//! 액션별 옵션 폼과 CLI 인자 (FR-GUI-22~24·30·31·56·57).
//!
//! 폼은 인자 목록을 만들고, 유효성은 그 인자를 CLI 파서에 넣어 판정한다 (D-GUI-3).

use otter_ctl_cli as cli;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ActionId {
    Start,
    Stop,
    Migrate,
    Rollback,
    Window,
    Backup,
    Restore,
    Uninstall,
    Service,
    Update,
    Config,
    Health,
    Doctor,
    Verify,
    Otp,
    Version,
}

impl ActionId {
    /// 액션 표의 순서다. `gui` 는 넣지 않는다.
    pub const ALL: [ActionId; 16] = [
        ActionId::Start,
        ActionId::Stop,
        ActionId::Migrate,
        ActionId::Rollback,
        ActionId::Window,
        ActionId::Backup,
        ActionId::Restore,
        ActionId::Uninstall,
        ActionId::Service,
        ActionId::Update,
        ActionId::Config,
        ActionId::Health,
        ActionId::Doctor,
        ActionId::Verify,
        ActionId::Otp,
        ActionId::Version,
    ];

    pub const fn name(self) -> &'static str {
        match self {
            ActionId::Start => "start",
            ActionId::Stop => "stop",
            ActionId::Migrate => "migrate",
            ActionId::Rollback => "rollback",
            ActionId::Window => "window",
            ActionId::Backup => "backup",
            ActionId::Restore => "restore",
            ActionId::Uninstall => "uninstall",
            ActionId::Service => "service",
            ActionId::Update => "update",
            ActionId::Config => "config",
            ActionId::Health => "health",
            ActionId::Doctor => "doctor",
            ActionId::Verify => "verify",
            ActionId::Otp => "otp",
            ActionId::Version => "version",
        }
    }

    pub const fn takes_port(self) -> bool {
        matches!(
            self,
            ActionId::Start
                | ActionId::Stop
                | ActionId::Migrate
                | ActionId::Window
                | ActionId::Health
                | ActionId::Doctor
        )
    }

    pub const fn takes_home(self) -> bool {
        self.takes_port()
            || matches!(
                self,
                ActionId::Rollback
                    | ActionId::Backup
                    | ActionId::Restore
                    | ActionId::Uninstall
                    | ActionId::Service
                    | ActionId::Config
            )
    }
}

/// 공통 옵션이다. 빈 문자열은 지정하지 않음이다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct CommonInput {
    pub port: String,
    pub home: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum StartMode {
    #[default]
    Default,
    ServerOnly,
    RefreshDaemon,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StartForm {
    pub mode: StartMode,
    pub expose: bool,
    pub isolated: bool,
    pub foreground: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct StopForm {
    pub all: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct MigrateForm {
    pub dry_run: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum RollbackFile {
    #[default]
    Workspace,
    Settings,
    Access,
    Runs,
    Tools,
}

impl RollbackFile {
    pub const ALL: [RollbackFile; 5] = [
        RollbackFile::Workspace,
        RollbackFile::Settings,
        RollbackFile::Access,
        RollbackFile::Runs,
        RollbackFile::Tools,
    ];

    pub const fn file_name(self) -> &'static str {
        match self {
            RollbackFile::Workspace => "workspace.json",
            RollbackFile::Settings => "settings.json",
            RollbackFile::Access => "access.json",
            RollbackFile::Runs => "runs.json",
            RollbackFile::Tools => "tools.json",
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RollbackForm {
    pub file: RollbackFile,
    /// 비면 세대 목록을 본다.
    pub generation: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct BackupForm {
    pub out: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct RestoreForm {
    pub zip: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UninstallForm {
    pub purge: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum UninstallStep {
    DryRun,
    Apply,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ServiceForm {
    pub out: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct UpdateForm {
    pub check: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ConfigSub {
    #[default]
    Show,
    Validate,
    Get,
    Set,
}

impl ConfigSub {
    pub const ALL: [ConfigSub; 4] = [
        ConfigSub::Show,
        ConfigSub::Validate,
        ConfigSub::Get,
        ConfigSub::Set,
    ];

    pub const fn name(self) -> &'static str {
        match self {
            ConfigSub::Show => "show",
            ConfigSub::Validate => "validate",
            ConfigSub::Get => "get",
            ConfigSub::Set => "set",
        }
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ConfigKey {
    #[default]
    Port,
    Expose,
}

impl ConfigKey {
    pub const ALL: [ConfigKey; 2] = [ConfigKey::Port, ConfigKey::Expose];

    pub const fn name(self) -> &'static str {
        match self {
            ConfigKey::Port => "port",
            ConfigKey::Expose => "expose",
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct ConfigForm {
    pub sub: ConfigSub,
    pub json: bool,
    pub key: ConfigKey,
    pub value: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct HealthForm {
    pub daemon: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct DoctorForm {
    pub bundle: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct VerifyForm {
    pub repo: String,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum OtpCmd {
    Install,
    Uninstall,
    #[default]
    Status,
}

impl OtpCmd {
    pub const fn name(self) -> &'static str {
        match self {
            OtpCmd::Install => "install",
            OtpCmd::Uninstall => "uninstall",
            OtpCmd::Status => "status",
        }
    }
}

/// 실행 전에 묻는 일이다 (FR-GUI-56·57).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Confirm {
    RefreshDaemon,
    StopAll,
    Rollback,
    Restore,
    Uninstall,
}

/// 액션마다 폼 하나씩이다. 액션을 바꿔도 입력이 남는다.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Forms {
    pub start: StartForm,
    pub stop: StopForm,
    pub migrate: MigrateForm,
    pub rollback: RollbackForm,
    pub backup: BackupForm,
    pub restore: RestoreForm,
    pub uninstall: UninstallForm,
    pub service: ServiceForm,
    pub update: UpdateForm,
    pub config: ConfigForm,
    pub health: HealthForm,
    pub doctor: DoctorForm,
    pub verify: VerifyForm,
    pub otp: OtpCmd,
}

fn push_flag(a: &mut Vec<String>, on: bool, flag: &str) {
    if on {
        a.push(flag.to_owned());
    }
}

fn push_value(a: &mut Vec<String>, flag: &str, value: &str) {
    if !value.is_empty() {
        a.push(flag.to_owned());
        a.push(value.to_owned());
    }
}

fn push_common(id: ActionId, c: &CommonInput, a: &mut Vec<String>) {
    if id.takes_port() {
        push_value(a, "--port", &c.port);
    }
    if id.takes_home() {
        push_value(a, "--home", &c.home);
    }
}

impl Forms {
    /// 액션 이름부터 시작하는 CLI 인자다.
    pub fn args(&self, id: ActionId, c: &CommonInput) -> Vec<String> {
        if id == ActionId::Uninstall {
            return self.uninstall_args(c, UninstallStep::DryRun);
        }
        let mut a = vec![id.name().to_owned()];
        match id {
            ActionId::Start => {
                match self.start.mode {
                    StartMode::Default => {}
                    StartMode::ServerOnly => a.push("--server-only".to_owned()),
                    StartMode::RefreshDaemon => a.push("--refresh-daemon".to_owned()),
                }
                push_flag(&mut a, self.start.expose, "--expose");
                push_flag(&mut a, self.start.isolated, "--isolated");
                push_flag(&mut a, self.start.foreground, "--foreground");
            }
            ActionId::Stop => push_flag(&mut a, self.stop.all, "--all"),
            ActionId::Migrate => push_flag(&mut a, self.migrate.dry_run, "--dry-run"),
            ActionId::Rollback => {
                a.push("--file".to_owned());
                a.push(self.rollback.file.file_name().to_owned());
                push_value(&mut a, "--gen", &self.rollback.generation);
            }
            ActionId::Backup => push_value(&mut a, "--out", &self.backup.out),
            ActionId::Restore => {
                if !self.restore.zip.is_empty() {
                    a.push(self.restore.zip.clone());
                }
                a.push("--yes".to_owned());
            }
            ActionId::Service => {
                a.push("install".to_owned());
                push_value(&mut a, "--out", &self.service.out);
            }
            ActionId::Update => push_flag(&mut a, self.update.check, "--check"),
            ActionId::Config => {
                a.push(self.config.sub.name().to_owned());
                match self.config.sub {
                    ConfigSub::Show | ConfigSub::Validate => {
                        push_flag(&mut a, self.config.json, "--json")
                    }
                    ConfigSub::Get => {}
                    ConfigSub::Set => {
                        a.push(self.config.key.name().to_owned());
                        a.push(self.config.value.clone());
                    }
                }
            }
            ActionId::Health => push_flag(&mut a, self.health.daemon, "--daemon"),
            ActionId::Doctor => push_value(&mut a, "--bundle", &self.doctor.bundle),
            ActionId::Verify => push_value(&mut a, "--repo", &self.verify.repo),
            ActionId::Otp => a.push(self.otp.name().to_owned()),
            ActionId::Window | ActionId::Version | ActionId::Uninstall => {}
        }
        push_common(id, c, &mut a);
        a
    }

    /// `uninstall` 의 두 단계 인자다 (FR-GUI-57).
    pub fn uninstall_args(&self, c: &CommonInput, step: UninstallStep) -> Vec<String> {
        let mut a = vec![ActionId::Uninstall.name().to_owned()];
        push_flag(&mut a, self.uninstall.purge, "--purge");
        a.push(
            match step {
                UninstallStep::DryRun => "--dry-run",
                UninstallStep::Apply => "--yes",
            }
            .to_owned(),
        );
        push_common(ActionId::Uninstall, c, &mut a);
        a
    }

    /// CLI 파서가 받는가다. 받지 않으면 파서의 문구다.
    pub fn validate(&self, id: ActionId, c: &CommonInput) -> Result<(), String> {
        let a = self.args(id, c);
        let rest = a.get(1..).unwrap_or_default();
        let r = match id {
            ActionId::Start => cli::parse_start(rest).map(drop),
            ActionId::Stop => cli::parse_stop(rest).map(drop),
            ActionId::Migrate => cli::parse_migrate(rest).map(drop),
            ActionId::Rollback => cli::parse_rollback(rest).map(drop),
            ActionId::Window => cli::parse_window(rest).map(drop),
            ActionId::Backup => cli::parse_backup(rest).map(drop),
            ActionId::Restore => cli::parse_restore(rest).map(drop),
            ActionId::Uninstall => cli::parse_uninstall(rest).map(drop),
            ActionId::Service => cli::parse_service(rest).map(drop),
            ActionId::Update => cli::parse_update(rest).map(drop),
            ActionId::Config => cli::parse_config(rest).map(drop),
            ActionId::Health => cli::parse_health(rest).map(drop),
            ActionId::Doctor => cli::parse_doctor(rest).map(drop),
            ActionId::Verify => cli::parse_verify(rest).map(drop),
            ActionId::Version => cli::parse_version(rest),
            ActionId::Otp => Ok(()),
        };
        r.map_err(|e| e.to_string())
    }

    pub fn invalid_key(&self, id: ActionId, c: &CommonInput) -> Option<&'static str> {
        self.validate(id, c).err()?;
        let port = c.port.trim();
        let port_bad =
            id.takes_port() && !port.is_empty() && port.parse::<u16>().map_or(true, |p| p == 0);
        Some(match id {
            _ if port_bad => "invalid.port",
            ActionId::Backup if self.backup.out.trim().is_empty() => "invalid.backup_out",
            ActionId::Restore if self.restore.zip.trim().is_empty() => "invalid.restore_zip",
            ActionId::Rollback => "invalid.rollback_gen",
            ActionId::Config => "invalid.config_value",
            _ => "invalid.options",
        })
    }

    pub fn confirm(&self, id: ActionId) -> Option<Confirm> {
        match id {
            ActionId::Start => {
                (self.start.mode == StartMode::RefreshDaemon).then_some(Confirm::RefreshDaemon)
            }
            ActionId::Stop => self.stop.all.then_some(Confirm::StopAll),
            ActionId::Rollback => {
                (!self.rollback.generation.is_empty()).then_some(Confirm::Rollback)
            }
            ActionId::Restore => Some(Confirm::Restore),
            ActionId::Uninstall => Some(Confirm::Uninstall),
            _ => None,
        }
    }

    /// 서버 콘솔에서 돌 실행인가다 (FR-GUI-50).
    pub fn is_foreground(&self, id: ActionId) -> bool {
        id == ActionId::Start && self.start.foreground
    }

    /// 관리자 암호 창을 거칠 실행인가다 (FR-GUI-60).
    pub fn is_elevated(&self, id: ActionId) -> bool {
        id == ActionId::Otp && self.otp != OtpCmd::Status
    }
}

#[cfg(test)]
#[path = "tests/form.rs"]
mod tests;
