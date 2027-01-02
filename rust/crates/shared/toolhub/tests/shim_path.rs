use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use otter_shared_otterenv::{agent_shim_dir_of, agent_shims_dir_in};

struct Desk(tempfile::TempDir);

impl Desk {
    fn new() -> Self {
        let desk = Self(tempfile::tempdir().unwrap());
        for cmd in ["omp", "pi"] {
            let dir = desk.shim(cmd);
            desk.put(&dir, cmd);
            desk.put(&agent_shims_dir_in(&desk.bin()), cmd);
        }
        desk
    }

    fn at(&self, rel: &str) -> PathBuf {
        self.0.path().join(rel)
    }

    fn bin(&self) -> PathBuf {
        self.at("otter").join("bin")
    }

    fn shim(&self, cmd: &str) -> PathBuf {
        agent_shim_dir_of(&self.bin(), cmd)
    }

    fn put(&self, dir: &Path, cmd: &str) {
        fs::create_dir_all(dir).unwrap();
        let file = dir.join(format!("{cmd}{}", std::env::consts::EXE_SUFFIX));
        fs::write(&file, "#!/bin/sh\n").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&file, fs::Permissions::from_mode(0o755)).unwrap();
        }
    }

    fn run(&self, mut shell: Command, path: &str) -> Vec<String> {
        for rc in [".bash_profile", ".zshrc"] {
            fs::write(self.at(rc), format!("PATH='{path}'\n")).unwrap();
        }
        let out = shell
            .env("HOME", self.0.path())
            .env("OTTERMINAL_HOME", self.at("otter"))
            .env("PATH", path)
            .output()
            .unwrap();
        let text = String::from_utf8_lossy(&out.stdout).into_owned();
        let got: Vec<String> = text
            .lines()
            .filter_map(|l| l.split_once("PATH-IS "))
            .map(|(_, p)| p.trim_end().to_owned())
            .collect();
        assert!(
            !got.is_empty(),
            "{text}\n{}",
            String::from_utf8_lossy(&out.stderr)
        );
        got
    }
}

#[cfg(unix)]
mod posix {
    use super::*;

    const SHOW: &str = "printf 'PATH-IS %s\\n' \"$PATH\"";

    fn hooks() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../runtime/assets/shellhooks/posix")
    }

    fn shells(line: &str) -> Vec<(&'static str, Command)> {
        let mut out = Vec::new();
        if Path::new("/bin/bash").exists() {
            let mut bash = Command::new("/bin/bash");
            bash.arg("--rcfile")
                .arg(hooks().join("bash-hook.sh"))
                .args(["-i", "-c", line]);
            out.push(("bash", bash));
        }
        if Path::new("/bin/zsh").exists() {
            let mut zsh = Command::new("/bin/zsh");
            zsh.args(["-i", "-c", line])
                .env("ZDOTDIR", hooks().join("zdotdir"));
            out.push(("zsh", zsh));
        }
        out
    }

    fn dirs(list: &[&Path]) -> String {
        let list: Vec<_> = list.iter().map(|p| p.to_str().unwrap()).collect();
        list.join(":")
    }

    #[test]
    fn only_installed_commands_are_in_front() {
        let line = format!(
            "{SHOW}; mkdir -p \"$HOME/real\"; cp \"$HOME/other/omp\" \"$HOME/real/omp\"; _otter_shim_front; {SHOW}; \
             _otter_shim_front; {SHOW}; rm \"$HOME/real/omp\"; _otter_shim_front; {SHOW}"
        );
        for (name, shell) in shells(&line) {
            let desk = Desk::new();
            desk.put(&desk.at("other"), "omp");
            let real = desk.at("real");
            let path = format!("{}:/usr/bin:/bin", real.display());
            let on = format!("{}:{path}", desk.shim("omp").display());
            let got = desk.run(shell, &path);
            assert_eq!(got, [path.clone(), on.clone(), on, path], "{name}");
        }
    }

    #[test]
    fn an_inherited_path_is_put_right_and_the_rest_stays() {
        for (name, shell) in shells(SHOW) {
            let desk = Desk::new();
            let (real, spaced) = (desk.at("real"), desk.at("with space"));
            desk.put(&spaced, "pi");
            fs::create_dir_all(real.join("omp")).unwrap();
            let all = agent_shims_dir_in(&desk.bin());
            let tail = format!("{}::/usr/bin:{}:/bin:", real.display(), spaced.display());
            let given = format!("{}:{tail}", dirs(&[&all, &desk.shim("omp"), &all]));
            let want = format!("{}:{tail}", desk.shim("pi").display());
            assert_eq!(desk.run(shell, &given), [want], "{name}");
        }
    }

    #[test]
    fn a_file_that_cannot_run_is_not_a_command() {
        for (name, shell) in shells(SHOW) {
            let desk = Desk::new();
            fs::create_dir_all(desk.at("real")).unwrap();
            fs::write(desk.at("real").join("pi"), "x").unwrap();
            let path = format!("{}:/usr/bin:/bin", desk.at("real").display());
            assert_eq!(desk.run(shell, &path), [path.as_str()], "{name}");
        }
    }
}

#[cfg(windows)]
#[test]
fn powershell_puts_only_installed_commands_in_front() {
    let desk = Desk::new();
    desk.put(&desk.at("real"), "omp");
    let hook = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../runtime/assets/shellhooks/windows/powershell-hook.ps1");
    let show = "Write-Output \"PATH-IS $env:PATH\"";
    let line = format!(
        ". '{}'; {show}; Remove-Item '{}'; __otterminalShimFront; {show}",
        hook.display(),
        desk.at("real").join("omp.exe").display()
    );
    let mut shell = Command::new("powershell.exe");
    shell.args([
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &line,
    ]);
    let system = std::env::var("PATH").unwrap();
    let system: Vec<_> = system.split(';').filter(|d| !d.is_empty()).collect();
    let rest = format!("{};{}", desk.at("real").display(), system.join(";"));
    let given = format!("{};{rest}", agent_shims_dir_in(&desk.bin()).display());
    let want = format!("{};{rest}", desk.shim("omp").display());
    assert_eq!(desk.run(shell, &given), [want, rest]);
}
