use super::*;

const X64: &str = "x86_64";
const ARM: &str = "aarch64";

fn p(s: &str) -> PathBuf {
    PathBuf::from(s)
}

fn found(form: Form, path: &str) -> Result<Installed, Refusal> {
    Ok(Installed {
        form,
        path: p(path),
    })
}

#[test]
fn installed_by_form() {
    assert_eq!(
        installed(
            OsKind::Darwin,
            &p("/Applications/Otterminal.app/Contents/MacOS/otterminal"),
            None
        ),
        found(Form::AppBundle, "/Applications/Otterminal.app")
    );
    assert_eq!(
        installed(OsKind::Darwin, &p("/usr/local/bin/otterminal"), None),
        found(Form::Standalone, "/usr/local/bin/otterminal")
    );
    let run = p("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    let img = p("/home/u/Apps/Otterminal-linux-x86_64.AppImage");
    for os in [OsKind::Linux, OsKind::Wsl] {
        assert_eq!(
            installed(os, &run, Some(&img)),
            found(
                Form::AppImage,
                "/home/u/Apps/Otterminal-linux-x86_64.AppImage"
            )
        );
    }
    assert_eq!(
        installed(OsKind::Windows, &p("C:\\Tools\\Otterminal.exe"), None),
        found(Form::Standalone, "C:\\Tools\\Otterminal.exe")
    );
}

#[test]
fn appimage_of_another_app_is_not_ours() {
    let exe = p("/home/u/.otterminal/bin/otterminal");
    let other = p("/home/u/Apps/SomeTerminal.AppImage");
    assert_eq!(
        installed(OsKind::Linux, &exe, Some(&other)),
        found(Form::Standalone, "/home/u/.otterminal/bin/otterminal")
    );
}

#[test]
fn appimage_copy_without_its_file_is_refused() {
    let run = p("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    assert_eq!(
        installed(OsKind::Linux, &run, None),
        Err(Refusal::AppImageUnknown)
    );
}

#[test]
fn build_dir_is_refused_in_every_form() {
    for (os, exe) in [
        (OsKind::Linux, "/src/o/rust/target/debug/otterminal"),
        (
            OsKind::Darwin,
            "/src/o/rust/target/release/Otterminal.app/Contents/MacOS/otterminal",
        ),
        (
            OsKind::Windows,
            "C:\\src\\rust\\target\\release\\otterminal.exe",
        ),
    ] {
        assert_eq!(
            installed(os, &p(exe), None),
            Err(Refusal::BuildDir),
            "{exe}"
        );
    }
}

#[test]
fn asset_follows_release_table() {
    let mac = Some("Otterminal-darwin-universal.app.zip");
    let win = Some("Otterminal-windows-amd64.exe");
    for (os, arch, form, want) in [
        (OsKind::Darwin, ARM, Form::AppBundle, mac),
        (OsKind::Darwin, X64, Form::Standalone, mac),
        (
            OsKind::Linux,
            X64,
            Form::AppImage,
            Some("Otterminal-linux-x86_64.AppImage"),
        ),
        (
            OsKind::Linux,
            ARM,
            Form::AppImage,
            Some("Otterminal-linux-aarch64.AppImage"),
        ),
        (
            OsKind::Wsl,
            X64,
            Form::Standalone,
            Some("otterminal-linux-amd64"),
        ),
        (
            OsKind::Linux,
            ARM,
            Form::Standalone,
            Some("otterminal-linux-arm64"),
        ),
        (OsKind::Windows, X64, Form::Standalone, win),
        (OsKind::Windows, ARM, Form::Standalone, None),
        (OsKind::Linux, "riscv64", Form::Standalone, None),
        (OsKind::Linux, "riscv64", Form::AppImage, None),
    ] {
        assert_eq!(asset_name(os, arch, form), want, "{os} {arch} {form:?}");
    }
}

#[test]
fn launch_path_runs_what_was_replaced() {
    let exe = p("/home/u/.local/share/otterminal/app/v2.0.0/otterminal");
    let img = Installed {
        form: Form::AppImage,
        path: p("/a/O.AppImage"),
    };
    assert_eq!(img.launch_path(&exe), p("/a/O.AppImage"));
    let exe = p("/A/O.app/Contents/MacOS/otterminal");
    let app = Installed {
        form: Form::AppBundle,
        path: p("/A/O.app"),
    };
    assert_eq!(app.launch_path(&exe), exe);
}

#[test]
fn unpack_plain_file_is_executable_next_to_app() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("otterminal");
    let got = d.path().join("asset.download");
    std::fs::write(&got, b"new").unwrap();
    let new = unpack(OsKind::Linux, Form::Standalone, &got, &staged_path(&app)).unwrap();
    assert_eq!(new, staged_path(&app));
    assert_eq!(std::fs::read(&new).unwrap(), b"new");
    assert!(!got.exists());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            std::fs::metadata(&new).unwrap().permissions().mode() & 0o777,
            0o755
        );
    }
}

