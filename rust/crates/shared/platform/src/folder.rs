use std::fs;

use otter_gocompat::filepath;

pub const FOLD_FOLDER_CASE: bool = cfg!(windows);

fn eval_symlinks(p: &str) -> Option<String> {
    let r = fs::canonicalize(p).ok()?;
    let s = r.to_string_lossy().into_owned();
    #[cfg(windows)]
    let s = match s.strip_prefix(r"\\?\UNC\") {
        Some(rest) => format!(r"\\{rest}"),
        None => s.strip_prefix(r"\\?\").map(str::to_owned).unwrap_or(s),
    };
    Some(s)
}

pub fn normalize_folder(p: &str, fold: bool) -> Option<String> {
    if p.is_empty() || !filepath::is_abs(p) {
        return None;
    }
    let mut p = filepath::clean(p);
    let mut rest = String::new();
    let mut cur = p.clone();
    loop {
        if let Some(r) = eval_symlinks(&cur) {
            p = filepath::join(&[r, rest]);
            break;
        }
        let parent = filepath::dir(&cur);
        if parent == cur {
            break;
        }
        rest = filepath::join(&[filepath::base(&cur), rest]);
        cur = parent;
    }
    if fold {
        p = p.to_lowercase();
    }
    Some(p)
}

pub fn under_folder(p: &str, folder: &str) -> bool {
    if p == folder {
        return true;
    }
    let sep = std::path::MAIN_SEPARATOR;
    let mut prefix = folder.to_owned();
    if !prefix.ends_with(sep) {
        prefix.push(sep);
    }
    p.starts_with(&prefix)
}
