use std::fs;
use std::io;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use tempfile::TempDir;

use crate::{FILE_NAME, Session, Store};

const T: &str = "tool-1";
const S1: &str = "11111111-1111-4111-8111-111111111111";
const S2: &str = "22222222-2222-4222-8222-222222222222";

fn store() -> (TempDir, Store) {
    let d = tempfile::tempdir().unwrap();
    let s = Store::new(d.path());
    (d, s)
}

fn session(id: &str, closed: bool) -> Session {
    Session {
        tool_id: T.to_owned(),
        agent: "claude".to_owned(),
        session_id: id.to_owned(),
        closed,
    }
}

#[test]
fn a_session_is_kept_across_a_restart() {
    let (d, s) = store();
    s.note(T, "claude", S1).unwrap();
    assert_eq!(s.get(T), Some(session(S1, false)));
    let again = Store::new(d.path());
    again.load();
    assert_eq!(again.get(T), Some(session(S1, false)));
    assert_eq!(again.all(), [session(S1, false)]);
}

#[test]
fn a_new_session_replaces_the_last_one() {
    let (_d, s) = store();
    s.note(T, "claude", S1).unwrap();
    s.close(T, S1).unwrap();
    s.note(T, "claude", S2).unwrap();
    assert_eq!(s.all(), [session(S2, false)]);
}

#[test]
fn the_same_report_does_not_write_again() {
    let d = tempfile::tempdir().unwrap();
    let writes = Arc::new(AtomicUsize::new(0));
    let n = Arc::clone(&writes);
    let s = Store::new(d.path()).with_writer(move |p, b, _| {
        n.fetch_add(1, Ordering::SeqCst);
        fs::write(p, b)
    });
    s.note(T, "claude", S1).unwrap();
    s.note(T, "claude", S1).unwrap();
    assert_eq!(writes.load(Ordering::SeqCst), 1);
}

#[test]
fn a_report_without_an_agent_or_a_valid_id_is_not_kept() {
    let (d, s) = store();
    for (tool, agent, id) in [
        (T, "", S1),
        (T, "claude", ""),
        (T, "claude", "a; rm -rf ~"),
        (T, "claude", "-x"),
        ("", "claude", S1),
    ] {
        s.note(tool, agent, id).unwrap();
        assert_eq!(s.all(), [], "{tool} {agent} {id}");
    }
    assert!(!d.path().join(FILE_NAME).exists());
}

#[test]
fn a_bad_report_leaves_the_last_session() {
    let (_d, s) = store();
    s.note(T, "claude", S1).unwrap();
    s.note(T, "", S2).unwrap();
    assert_eq!(s.get(T), Some(session(S1, false)));
}

#[test]
fn closing_marks_only_the_session_that_ended() {
    let (d, s) = store();
    s.note(T, "claude", S2).unwrap();
    s.close(T, S1).unwrap();
    s.close("none", S2).unwrap();
    assert_eq!(s.all(), [session(S2, false)]);
    s.close(T, S2).unwrap();
    let again = Store::new(d.path());
    again.load();
    assert_eq!(again.get(T), Some(session(S2, true)));
}

#[test]
fn resuming_the_same_session_reopens_it() {
    let (_d, s) = store();
    s.note(T, "claude", S1).unwrap();
    s.close(T, S1).unwrap();
    s.note(T, "claude", S1).unwrap();
    assert_eq!(s.get(T), Some(session(S1, false)));
}

#[test]
fn a_broken_file_starts_empty() {
    let (d, s) = store();
    fs::write(d.path().join(FILE_NAME), b"{broken").unwrap();
    s.load();
    assert_eq!(s.all(), []);
    s.note(T, "claude", S1).unwrap();
    assert_eq!(s.get(T), Some(session(S1, false)));
}

#[test]
fn a_failed_write_is_told_and_changes_nothing() {
    let d = tempfile::tempdir().unwrap();
    let fail = Arc::new(AtomicBool::new(false));
    let f = Arc::clone(&fail);
    let s = Store::new(d.path()).with_writer(move |p, b, _| {
        if f.load(Ordering::SeqCst) {
            Err(io::Error::other("disk full"))
        } else {
            fs::write(p, b)
        }
    });
    s.note(T, "claude", S1).unwrap();
    fail.store(true, Ordering::SeqCst);
    assert!(s.note(T, "claude", S2).is_err());
    assert_eq!(s.get(T), Some(session(S1, false)));
}

#[test]
fn pruning_drops_only_the_tools_that_are_gone() {
    let (_d, s) = store();
    s.note(T, "claude", S1).unwrap();
    s.note("tool-2", "claude", S2).unwrap();
    s.prune(|id| id == T).unwrap();
    assert_eq!(s.all(), [session(S1, false)]);
}

#[cfg(unix)]
#[test]
fn the_file_is_only_for_its_owner() {
    use std::os::unix::fs::PermissionsExt;
    let (d, s) = store();
    s.note(T, "claude", S1).unwrap();
    let mode = fs::metadata(d.path().join(FILE_NAME))
        .unwrap()
        .permissions()
        .mode();
    assert_eq!(mode & 0o777, 0o600);
}
