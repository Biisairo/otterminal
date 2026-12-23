use super::*;

const ROOM: &str = "r1";

fn lines(p: &Path) -> usize {
    std::fs::read_to_string(p).unwrap().lines().count()
}

fn store() -> (tempfile::TempDir, PathBuf) {
    let d = tempfile::tempdir().unwrap();
    let p = posts_path(&d.path().join("telegram.json"));
    (d, p)
}

#[test]
fn pairs_survive_reopen() {
    let (_d, p) = store();
    let m = PostMap::open(&p);
    m.remember(ROOM, 10, "a1", "fpA-a7");
    m.remember(ROOM, 11, "a1", "fpA-a7");
    m.remember(ROOM, 12, "u1", "");
    m.remember("r2", 13, "b1", "fpB-b2");
    for m in [m, PostMap::open(&p)] {
        assert_eq!(m.message(ROOM, "a1"), Some(10));
        assert_eq!(m.message(ROOM, "b1"), None);
        assert_eq!(m.message(ROOM, ""), None);
        assert_eq!(m.post(ROOM, 11), Some(("a1".into(), "fpA-a7".into())));
        assert_eq!(m.post(ROOM, 12), Some(("u1".into(), String::new())));
        assert_eq!(m.post("r2", 12), None);
    }
}

#[test]
fn keeps_latest_per_room() {
    let (_d, p) = store();
    let m = PostMap::open(&p);
    m.remember("r2", 1, "keep", "x");
    let n = POSTS_MAX as i64;
    for i in 0..n * 4 {
        m.remember(ROOM, 100 + i, &format!("p{i}"), "x");
    }
    assert!(lines(&p) <= POSTS_MAX * 3, "{}", lines(&p));
    for m in [m, PostMap::open(&p)] {
        assert_eq!(m.message(ROOM, &format!("p{}", n * 3 - 1)), None);
        assert_eq!(m.message(ROOM, &format!("p{}", n * 3)), Some(100 + n * 3));
        assert_eq!(
            m.message(ROOM, &format!("p{}", n * 4 - 1)),
            Some(99 + n * 4)
        );
        assert_eq!(m.message("r2", "keep"), Some(1));
    }
}

#[test]
fn torn_line_is_skipped_and_repaired() {
    let (_d, p) = store();
    PostMap::open(&p).remember(ROOM, 10, "a1", "x");
    let mut raw = std::fs::read_to_string(&p).unwrap();
    raw.push_str("[\"r1\",11,\"a");
    std::fs::write(&p, raw).unwrap();
    let m = PostMap::open(&p);
    assert_eq!(m.message(ROOM, "a1"), Some(10));
    m.remember(ROOM, 12, "a3", "x");
    let m = PostMap::open(&p);
    assert_eq!(m.message(ROOM, "a1"), Some(10));
    assert_eq!(m.message(ROOM, "a3"), Some(12));
}

#[test]
fn forget_drops_the_room() {
    let (_d, p) = store();
    let m = PostMap::open(&p);
    m.remember(ROOM, 10, "a1", "x");
    m.remember("r2", 11, "b1", "x");
    m.forget(ROOM);
    m.remember("r2", 12, "b2", "x");
    for m in [m, PostMap::open(&p)] {
        assert_eq!(m.message(ROOM, "a1"), None);
        assert_eq!(m.message("r2", "b1"), Some(11));
        assert_eq!(m.message("r2", "b2"), Some(12));
    }
}

#[test]
fn failed_write_keeps_memory() {
    let (d, _p) = store();
    let blocker = d.path().join("file");
    std::fs::write(&blocker, b"").unwrap();
    let m = PostMap::open(&blocker.join("telegram-posts.json"));
    m.remember(ROOM, 10, "a1", "x");
    m.remember(ROOM, 11, "a2", "x");
    assert_eq!(m.message(ROOM, "a2"), Some(11));
}

#[cfg(unix)]
#[test]
fn file_mode_600() {
    use std::os::unix::fs::PermissionsExt;
    let (_d, p) = store();
    let m = PostMap::open(&p);
    m.remember(ROOM, 10, "a1", "x");
    m.remember(ROOM, 11, "a2", "x");
    let mode = std::fs::metadata(&p).unwrap().permissions().mode();
    assert_eq!(mode & 0o777, 0o600);
}
