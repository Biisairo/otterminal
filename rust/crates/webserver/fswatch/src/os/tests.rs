//! WINDOWS_FS_WATCH_SRS V-WFW-4: 기준점 계산 (FR-WFW-2).

use super::anchor_of;

fn roots(rs: &[&str]) -> Vec<String> {
    rs.iter().map(|r| (*r).to_owned()).collect()
}

#[test]
fn longest_root_wins() {
    assert_eq!(anchor_of("/w/a/b", &roots(&["/w", "/w/a"]), true), "/w/a");
}

#[test]
fn root_itself_is_its_anchor() {
    assert_eq!(anchor_of("/w", &roots(&["/w"]), true), "/w");
}

#[test]
fn outside_roots_anchors_on_itself() {
    assert_eq!(anchor_of("/x/y", &roots(&["/w"]), true), "/x/y");
    assert_eq!(anchor_of("/x/y", &[], true), "/x/y");
}

#[test]
fn segment_boundary() {
    assert_eq!(anchor_of("/w/ab", &roots(&["/w/a"]), true), "/w/ab");
    assert_eq!(
        anchor_of(r"C:\w\ab", &roots(&[r"C:\w\a"]), false),
        r"C:\w\ab"
    );
    assert_eq!(
        anchor_of(r"C:\w\a\b", &roots(&[r"C:\w\a"]), false),
        r"C:\w\a"
    );
}

#[test]
fn drive_root() {
    assert_eq!(anchor_of(r"C:\x\y", &roots(&[r"C:\"]), false), r"C:\");
}

#[test]
fn case_follows_the_os() {
    assert_eq!(
        anchor_of(r"C:\Work\a", &roots(&[r"c:\work"]), false),
        r"C:\Work"
    );
    assert_eq!(anchor_of("/W/a", &roots(&["/w"]), true), "/W/a");
}
