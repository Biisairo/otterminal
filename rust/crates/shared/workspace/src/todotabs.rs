use serde_json::{Map, Value};

type Obj = Map<String, Value>;

pub fn retarget_todo_tabs(tree: &mut Obj, from: &str, to: &str) -> bool {
    let Some(Value::Array(wins)) = tree.get_mut("windows") else {
        return false;
    };
    let mut changed = false;
    let mut point = |tab: &mut Obj| {
        !from.is_empty() && str_of(tab, "todoOf") == from && set_or_clear(tab, "todoOf", to)
    };
    for win in wins {
        if let Some(layout) = win.get_mut("layout")
            && change_tabs(layout, &mut point)
        {
            changed = true;
        }
    }
    changed
}

fn change_tabs(node: &mut Value, change: &mut dyn FnMut(&mut Obj) -> bool) -> bool {
    let Value::Object(n) = node else { return false };
    let mut changed = false;
    if let Some(Value::Array(list)) = n.get_mut("tabs") {
        for tv in list {
            let Value::Object(tab) = tv else { continue };
            changed = change(tab) || changed;
        }
    }
    if let Some(Value::Array(kids)) = n.get_mut("children") {
        for kid in kids {
            if change_tabs(kid, change) {
                changed = true;
            }
        }
    }
    changed
}

/// Go `v, _ := m[key].(string)` — 문자열이 아니면 "".
fn str_of<'a>(m: &'a Obj, key: &str) -> &'a str {
    match m.get(key) {
        Some(Value::String(s)) => s,
        _ => "",
    }
}

/// 값을 쓰거나, 값이 비면 키를 지운다. 바뀌지 않은 트리는 저장을 일으키지 않는다.
fn set_or_clear(m: &mut Obj, key: &str, value: &str) -> bool {
    if value.is_empty() {
        return m.shift_remove(key).is_some();
    }
    if matches!(m.get(key), Some(Value::String(cur)) if cur == value) {
        return false;
    }
    m.insert(key.to_owned(), Value::String(value.to_owned()));
    true
}
