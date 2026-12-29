use std::collections::HashSet;

use otter_webserver_domain_claudeacct::Window;
use serde_json::{Value, json};

use crate::limits::read_limits;

fn window(pct: i64, length: i64, at: i64) -> Value {
    json!({
        "used_percent": pct,
        "limit_window_seconds": length,
        "reset_after_seconds": 1,
        "reset_at": at,
    })
}

fn read(v: &Value) -> Option<otter_webserver_domain_claudeacct::Usage> {
    read_limits(v.to_string().as_bytes()).ok()
}

const fn at(pct: f64, resets_at: i64) -> Option<Window> {
    Some(Window { pct, resets_at })
}

#[test]
fn windows_are_told_apart_by_length_not_by_place() {
    for (first, second) in [
        ("primary_window", "secondary_window"),
        ("secondary_window", "primary_window"),
    ] {
        let u = read(&json!({
            "plan_type": "plus",
            "rate_limit": {
                "allowed": true,
                first: window(12, 18_000, 100),
                second: window(34, 604_800, 200),
            },
            "credits": {"has_credits": false},
            "added_later": [1],
        }))
        .unwrap();
        assert_eq!((u.five_hour, u.seven_day), (at(12.0, 100), at(34.0, 200)));
        assert!(u.scoped.is_empty());
    }
}

#[test]
fn a_window_of_another_length_is_named_by_it_and_always_counts() {
    let u = read(&json!({
        "rate_limit": {
            "primary_window": window(100, 30 * 86_400, 300),
            "secondary_window": window(5, 3 * 3_600, 0),
        },
    }))
    .unwrap();
    let names: Vec<_> = u.scoped.iter().map(|w| w.name.as_str()).collect();
    assert_eq!(names, ["30d", "3h"]);
    assert_eq!(u.headroom(&Some(HashSet::new())), 0.0);
}

#[test]
fn two_windows_of_one_length_are_both_kept() {
    let u = read(&json!({
        "rate_limit": {
            "primary_window": window(1, 18_000, 0),
            "secondary_window": window(90, 18_000, 0),
        },
    }))
    .unwrap();
    assert_eq!(u.five_hour, at(1.0, 0));
    assert_eq!(u.headroom(&Some(HashSet::new())), 10.0);
}

#[test]
fn model_windows_count_only_when_they_are_chosen() {
    let u = read(&json!({
        "rate_limit": {"primary_window": window(10, 18_000, 0)},
        "additional_rate_limits": [
            {"limit_name": "Spark", "rate_limit": {
                "primary_window": window(80, 18_000, 7),
                "secondary_window": window(60, 604_800, 8),
            }},
            {"limit_name": "Broken", "rate_limit": "?"},
            {"limit_name": "Empty", "rate_limit": null},
            7,
        ],
    }))
    .unwrap();
    let names: Vec<_> = u.scoped.iter().map(|w| w.name.as_str()).collect();
    assert_eq!(names, ["Spark 5h", "Spark 7d"]);
    assert_eq!(u.headroom(&Some(HashSet::new())), 90.0);
    assert_eq!(
        u.headroom(&Some(HashSet::from(["Spark 5h".to_owned()]))),
        20.0
    );
    assert_eq!(u.headroom(&None), 20.0);
}

#[test]
fn no_window_or_no_sense_is_unknown() {
    for v in [
        json!({"plan_type": "business", "credits": {"has_credits": true}}),
        json!({"rate_limit": null, "additional_rate_limits": null}),
        json!({"rate_limit": {"primary_window": null, "secondary_window": null}}),
        json!({"rate_limit": {"primary_window": {"used_percent": 3}}}),
        json!({"rate_limit": {"primary_window": window(3, 0, 0)}}),
        json!([]),
    ] {
        assert!(read(&v).is_none(), "{v}");
    }
    assert!(read_limits(b"<html>").is_err());
}
