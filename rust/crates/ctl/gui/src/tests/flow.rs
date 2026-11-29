use super::*;

fn v(a: &[&str]) -> Vec<String> {
    a.iter().map(|s| (*s).to_owned()).collect()
}

#[test]
fn apply_only_after_successful_preview_of_same_args() {
    let mut f = UninstallFlow::default();
    let dry = v(&["uninstall", "--dry-run"]);
    assert!(!f.can_apply(&dry));
    f.finished(&dry, Some(1));
    assert!(!f.can_apply(&dry));
    f.finished(&dry, Some(0));
    assert!(f.can_apply(&dry));
    assert!(!f.can_apply(&v(&["uninstall", "--purge", "--dry-run"])));
    f.reset();
    assert!(!f.can_apply(&dry));
}
