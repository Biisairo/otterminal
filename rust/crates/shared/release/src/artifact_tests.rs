use super::*;
use std::fs;

#[test]
fn only_the_exact_release_asset_url_is_allowed() {
    let ok = "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS";
    assert_eq!(expected_url("v2.1.0", "SHA256SUMS"), ok);
    assert!(allowed_url(ok, "v2.1.0", "SHA256SUMS"));
    for bad in [
        "http://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://github.com/other/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.0.0/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/../../x/SHA256SUMS",
        "https://github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS?x=1",
        "https://github.com:444/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "https://u@github.com/Biisairo/otterminal/releases/download/v2.1.0/SHA256SUMS",
        "",
    ] {
        assert!(!allowed_url(bad, "v2.1.0", "SHA256SUMS"), "{bad}");
    }
    assert!(!allowed_url(ok, "v2.1.0", "Otterminal-windows-amd64.exe"));
    assert!(!allowed_url(
        "https://github.com/Biisairo/otterminal/releases/download//SHA256SUMS",
        "",
        "SHA256SUMS"
    ));
}

#[test]
fn sums_entry_reads_the_named_line() {
    let sums = "ABCDEF  Otterminal-windows-amd64.exe\n0123  *Otterminal-linux-x86_64.AppImage\n";
    assert_eq!(
        sums_entry(sums, "Otterminal-windows-amd64.exe").as_deref(),
        Some("abcdef")
    );
    assert_eq!(
        sums_entry(sums, "Otterminal-linux-x86_64.AppImage").as_deref(),
        Some("0123")
    );
    assert_eq!(sums_entry(sums, "없음"), None);
    assert_eq!(sums_entry(sums, "Otterminal-windows"), None);
}

#[test]
fn verify_accepts_match_and_removes_file_on_mismatch() {
    let d = tempfile::tempdir().unwrap();
    let f = d.path().join("a");
    fs::write(&f, b"hello").unwrap();
    let good = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
    assert_eq!(sha256_file(&f).unwrap(), good);
    let sums = format!("{good}  a\n");
    assert!(verify(&f, &sums, "a").is_ok());
    assert!(f.exists());
    assert!(verify(&f, "00  a\n", "a").is_err());
    assert!(!f.exists());
    fs::write(&f, b"hello").unwrap();
    assert!(verify(&f, &sums, "b").is_err());
    assert!(!f.exists());
}

#[test]
fn swap_keeps_one_old_and_replaces() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("app.exe");
    let new = d.path().join("app.exe.download");
    fs::write(&app, b"v1").unwrap();
    fs::write(&new, b"v2").unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(&app).unwrap(), b"v2");
    assert_eq!(fs::read(old_path(&app)).unwrap(), b"v1");
    assert!(!new.exists());
    fs::write(&new, b"v3").unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(&app).unwrap(), b"v3");
    assert_eq!(fs::read(old_path(&app)).unwrap(), b"v2");
}

#[test]
fn swap_rolls_back_when_new_is_missing() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("app.exe");
    fs::write(&app, b"v1").unwrap();
    assert!(swap(&app, &d.path().join("none")).is_err());
    assert_eq!(fs::read(&app).unwrap(), b"v1");
    assert!(!old_path(&app).exists());
}

#[test]
fn swap_works_on_app_folders() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("Otterminal.app");
    let new = d.path().join("stage").join("Otterminal.app");
    fs::create_dir_all(app.join("Contents")).unwrap();
    fs::write(app.join("Contents/v"), b"1").unwrap();
    fs::create_dir_all(new.join("Contents")).unwrap();
    fs::write(new.join("Contents/v"), b"2").unwrap();
    fs::create_dir_all(old_path(&app)).unwrap();
    swap(&app, &new).unwrap();
    assert_eq!(fs::read(app.join("Contents/v")).unwrap(), b"2");
    assert_eq!(fs::read(old_path(&app).join("Contents/v")).unwrap(), b"1");
}
