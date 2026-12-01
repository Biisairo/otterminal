//! GUI 문구 (FR-GUI-90~92). CLI 출력은 번역하지 않는다.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Locale {
    Ko,
    En,
}

/// 웹의 `I18N.resolve` 와 같다. `ko`·`en` 이 아니면 `ko` 다.
pub fn resolve_locale(v: &str) -> Locale {
    match v {
        "en" => Locale::En,
        _ => Locale::Ko,
    }
}

/// 문구다. 표에 없으면 키를 그대로 돌려준다.
pub fn t(loc: Locale, key: &str) -> &str {
    let table = match loc {
        Locale::Ko => KO,
        Locale::En => EN,
    };
    table
        .iter()
        .find(|(k, _)| *k == key)
        .map_or(key, |(_, v)| v)
}

pub(crate) const KO: &[(&str, &str)] = &[
    ("app.title", "Otterminal"),
    ("section.actions", "액션"),
    ("section.common", "공통 옵션"),
    ("section.options", "옵션"),
    ("section.preview", "실행할 명령"),
    ("tab.output", "출력"),
    ("tab.server", "서버 콘솔"),
    ("button.run", "실행"),
    ("button.stop", "중지"),
    ("button.copy", "복사"),
    ("button.copy_all", "전체 복사"),
    ("button.clear", "지우기"),
    ("button.browse", "찾아보기…"),
    ("button.cancel", "취소"),
    ("button.confirm", "계속"),
    ("button.server_stop", "서버 정지"),
    ("button.uninstall_apply", "지우기"),
    ("button.otp_install", "설치"),
    ("button.otp_uninstall", "제거"),
    ("button.otp_status", "상태"),
    ("button.quit", "종료"),
    ("label.port", "포트"),
    ("label.home", "홈"),
    ("label.default", "비우면 기본값"),
    ("label.no_options", "옵션이 없습니다"),
    ("launcher.start", "시작"),
    ("launcher.window", "창 열기"),
    ("launcher.stop", "정지"),
    ("launcher.restart", "다시 시작"),
    ("launcher.copy_url", "주소 복사"),
    ("launcher.options", "옵션"),
    ("launcher.opt.start", "시작 옵션"),
    ("launcher.opt.stop", "정지 옵션"),
    ("launcher.opt.window", "창 열기 옵션"),
    ("launcher.expose", "다른 기기 접속"),
    ("launcher.foreground", "GUI 안에서 실행"),
    ("invalid.port", "포트는 1~65535 사이의 수입니다."),
    ("invalid.backup_out", "백업을 저장할 파일을 고르세요."),
    ("invalid.restore_zip", "복원할 백업 파일을 고르세요."),
    (
        "invalid.rollback_gen",
        "세대는 비우거나 1 이상의 수로 넣으세요.",
    ),
    ("invalid.config_value", "이 설정 키에 맞지 않는 값입니다."),
    ("invalid.options", "이 명령에 맞지 않는 옵션이 있습니다."),
    ("launcher.back", "도구"),
    ("launcher.tools", "도구"),
    ("launcher.log", "로그"),
    ("launcher.state.checking", "확인 중"),
    ("launcher.state.stopped", "서버 꺼짐"),
    ("launcher.state.running", "실행 중"),
    ("launcher.banner.port", "포트 {port}"),
    ("launcher.hint.checking", "서버 상태를 확인하고 있습니다"),
    ("launcher.hint.stopped", "시작을 누르면 수달이 깨어납니다"),
    ("launcher.hint.running", "수달이 터미널을 지키는 중"),
    ("launcher.log_empty", "아직 실행한 것이 없습니다"),
    ("status.output_empty", "실행하면 출력이 여기에 나옵니다"),
    (
        "status.server_empty",
        "시작에서 'GUI 안에서 서버를 실행한다'를 켜고 실행하면 서버 로그가 여기에 나옵니다",
    ),
    ("label.not_taken", "이 액션은 받지 않습니다"),
    ("action.start", "시작"),
    (
        "action.start.brief",
        "서버를 띄운다 (필요하면 otterminald 도 함께)",
    ),
    ("action.stop", "정지"),
    ("action.stop.brief", "서버를 정지한다"),
    ("action.migrate", "마이그레이션"),
    (
        "action.migrate.brief",
        "워크스페이스 데이터를 최신 스키마로 변환한다",
    ),
    ("action.rollback", "되돌리기"),
    ("action.rollback.brief", "상태 파일을 백업 세대로 되돌린다"),
    ("action.window", "창 열기"),
    ("action.window.brief", "돌고 있는 서버에 창을 연다"),
    ("action.backup", "백업"),
    ("action.backup.brief", "홈 전체를 zip 하나로 담는다"),
    ("action.restore", "복원"),
    ("action.restore.brief", "백업 zip 을 홈에 되돌린다"),
    ("action.uninstall", "정리"),
    (
        "action.uninstall.brief",
        "지울 것을 보이고, 확인하면 지운다",
    ),
    ("action.service", "서비스 정의"),
    (
        "action.service.brief",
        "OS 감독자(launchd·systemd)에 넣을 정의를 만든다",
    ),
    ("action.update", "업데이트 확인"),
    ("action.update.brief", "최신 판이 있는지 확인한다"),
    ("action.config", "설정"),
    (
        "action.config.brief",
        "설정의 실효값과 출처를 보이고 대조한다",
    ),
    ("action.health", "상태 확인"),
    (
        "action.health.brief",
        "서버와 otterminald 의 상태를 확인한다",
    ),
    ("action.doctor", "진단"),
    (
        "action.doctor.brief",
        "이 호스트에서 플랫폼 계층이 동작하는지 확인한다",
    ),
    ("action.verify", "종단 검사"),
    (
        "action.verify.brief",
        "격리 인스턴스를 띄워 종단간 표면을 훑는다",
    ),
    ("action.otp", "OTP 도우미"),
    (
        "action.otp.brief",
        "채팅 강제 삭제·강퇴를 사람만 하게 하는 도우미",
    ),
    ("action.version", "판 정보"),
    ("action.version.brief", "판·대상·런타임을 보인다"),
    ("opt.start.mode", "데몬 처리"),
    (
        "opt.start.mode_default",
        "기본 — 세션을 유지하며 데몬을 교체한다",
    ),
    (
        "opt.start.server_only",
        "서버만 다시 띄운다 (--server-only)",
    ),
    (
        "opt.start.refresh_daemon",
        "데몬을 새로 띄운다 — 터미널 세션을 잃는다 (--refresh-daemon)",
    ),
    (
        "opt.start.expose",
        "다른 기기에서 접속을 허용한다 (--expose)",
    ),
    (
        "opt.start.isolated",
        "임시 홈과 빈 포트로 띄운다 (--isolated)",
    ),
    (
        "opt.start.foreground",
        "GUI 안에서 서버를 실행한다 (--foreground)",
    ),
    ("opt.stop.all", "otterminald 까지 정지한다 (--all)"),
    (
        "opt.migrate.dry_run",
        "변환 내용만 보이고 파일을 건드리지 않는다 (--dry-run)",
    ),
    ("opt.rollback.file", "되돌릴 파일"),
    ("opt.rollback.gen", "세대 번호"),
    (
        "opt.rollback.gen_hint",
        "비우면 되돌릴 수 있는 세대 목록을 본다",
    ),
    ("opt.backup.out", "저장할 zip 경로"),
    ("opt.restore.zip", "되돌릴 zip 경로"),
    (
        "opt.uninstall.purge",
        "설정·배치·메모장까지 전부 지운다 (--purge)",
    ),
    (
        "opt.uninstall.hint",
        "먼저 실행으로 지울 목록을 본 뒤, 지우기를 누른다",
    ),
    ("opt.service.out", "저장할 파일 경로"),
    ("opt.service.out_hint", "비우면 출력 패널에 보인다"),
    (
        "opt.update.check",
        "밖으로 나가 최신 판을 확인한다 (--check)",
    ),
    ("opt.config.sub", "하위 명령"),
    ("opt.config.json", "기계가 읽는 형태 (--json)"),
    ("opt.config.key", "키"),
    ("opt.config.value", "값"),
    ("opt.health.daemon", "데몬의 낡음만 본다 (--daemon)"),
    ("opt.doctor.bundle", "진단 번들(zip) 경로 (선택)"),
    ("opt.verify.repo", "git 검사 대상 저장소 (선택)"),
    ("opt.otp.hint", "설치·제거는 관리자 암호를 묻는다"),
    ("confirm.title", "확인"),
    (
        "confirm.refresh_daemon",
        "데몬을 새로 띄웁니다. 열린 터미널 세션이 모두 끝납니다.",
    ),
    (
        "confirm.stop_all",
        "서버와 otterminald 를 모두 정지합니다. 터미널 세션이 끝납니다.",
    ),
    ("confirm.rollback", "고른 상태 파일을 그 세대로 덮어씁니다."),
    (
        "confirm.restore",
        "zip 의 내용으로 홈을 덮어씁니다. 되돌릴 수 없습니다.",
    ),
    (
        "confirm.uninstall",
        "목록의 파일을 지웁니다. 되돌릴 수 없습니다.",
    ),
    (
        "confirm.quit",
        "GUI 안에서 도는 서버가 있습니다. 서버를 멈추고 종료할까요? (다른 실행은 계속 돕니다)",
    ),
    ("status.exit_ok", "끝났습니다 (종료 코드 {code})"),
    ("status.exit_fail", "실패했습니다 (종료 코드 {code})"),
    ("status.killed", "끝냈습니다"),
    ("status.spawn_failed", "실행하지 못했습니다: {err}"),
    ("status.cancelled", "취소했습니다"),
    ("status.server_stopping", "서버를 정지하는 중입니다…"),
    (
        "status.server_killed",
        "서버가 제때 끝나지 않아 강제로 끝냈습니다",
    ),
    ("status.dropped", "앞의 {n}줄은 보관 한도를 넘어 버렸습니다"),
    (
        "status.otp_unsupported",
        "이 OS 에서는 도우미를 지원하지 않습니다",
    ),
    (
        "status.no_pkexec",
        "pkexec 가 없습니다. 터미널에서 다음을 실행하세요:",
    ),
    (
        "status.windows_console",
        "설치 결과와 비밀은 새로 열린 콘솔 창에 나옵니다.",
    ),
    (
        "font.missing",
        "Korean font not found. Install a CJK font (e.g. fonts-noto-cjk).",
    ),
];

