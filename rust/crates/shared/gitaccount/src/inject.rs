use std::collections::HashMap;
use std::path::Path;

use otter_shared_otterenv::GIT_ACCOUNTS_DIR;

use crate::render::{CONFIG_FILE, TABS_DIR, slashed};
use crate::store::safe_tab;

const COUNT: &str = "GIT_CONFIG_COUNT";
const KEY: &str = "GIT_CONFIG_KEY_";
const VALUE: &str = "GIT_CONFIG_VALUE_";
const INCLUDE: &str = "include.path";

pub fn inject(env: &mut Vec<String>, home: &Path, tool_id: &str) {
    if home.as_os_str().is_empty() {
        return;
    }
    let root = home.join(GIT_ACCOUNTS_DIR);
    let ours = format!("{}/", slashed(&root));
    let vars: HashMap<&str, &str> = env.iter().filter_map(|kv| kv.split_once('=')).collect();
    let count: usize = vars.get(COUNT).and_then(|n| n.parse().ok()).unwrap_or(0);
    let mut entries: Vec<(String, String)> = (0..count)
        .map_while(|i| {
            let key = vars.get(format!("{KEY}{i}").as_str())?;
            let value = vars.get(format!("{VALUE}{i}").as_str())?;
            Some((key.to_string(), value.to_string()))
        })
        .filter(|(key, value)| key != INCLUDE || !value.starts_with(&ours))
        .collect();
    entries.push((INCLUDE.to_owned(), format!("{ours}{CONFIG_FILE}")));
    if safe_tab(tool_id) {
        entries.push((INCLUDE.to_owned(), format!("{ours}{TABS_DIR}/{tool_id}")));
    }
    env.retain(|kv| {
        let name = kv.split_once('=').map_or(kv.as_str(), |(k, _)| k);
        name != COUNT && !name.starts_with(KEY) && !name.starts_with(VALUE)
    });
    env.push(format!("{COUNT}={}", entries.len()));
    for (i, (key, value)) in entries.into_iter().enumerate() {
        env.push(format!("{KEY}{i}={key}"));
        env.push(format!("{VALUE}{i}={value}"));
    }
}