#[cfg(target_os = "macos")]
fn app_zip(dir: &Path) -> PathBuf {
    let app = dir.join("src").join("Otterminal.app");
    let bin = app.join("Contents").join("MacOS");
    std::fs::create_dir_all(&bin).unwrap();
    std::fs::write(bin.join("otterminal"), b"new").unwrap();
    let zip = dir.join("a.zip");
    let st = std::process::Command::new(command_path(DITTO).unwrap())
        .args(["-c", "-k", "--keepParent"])
        .arg(&app)
        .arg(&zip)
        .status()
        .unwrap();
    assert!(st.success());
    zip
}

#[cfg(target_os = "macos")]
#[test]
fn unpack_zip_by_form() {
    for (form, tail) in [
        (Form::AppBundle, "Otterminal.app"),
        (Form::Standalone, "Otterminal.app/Contents/MacOS/otterminal"),
    ] {
        let d = tempfile::tempdir().unwrap();
        let zip = app_zip(d.path());
        let out = d.path().join("out");
        let new = unpack(OsKind::Darwin, form, &zip, &out).unwrap();
        assert_eq!(new, out.join(tail));
        assert!(!zip.exists());
    }
}

#[test]
fn one_app_rejects_none_and_many() {
    let d = tempfile::tempdir().unwrap();
    assert!(one_app(d.path()).is_err());
    std::fs::create_dir_all(d.path().join("A.app")).unwrap();
    assert_eq!(one_app(d.path()).unwrap(), d.path().join("A.app"));
    std::fs::create_dir_all(d.path().join("B.app")).unwrap();
    assert!(one_app(d.path()).is_err());
}

fn release(assets: &[(&str, &str)]) -> Release {
    Release {
        tag: "v9.9.9".into(),
        link: String::new(),
        assets: assets
            .iter()
            .map(|(n, u)| crate::Asset {
                name: (*n).into(),
                url: (*u).into(),
            })
            .collect(),
    }
}

#[tokio::test]
async fn replace_keeps_app_when_asset_is_missing_or_foreign() {
    let d = tempfile::tempdir().unwrap();
    let app = d.path().join("otterminal");
    std::fs::write(&app, b"old").unwrap();
    let inst = Installed {
        form: Form::Standalone,
        path: app.clone(),
    };
    let name = "otterminal-linux-amd64";
    for rel in [
        release(&[]),
        release(&[
            (name, "https://evil.example/x"),
            ("SHA256SUMS", "https://evil.example/s"),
        ]),
    ] {
        let e = replace(OsKind::Linux, &inst, name, &rel).await.unwrap_err();
        assert!(e.contains("릴리스에"), "{e}");
        assert_eq!(std::fs::read(&app).unwrap(), b"old");
        assert_eq!(std::fs::read_dir(d.path()).unwrap().count(), 1);
    }
}
