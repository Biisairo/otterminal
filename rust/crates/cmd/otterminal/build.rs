#[cfg(feature = "gui")]
mod gui_resource {
    use std::env;
    use std::fs;
    use std::path::{Path, PathBuf};

    const RC_TEMPLATE: &str = "windows/otterminal.rc.in";
    const ICON: &str = "../../ctl/gui/assets/icon/otterminal.ico";
    const LICENSE: &str = "../../../../LICENSE";
    const VERSION_ENV: &str = "OTTERMINAL_BUILD_VERSION";
    const RC_NAME: &str = "otterminal.rc";

    fn rc_path(p: &Path) -> String {
        p.display().to_string().replace('\\', "\\\\")
    }

    pub fn embed() {
        println!("cargo:rerun-if-changed={RC_TEMPLATE}");
        println!("cargo:rerun-if-changed={ICON}");
        println!("cargo:rerun-if-env-changed={VERSION_ENV}");
        if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
            return;
        }
        let dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap_or_default());
        let out = PathBuf::from(env::var("OUT_DIR").unwrap_or_default());
        let pkg = env::var("CARGO_PKG_VERSION").unwrap_or_default();
        let version = env::var(VERSION_ENV)
            .ok()
            .filter(|v| !v.is_empty())
            .unwrap_or(pkg);
        let copyright = fs::read_to_string(dir.join(LICENSE))
            .ok()
            .and_then(|s| {
                s.lines()
                    .find(|l| l.starts_with("Copyright"))
                    .map(str::to_owned)
            })
            .unwrap_or_default();
        let template = fs::read_to_string(dir.join(RC_TEMPLATE)).unwrap_or_default();
        let rc = template
            .replace("@ICON@", &rc_path(&dir.join(ICON)))
            .replace(
                "@MAJOR@",
                &env::var("CARGO_PKG_VERSION_MAJOR").unwrap_or_default(),
            )
            .replace(
                "@MINOR@",
                &env::var("CARGO_PKG_VERSION_MINOR").unwrap_or_default(),
            )
            .replace(
                "@PATCH@",
                &env::var("CARGO_PKG_VERSION_PATCH").unwrap_or_default(),
            )
            .replace("@VERSION@", &version)
            .replace("@COPYRIGHT@", &copyright);
        let rc_file = out.join(RC_NAME);
        if fs::write(&rc_file, rc).is_err() {
            panic!("리소스 파일을 쓰지 못했습니다: {}", rc_file.display());
        }
        if let Err(e) = embed_resource::compile(&rc_file, embed_resource::NONE).manifest_optional()
        {
            panic!("Windows 리소스를 넣지 못했습니다: {e}");
        }
    }
}

fn main() {
    #[cfg(feature = "gui")]
    gui_resource::embed();
}