pub(crate) const EN: &[(&str, &str)] = &[
    ("app.title", "Otterminal"),
    ("section.actions", "Actions"),
    ("section.common", "Common options"),
    ("section.options", "Options"),
    ("section.preview", "Command"),
    ("tab.output", "Output"),
    ("tab.server", "Server console"),
    ("button.run", "Run"),
    ("button.stop", "Stop"),
    ("button.copy", "Copy"),
    ("button.copy_all", "Copy all"),
    ("button.clear", "Clear"),
    ("button.browse", "Browse…"),
    ("button.cancel", "Cancel"),
    ("button.confirm", "Continue"),
    ("button.server_stop", "Stop server"),
    ("button.uninstall_apply", "Delete"),
    ("button.otp_install", "Install"),
    ("button.otp_uninstall", "Uninstall"),
    ("button.otp_status", "Status"),
    ("button.quit", "Quit"),
    ("label.port", "Port"),
    ("label.home", "Home"),
    ("label.default", "Empty means default"),
    ("label.no_options", "No options"),
    ("launcher.start", "Start"),
    ("launcher.window", "Open window"),
    ("launcher.stop", "Stop"),
    ("launcher.restart", "Restart"),
    ("launcher.copy_url", "Copy address"),
    ("launcher.options", "Options"),
    ("launcher.opt.start", "Start options"),
    ("launcher.opt.stop", "Stop options"),
    ("launcher.opt.window", "Window options"),
    ("launcher.expose", "Allow other devices"),
    ("launcher.foreground", "Run inside the GUI"),
    ("invalid.port", "The port must be a number from 1 to 65535."),
    (
        "invalid.backup_out",
        "Choose the file to save the backup to.",
    ),
    ("invalid.restore_zip", "Choose the backup file to restore."),
    (
        "invalid.rollback_gen",
        "Leave the generation empty or enter a number of 1 or more.",
    ),
    (
        "invalid.config_value",
        "The value does not fit this setting key.",
    ),
    ("invalid.options", "Some options do not fit this command."),
    ("launcher.back", "Tools"),
    ("launcher.tools", "Tools"),
    ("launcher.log", "Log"),
    ("launcher.state.checking", "Checking"),
    ("launcher.state.stopped", "Server stopped"),
    ("launcher.state.running", "Running"),
    ("launcher.banner.port", "port {port}"),
    ("launcher.hint.checking", "Checking the server"),
    ("launcher.hint.stopped", "Press Start to wake the otter"),
    (
        "launcher.hint.running",
        "The otter is guarding your terminals",
    ),
    ("launcher.log_empty", "Nothing has run yet"),
    (
        "status.output_empty",
        "Output appears here after you run an action",
    ),
    (
        "status.server_empty",
        "Run Start with \"Run the server inside the GUI\" to see server logs here",
    ),
    ("label.not_taken", "Not used by this action"),
    ("action.start", "Start"),
    (
        "action.start.brief",
        "Start the server (and otterminald if needed)",
    ),
    ("action.stop", "Stop"),
    ("action.stop.brief", "Stop the server"),
    ("action.migrate", "Migrate"),
    (
        "action.migrate.brief",
        "Convert workspace data to the latest schema",
    ),
    ("action.rollback", "Rollback"),
    (
        "action.rollback.brief",
        "Restore a state file from a backup generation",
    ),
    ("action.window", "Window"),
    ("action.window.brief", "Open a window on the running server"),
    ("action.backup", "Backup"),
    ("action.backup.brief", "Save the whole home into one zip"),
    ("action.restore", "Restore"),
    (
        "action.restore.brief",
        "Put a backup zip back into the home",
    ),
    ("action.uninstall", "Uninstall"),
    (
        "action.uninstall.brief",
        "Show what will be deleted, then delete on confirm",
    ),
    ("action.service", "Service"),
    (
        "action.service.brief",
        "Write a definition for the OS supervisor (launchd, systemd)",
    ),
    ("action.update", "Update"),
    ("action.update.brief", "Check for a newer version"),
    ("action.config", "Config"),
    (
        "action.config.brief",
        "Show effective settings and their sources, and validate them",
    ),
    ("action.health", "Health"),
    ("action.health.brief", "Check the server and otterminald"),
    ("action.doctor", "Doctor"),
    (
        "action.doctor.brief",
        "Check that the platform layer works on this host",
    ),
    ("action.verify", "Verify"),
    (
        "action.verify.brief",
        "Start an isolated instance and check the end-to-end surface",
    ),
    ("action.otp", "OTP helper"),
    (
        "action.otp.brief",
        "Helper that lets only humans force-delete or kick in chat",
    ),
    ("action.version", "Version"),
    ("action.version.brief", "Show version, target and runtime"),
    ("opt.start.mode", "Daemon handling"),
    (
        "opt.start.mode_default",
        "Default — replace the daemon and keep sessions",
    ),
    (
        "opt.start.server_only",
        "Restart only the server (--server-only)",
    ),
    (
        "opt.start.refresh_daemon",
        "Start a new daemon — terminal sessions are lost (--refresh-daemon)",
    ),
    (
        "opt.start.expose",
        "Allow other devices to connect (--expose)",
    ),
    (
        "opt.start.isolated",
        "Use a temporary home and a free port (--isolated)",
    ),
    (
        "opt.start.foreground",
        "Run the server inside the GUI (--foreground)",
    ),
    ("opt.stop.all", "Also stop otterminald (--all)"),
    (
        "opt.migrate.dry_run",
        "Show the changes only, do not touch files (--dry-run)",
    ),
    ("opt.rollback.file", "File to restore"),
    ("opt.rollback.gen", "Generation"),
    (
        "opt.rollback.gen_hint",
        "Empty shows the available generations",
    ),
    ("opt.backup.out", "Zip file to write"),
    ("opt.restore.zip", "Zip file to restore"),
    (
        "opt.uninstall.purge",
        "Delete everything, including settings, layout and notes (--purge)",
    ),
    (
        "opt.uninstall.hint",
        "Run first to see the list, then press Delete",
    ),
    ("opt.service.out", "File to write"),
    (
        "opt.service.out_hint",
        "Empty prints it in the output panel",
    ),
    (
        "opt.update.check",
        "Go online and check for a newer version (--check)",
    ),
    ("opt.config.sub", "Subcommand"),
    ("opt.config.json", "Machine-readable output (--json)"),
    ("opt.config.key", "Key"),
    ("opt.config.value", "Value"),
    (
        "opt.health.daemon",
        "Check only whether the daemon is stale (--daemon)",
    ),
    (
        "opt.doctor.bundle",
        "Diagnostic bundle (zip) path (optional)",
    ),
    ("opt.verify.repo", "Repository for git checks (optional)"),
    (
        "opt.otp.hint",
        "Install and uninstall ask for the administrator password",
    ),
    ("confirm.title", "Confirm"),
    (
        "confirm.refresh_daemon",
        "A new daemon will start. All open terminal sessions will end.",
    ),
    (
        "confirm.stop_all",
        "The server and otterminald will stop. Terminal sessions will end.",
    ),
    (
        "confirm.rollback",
        "The selected state file will be overwritten with that generation.",
    ),
    (
        "confirm.restore",
        "The home will be overwritten with the zip contents. This cannot be undone.",
    ),
    (
        "confirm.uninstall",
        "The listed files will be deleted. This cannot be undone.",
    ),
    (
        "confirm.quit",
        "A server is running inside the GUI. Stop it and quit? (Other runs keep running.)",
    ),
    ("status.exit_ok", "Finished (exit code {code})"),
    ("status.exit_fail", "Failed (exit code {code})"),
    ("status.killed", "Terminated"),
    ("status.spawn_failed", "Could not run: {err}"),
    ("status.cancelled", "Cancelled"),
    ("status.server_stopping", "Stopping the server…"),
    (
        "status.server_killed",
        "The server did not stop in time and was terminated",
    ),
    (
        "status.dropped",
        "{n} earlier lines were dropped (buffer limit)",
    ),
    (
        "status.otp_unsupported",
        "The helper is not supported on this OS",
    ),
    (
        "status.no_pkexec",
        "pkexec was not found. Run this in a terminal:",
    ),
    (
        "status.windows_console",
        "The result and secrets are shown in the new console window.",
    ),
    (
        "font.missing",
        "Korean font not found. Install a CJK font (e.g. fonts-noto-cjk).",
    ),
];

#[cfg(test)]
#[path = "tests/i18n.rs"]
mod tests;
