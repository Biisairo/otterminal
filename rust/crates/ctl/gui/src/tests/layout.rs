use super::*;
use crate::form::ActionId;

#[test]
fn label_column_fits_the_longest_label() {
    assert_eq!(label_column(&[40.0, 60.0], 400.0), LABEL_MIN);
    assert_eq!(label_column(&[40.0, 131.2], 400.0), 132.0);
}

#[test]
fn label_column_is_capped_so_inputs_stay_inside() {
    let avail = 400.0;
    let w = label_column(&[320.0], avail);
    assert!(w <= avail * LABEL_SHARE + 1.0, "{w}");
    assert!(w >= LABEL_MIN);
    assert_eq!(label_column(&[320.0], 100.0), LABEL_MIN);
}

#[test]
fn path_row_stays_inside_at_minimum_width() {
    let avail = 440.0 - 2.0 * 16.0;
    let label = label_column(&[250.0], avail);
    let browse = reserve(70.0, 10.0, 8.0);
    let field = field_width(avail - label - 8.0, browse);
    assert!(
        label + 8.0 + field + browse <= avail + 0.5,
        "{label} {field} {browse}"
    );
    assert!(field >= FIELD_MIN);
}

#[test]
fn reserve_covers_the_button_text() {
    assert_eq!(reserve(70.0, 10.0, 8.0), 98.0);
    assert!(reserve(120.5, 10.0, 8.0) >= 120.5 + 20.0);
}

#[test]
fn row_fits_counts_gaps() {
    assert!(row_fits(&[100.0, 100.0, 100.0], 10.0, 320.0));
    assert!(!row_fits(&[100.0, 100.0, 100.0], 10.0, 319.0));
    assert!(row_fits(&[], 10.0, 0.0));
}

#[test]
fn hint_width_shows_the_whole_hint_when_room() {
    assert_eq!(hint_width(120.0, 60.0, 8.0, 400.0), 120.0);
    assert_eq!(hint_width(120.0, 230.0, 8.0, 400.0), 246.0);
    assert_eq!(hint_width(120.0, 600.0, 8.0, 400.0), 400.0);
}

#[test]
fn every_form_names_its_labels() {
    assert!(label_keys(ActionId::Rollback).ends_with(&["opt.rollback.file", "opt.rollback.gen"]));
    assert!(label_keys(ActionId::Backup).contains(&"opt.backup.out"));
    assert!(label_keys(ActionId::Backup).contains(&"label.home"));
    assert!(label_keys(ActionId::Stop).contains(&"label.port"));
    for a in ActionId::ALL {
        for k in label_keys(a) {
            for loc in [crate::i18n::Locale::Ko, crate::i18n::Locale::En] {
                assert_ne!(crate::i18n::t(loc, k), k, "{k}");
            }
        }
    }
}
