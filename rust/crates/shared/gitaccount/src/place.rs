use std::fs;
use std::path::{Path, PathBuf};

const GIT_ENTRY: &str = ".git";
const LINK_PREFIX: &str = "gitdir:";
const COMMON_DIR_FILE: &str = "commondir";

fn pointed_by(file: &Path) -> Option<PathBuf> {
    let text = fs::read_to_string(file).ok()?;
    let target = text.trim_end().strip_prefix(LINK_PREFIX)?.trim();
    Some(file.parent()?.join(target))
}

fn shared_dir(git_dir: PathBuf) -> PathBuf {
    let shared = fs::read_to_string(git_dir.join(COMMON_DIR_FILE))
        .map(|text| git_dir.join(text.trim_end()))
        .unwrap_or(git_dir);
    fs::canonicalize(&shared).unwrap_or(shared)
}

pub fn repository_dir(cwd: &Path, git_dir: &str) -> Option<PathBuf> {
    if !git_dir.is_empty() {
        return Some(shared_dir(cwd.join(git_dir)));
    }
    let start = fs::canonicalize(cwd).unwrap_or_else(|_| cwd.to_path_buf());
    start.ancestors().find_map(|dir| {
        let entry = dir.join(GIT_ENTRY);
        let kind = fs::metadata(&entry).ok()?;
        if kind.is_dir() {
            return Some(shared_dir(entry));
        }
        pointed_by(&entry).map(shared_dir)
    })
}
