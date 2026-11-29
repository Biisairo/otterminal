use super::*;
use crate::entry::Os;

fn v(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn posix_quotes_only_when_needed() {
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["start", "--port", "80"])),
        "otterminal start --port 80"
    );
    assert_eq!(
        command_line(
            Os::MacOs,
            "otterminal",
            &v(&["backup", "--out", "/a b.zip"])
        ),
        "otterminal backup --out '/a b.zip'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["x", "it's"])),
        r"otterminal x 'it'\''s'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&["홈"])),
        "otterminal '홈'"
    );
    assert_eq!(
        command_line(Os::Linux, "otterminal", &v(&[""])),
        "otterminal ''"
    );
    assert_eq!(
        command_line(Os::Linux, "/a b/otterminal", &v(&[])),
        "'/a b/otterminal'"
    );
}

#[test]
fn powershell_doubles_single_quotes() {
    assert_eq!(
        command_line(
            Os::Windows,
            "otterminal.exe",
            &v(&["backup", "--out", r"C:\a b.zip"])
        ),
        r"otterminal.exe backup --out 'C:\a b.zip'"
    );
    assert_eq!(
        command_line(Os::Windows, "otterminal.exe", &v(&["it's"])),
        "otterminal.exe 'it''s'"
    );
    assert_eq!(
        command_line(Os::Windows, r"C:\x y\o.exe", &v(&["version"])),
        r"& 'C:\x y\o.exe' version"
    );
}
