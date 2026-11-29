use super::*;
use crate::form::ActionId;
use std::collections::BTreeSet;

#[test]
fn resolve_matches_web() {
    assert_eq!(resolve_locale("ko"), Locale::Ko);
    assert_eq!(resolve_locale("en"), Locale::En);
    assert_eq!(resolve_locale(""), Locale::Ko);
    assert_eq!(resolve_locale("fr"), Locale::Ko);
    assert_eq!(resolve_locale("EN"), Locale::Ko);
}

#[test]
fn tables_have_same_keys_without_duplicates() {
    let ko: Vec<&str> = KO.iter().map(|(k, _)| *k).collect();
    let en: Vec<&str> = EN.iter().map(|(k, _)| *k).collect();
    let ko_set: BTreeSet<&str> = ko.iter().copied().collect();
    let en_set: BTreeSet<&str> = en.iter().copied().collect();
    assert_eq!(ko.len(), ko_set.len(), "ko 중복");
    assert_eq!(en.len(), en_set.len(), "en 중복");
    assert_eq!(ko_set, en_set);
    assert!(KO.iter().chain(EN.iter()).all(|(_, v)| !v.is_empty()));
}

#[test]
fn every_action_has_name_and_brief() {
    for a in ActionId::ALL {
        for loc in [Locale::Ko, Locale::En] {
            let n = format!("action.{}", a.name());
            let b = format!("action.{}.brief", a.name());
            assert_ne!(t(loc, &n), n, "{n}");
            assert_ne!(t(loc, &b), b, "{b}");
        }
    }
}

#[test]
fn missing_key_returns_key() {
    assert_eq!(t(Locale::En, "no.such.key"), "no.such.key");
}

#[test]
fn locales_differ() {
    assert_ne!(t(Locale::Ko, "button.run"), t(Locale::En, "button.run"));
}
