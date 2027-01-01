use std::fs;
use std::io;
use std::path::Path;

use otter_gocompat::oserr::mkdir_all;
use otter_shared_platform::{FOLD_FOLDER_CASE, write_file_atomic};

use crate::error::Error;
use crate::model::{Account, Book};
use crate::secret::remove_file;
use crate::{DIR_MODE, FILE_MODE};

pub(crate) const CONFIG_FILE: &str = "config";
pub(crate) const TABS_DIR: &str = "tabs";

fn quoted(value: &str) -> String {
    format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
}

pub(crate) fn slashed(path: &Path) -> String {
    let text = path.to_string_lossy();
    if cfg!(windows) {
        text.replace('\\', "/")
    } else {
        text.into_owned()
    }
}

fn shell_word(text: &str) -> String {
    format!("'{}'", text.replace('\'', "'\\''"))
}

fn settings(account: &Account, otterctl: &str, pinned: bool) -> String {
    let exe = shell_word(otterctl);
    let who = if pinned {
        format!(" --account {}", account.id)
    } else {
        String::new()
    };
    format!(
        "[user]\n\tname = {}\n\temail = {}\n[core]\n\tsshCommand = {}\n[ssh]\n\tvariant = ssh\n[credential]\n\thelper =\n\thelper = {}\n",
        quoted(account.author()),
        quoted(&account.email),
        quoted(&format!("{exe} git-ssh{who}")),
        quoted(&format!("!{exe} git-credential{who}")),
    )
}

fn account_file(id: &str) -> String {
    format!("account-{id}")
}

fn literal_pattern(folder: &str) -> String {
    let mut out = String::new();
    for c in folder.chars() {
        if cfg!(windows) && c == '\\' {
            out.push('/');
            continue;
        }
        if matches!(c, '*' | '?' | '[' | ']' | '\\') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

fn folder_rules(folder: &str, id: &str) -> String {
    let keyword = if FOLD_FOLDER_CASE {
        "gitdir/i"
    } else {
        "gitdir"
    };
    let pattern = literal_pattern(folder);
    let inside = format!("{}/", pattern.trim_end_matches('/'));
    [pattern, inside]
        .iter()
        .map(|p| {
            format!(
                "[includeIf {}]\n\tpath = {}\n",
                quoted(&format!("{keyword}:{p}")),
                quoted(&account_file(id))
            )
        })
        .collect()
}

fn shared_config(book: &Book, otterctl: &str) -> String {
    let Some(base) = book.find(&book.default_id) else {
        return String::new();
    };
    let mut folders: Vec<_> = book.folders.iter().collect();
    folders.sort_by_key(|(folder, _)| folder.len());
    let rules: String = folders
        .into_iter()
        .map(|(folder, id)| folder_rules(folder, id))
        .collect();
    settings(base, otterctl, false) + &rules
}

fn names_in(dir: &Path) -> Result<Vec<String>, Error> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e.into()),
    };
    Ok(entries
        .flatten()
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .collect())
}

pub(crate) fn write_all(dir: &Path, book: &Book, otterctl: &str) -> Result<(), Error> {
    let put = |path: &Path, body: &str| write_file_atomic(path, body.as_bytes(), FILE_MODE);
    for account in &book.accounts {
        let body = settings(account, otterctl, true);
        put(&dir.join(account_file(&account.id)), &body)?;
    }
    put(&dir.join(CONFIG_FILE), &shared_config(book, otterctl))?;
    let tabs = dir.join(TABS_DIR);
    mkdir_all(&tabs.to_string_lossy(), DIR_MODE)?;
    for (tool, id) in &book.tabs {
        let include = format!("../{}", account_file(id));
        put(
            &tabs.join(tool),
            &format!("[include]\n\tpath = {}\n", quoted(&include)),
        )?;
    }
    for name in names_in(&tabs)? {
        if !book.tabs.contains_key(&name) {
            remove_file(&tabs.join(name))?;
        }
    }
    for name in names_in(dir)? {
        let gone = name
            .strip_prefix(&account_file(""))
            .is_some_and(|id| book.find(id).is_none());
        if gone {
            remove_file(&dir.join(name))?;
        }
    }
    Ok(())
}
