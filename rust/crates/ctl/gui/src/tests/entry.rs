use super::*;

fn env_of(pairs: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> {
    let owned: Vec<(String, String)> = pairs
        .iter()
        .map(|(k, v)| ((*k).to_owned(), (*v).to_owned()))
        .collect();
    move |k| owned.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone())
}

#[test]
fn linux_needs_display_or_wayland() {
    assert!(!has_display(Os::Linux, &env_of(&[])));
    assert!(!has_display(
        Os::Linux,
        &env_of(&[("DISPLAY", ""), ("WAYLAND_DISPLAY", "")])
    ));
    assert!(has_display(Os::Linux, &env_of(&[("DISPLAY", ":0")])));
    assert!(has_display(
        Os::Linux,
        &env_of(&[("WAYLAND_DISPLAY", "wayland-0")])
    ));
}

#[test]
fn macos_without_ssh_has_display() {
    assert!(has_display(Os::MacOs, &env_of(&[])));
    assert!(has_display(Os::MacOs, &env_of(&[("SSH_TTY", "")])));
    assert!(!has_display(
        Os::MacOs,
        &env_of(&[("SSH_CONNECTION", "1.2.3.4 5 6.7.8.9 22")])
    ));
    assert!(!has_display(
        Os::MacOs,
        &env_of(&[("SSH_TTY", "/dev/ttys001")])
    ));
}

#[test]
fn windows_always_has_display() {
    assert!(has_display(Os::Windows, &env_of(&[])));
    assert!(has_display(
        Os::Windows,
        &env_of(&[("SSH_CONNECTION", "x")])
    ));
}

#[test]
fn current_os_matches_target() {
    let want = if cfg!(target_os = "macos") {
        Os::MacOs
    } else if cfg!(windows) {
        Os::Windows
    } else {
        Os::Linux
    };
    assert_eq!(Os::current(), want);
}

// FR-GUI-10·12: 인자가 없고 디스플레이가 있을 때만 GUI 다.
#[test]
fn opens_gui_only_without_args_and_with_display() {
    assert!(opens_gui(&[], true));
    assert!(!opens_gui(&[], false));
    assert!(!opens_gui(&["start".to_owned()], true));
    assert!(!opens_gui(&["--help".to_owned()], true));
}

// FR-GUI-13: GUI 판의 gui 액션은 디스플레이가 없으면 알리고 1 이다.
#[test]
fn launch_reports_missing_display() {
    let mut err = Vec::new();
    assert_eq!(launch_with(false, &|| 0, &mut err), 1);
    assert!(String::from_utf8(err).unwrap().contains("디스플레이"));
    let mut err = Vec::new();
    assert_eq!(launch_with(true, &|| 5, &mut err), 5);
    assert!(err.is_empty());
}
