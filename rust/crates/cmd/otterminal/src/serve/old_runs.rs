use std::io::ErrorKind;
use std::path::Path;
use std::{fs, iter};

use otter_shared_otterlog::warnf;
use otter_shared_platform::STATE_FILE_GENERATIONS;

const FILE: &str = "runs.json";

pub(crate) fn remove(home: &Path) {
    let generations = (1..=STATE_FILE_GENERATIONS).map(|n| format!("{FILE}.bak.{n}"));
    for name in iter::once(FILE.to_owned()).chain(generations) {
        let path = home.join(name);
        let removed = fs::symlink_metadata(&path).and_then(|m| {
            if m.is_file() {
                fs::remove_file(&path)
            } else {
                Ok(())
            }
        });
        if let Err(e) = removed
            && e.kind() != ErrorKind::NotFound
        {
            warnf!(None, "옛 Run 기록을 지우지 못했다 {}: {e}", path.display());
        }
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::remove;

    const OWN: [&str; 4] = [
        "runs.json",
        "runs.json.bak.1",
        "runs.json.bak.2",
        "runs.json.bak.3",
    ];

    fn names(home: &std::path::Path) -> Vec<String> {
        let mut out: Vec<String> = fs::read_dir(home)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        out.sort();
        out
    }

    #[test]
    fn the_record_and_its_generations_go() {
        let home = tempfile::tempdir().unwrap();
        for n in OWN {
            fs::write(home.path().join(n), "{}").unwrap();
        }
        remove(home.path());
        assert!(names(home.path()).is_empty());
        remove(home.path());
    }

    #[test]
    fn other_names_and_folders_stay() {
        let home = tempfile::tempdir().unwrap();
        let kept = [
            "runs.json.bak",
            "runs.json.bak.10",
            "runs.json.bak.1.zip",
            "runs.json.before-rollback-1",
            "tools.json",
        ];
        for n in kept {
            fs::write(home.path().join(n), "{}").unwrap();
        }
        fs::create_dir(home.path().join("runs.json")).unwrap();
        fs::write(home.path().join("runs.json/in"), "x").unwrap();
        fs::create_dir_all(home.path().join("worktrees/r1")).unwrap();
        fs::write(home.path().join("runs.json.bak.2"), "{}").unwrap();
        remove(home.path());
        let mut want: Vec<&str> = kept.to_vec();
        want.extend(["runs.json", "worktrees"]);
        want.sort();
        assert_eq!(names(home.path()), want);
        assert!(home.path().join("runs.json/in").exists());
        assert!(home.path().join("worktrees/r1").exists());
    }

    #[cfg(unix)]
    #[test]
    fn a_link_is_not_followed() {
        let home = tempfile::tempdir().unwrap();
        let far = tempfile::tempdir().unwrap();
        fs::write(far.path().join("mine"), "x").unwrap();
        std::os::unix::fs::symlink(far.path().join("mine"), home.path().join("runs.json")).unwrap();
        fs::write(home.path().join("runs.json.bak.1"), "{}").unwrap();
        remove(home.path());
        assert_eq!(names(home.path()), ["runs.json"]);
        assert_eq!(fs::read_to_string(far.path().join("mine")).unwrap(), "x");
    }

    #[cfg(unix)]
    #[test]
    fn a_failure_does_not_stop_the_start() {
        use std::os::unix::fs::PermissionsExt;
        let home = tempfile::tempdir().unwrap();
        fs::write(home.path().join("runs.json"), "{}").unwrap();
        fs::set_permissions(home.path(), fs::Permissions::from_mode(0o500)).unwrap();
        remove(home.path());
        fs::set_permissions(home.path(), fs::Permissions::from_mode(0o700)).unwrap();
        assert_eq!(names(home.path()), ["runs.json"]);
    }
}
