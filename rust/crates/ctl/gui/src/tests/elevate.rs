use super::*;
use crate::entry::Os;

fn v(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn macos_uses_osascript_with_escaped_shell_command() {
    let e = elevate(
        Os::MacOs,
        "/Applications/Otterminal.app/Contents/MacOS/otterminal",
        &v(&["otp", "install", "--for-uid", "501"]),
    );
    assert_eq!(
        e,
        Elevation::Spawn {
            program: "osascript".into(),
            args: v(&[
                "-e",
                "do shell script \"/Applications/Otterminal.app/Contents/MacOS/otterminal otp install --for-uid 501\" with administrator privileges",
            ]),
        }
    );
}

#[test]
fn applescript_escapes_quotes_and_backslashes() {
    let s = applescript(r#"/a "b"/o\x"#, &v(&["it's"]));
    assert_eq!(
        s,
        r#"do shell script "'/a \"b\"/o\\x' 'it'\\''s'" with administrator privileges"#
    );
}

#[test]
fn linux_uses_pkexec_with_absolute_exe() {
    let e = elevate(
        Os::Linux,
        "/opt/o/otterminal",
        &v(&["otp", "uninstall", "--for-uid", "1000"]),
    );
    assert_eq!(
        e,
        Elevation::Spawn {
            program: "pkexec".into(),
            args: v(&["/opt/o/otterminal", "otp", "uninstall", "--for-uid", "1000"])
        }
    );
}

#[test]
fn windows_uses_runas_with_argv_quoting() {
    let e = elevate(
        Os::Windows,
        r"C:\P F\o.exe",
        &v(&["otp", "install", "--for-sid", "S-1-5-21-1", "--hold"]),
    );
    assert_eq!(
        e,
        Elevation::Runas {
            file: r"C:\P F\o.exe".into(),
            params: "otp install --for-sid S-1-5-21-1 --hold".into()
        }
    );
}

#[test]
fn windows_argv_quoting_rules() {
    assert_eq!(windows_params(&v(&["a b"])), r#""a b""#);
    assert_eq!(windows_params(&v(&[""])), r#""""#);
    assert_eq!(windows_params(&v(&[r#"a"b"#])), r#""a\"b""#);
    assert_eq!(windows_params(&v(&[r"a\b"])), r"a\b");
    assert_eq!(windows_params(&v(&[r"a b\"])), r#""a b\\""#);
    assert_eq!(windows_params(&v(&[r#"x\"y"#])), r#""x\\\"y""#);
}

#[test]
fn installer_args_per_os() {
    assert_eq!(
        installer_args(Os::MacOs, &Installer::Uid(501)),
        v(&["--for-uid", "501"])
    );
    assert_eq!(
        installer_args(Os::Linux, &Installer::Uid(1000)),
        v(&["--for-uid", "1000"])
    );
    assert_eq!(
        installer_args(Os::Windows, &Installer::Sid("S-1-5-21-9".into())),
        v(&["--for-sid", "S-1-5-21-9", "--hold"])
    );
}

#[test]
fn cancel_detection() {
    assert_eq!(
        classify(
            Os::MacOs,
            Some(1),
            "0:52: execution error: User canceled. (-128)"
        ),
        Outcome::Cancelled
    );
    assert_eq!(classify(Os::MacOs, Some(1), "boom"), Outcome::Exited(1));
    assert_eq!(classify(Os::MacOs, Some(0), ""), Outcome::Exited(0));
    assert_eq!(classify(Os::Linux, Some(126), ""), Outcome::Cancelled);
    assert_eq!(classify(Os::Linux, Some(127), ""), Outcome::Exited(127));
    assert_eq!(classify(Os::Windows, None, ""), Outcome::Cancelled);
    assert_eq!(classify(Os::Windows, Some(3), ""), Outcome::Exited(3));
}

#[test]
fn sudo_hint_for_missing_pkexec() {
    assert_eq!(
        sudo_hint("/opt/o b/otterminal", &v(&["otp", "install"])),
        "sudo '/opt/o b/otterminal' otp install"
    );
}
