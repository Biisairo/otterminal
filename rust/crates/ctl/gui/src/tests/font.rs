use super::*;
use crate::entry::Os;
use std::path::{Path, PathBuf};

#[test]
fn candidates_per_os() {
    let none = |_: &str| None;
    let mac = candidates(Os::MacOs, &none);
    assert!(mac.iter().any(|p| p.ends_with("AppleSDGothicNeo.ttc")));
    let lin = candidates(Os::Linux, &none);
    assert!(
        lin.iter()
            .any(|p| p.to_string_lossy().contains("NotoSansCJK"))
    );
    assert!(lin.iter().any(|p| p.to_string_lossy().contains("Nanum")));
    let win = candidates(Os::Windows, &|k: &str| {
        (k == "WINDIR").then(|| r"D:\Win".to_owned())
    });
    assert_eq!(
        win[0],
        PathBuf::from(r"D:\Win").join("Fonts").join("malgun.ttf")
    );
    let win_default = candidates(Os::Windows, &none);
    assert_eq!(
        win_default[0],
        PathBuf::from(r"C:\Windows")
            .join("Fonts")
            .join("malgun.ttf")
    );
}

#[test]
fn picks_first_readable_candidate() {
    let c = vec![
        PathBuf::from("/a"),
        PathBuf::from("/b"),
        PathBuf::from("/c"),
    ];
    let read = |p: &Path| (p != Path::new("/a")).then(|| p.to_string_lossy().as_bytes().to_vec());
    assert_eq!(
        pick(&c, &read),
        FontPick::System(PathBuf::from("/b"), b"/b".to_vec())
    );
}

#[test]
fn empty_file_is_not_a_font() {
    let c = vec![PathBuf::from("/a"), PathBuf::from("/b")];
    let read = |p: &Path| {
        Some(if p == Path::new("/a") {
            Vec::new()
        } else {
            vec![1]
        })
    };
    assert_eq!(
        pick(&c, &read),
        FontPick::System(PathBuf::from("/b"), vec![1])
    );
}

#[test]
fn falls_back_to_embedded() {
    let c = vec![PathBuf::from("/a")];
    assert_eq!(pick(&c, &|_: &Path| None), FontPick::Embedded);
    assert_eq!(pick(&[], &|_: &Path| None), FontPick::Embedded);
}

#[test]
fn read_file_reads_real_files() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("f.ttf");
    std::fs::write(&p, b"abc").unwrap();
    assert_eq!(read_file(&p), Some(b"abc".to_vec()));
    assert_eq!(read_file(&d.path().join("none")), None);
}
