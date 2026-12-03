//! Go `manager_test.go`·`fsnotify_test.go` (V-ELR-23~26).

use std::collections::BTreeMap;
use std::sync::Mutex as StdMutex;
use std::sync::mpsc::{self, Sender};
use std::time::{Duration, Instant};

use super::*;
use crate::coalesce::Kind;
use crate::pipeline::tests::FakeClock;
use crate::pipeline::{OP_REMOVE, OP_WRITE};

#[derive(Default)]
struct FakeState {
    watched: BTreeMap<String, u32>,
    adds: u32,
    fail_add: HashSet<String>,
}

#[derive(Clone, Default)]
struct FakeBackend {
    st: Arc<StdMutex<FakeState>>,
    tx: Arc<StdMutex<Option<Sender<BackendMsg>>>>,
}

impl Backend for FakeBackend {
    fn add(&mut self, p: &str) -> Result<(), String> {
        let mut s = self.st.lock().unwrap();
        if s.fail_add.contains(p) {
            return Err("nope".into());
        }
        *s.watched.entry(p.into()).or_default() += 1;
        s.adds += 1;
        Ok(())
    }
    fn remove(&mut self, p: &str) -> Result<(), String> {
        self.st.lock().unwrap().watched.remove(p);
        Ok(())
    }
    fn close(&mut self) {
        self.tx.lock().unwrap().take();
    }
}

impl FakeBackend {
    fn list(&self) -> Vec<String> {
        self.st.lock().unwrap().watched.keys().cloned().collect()
    }
    fn send(&self, m: BackendMsg) {
        if let Some(tx) = self.tx.lock().unwrap().as_ref() {
            let _ = tx.send(m);
        }
    }
}

type Emitted = Arc<StdMutex<(Vec<Change>, u32)>>;

struct Fx {
    clk: Arc<FakeClock>,
    backends: Arc<StdMutex<Vec<FakeBackend>>>,
    emitted: Emitted,
    m: Manager,
}

impl Drop for Fx {
    fn drop(&mut self) {
        self.m.close();
    }
}

fn fx_with(watchable: WatchableFn, exists: bool) -> Fx {
    let clk = Arc::new(FakeClock::default());
    let backends: Arc<StdMutex<Vec<FakeBackend>>> = Arc::default();
    let emitted: Emitted = Arc::default();
    let (b2, e2) = (Arc::clone(&backends), Arc::clone(&emitted));
    let m = Manager::new(ManagerOptions {
        new_backend: Arc::new(move || {
            let (tx, rx) = mpsc::channel();
            let b = FakeBackend::default();
            *b.tx.lock().unwrap() = Some(tx);
            b2.lock().unwrap().push(b.clone());
            Ok((Box::new(b) as Box<dyn Backend>, rx))
        }),
        clock: clk.clone(),
        case_sensitive: true,
        nfc: false,
        watchable,
        exists: Arc::new(move |_| exists),
        emit: Arc::new(move |c, ov| {
            let mut g = e2.lock().unwrap();
            g.0.extend_from_slice(c);
            if ov {
                g.1 += 1;
            }
        }),
    });
    Fx {
        clk,
        backends,
        emitted,
        m,
    }
}

fn fx() -> Fx {
    fx_with(Arc::new(|_| true), true)
}

impl Fx {
    fn backend(&self) -> FakeBackend {
        self.backends.lock().unwrap().last().unwrap().clone()
    }
    fn count(&self) -> usize {
        self.backends.lock().unwrap().len()
    }
}

fn dirs(pairs: &[(&str, &str)]) -> Vec<Dir> {
    pairs
        .iter()
        .map(|(p, r)| Dir {
            path: (*p).into(),
            real: (*r).into(),
            anchor: (*r).into(),
        })
        .collect()
}

fn under(anchor: &str, reals: &[&str]) -> Vec<Dir> {
    let p = filepath::from_slash;
    reals
        .iter()
        .map(|r| Dir {
            path: p(r),
            real: p(r),
            anchor: p(anchor),
        })
        .collect()
}

fn wait_for(cond: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(2);
    while Instant::now() < deadline {
        if cond() {
            return;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    panic!("조건이 서지 않았다");
}

#[test]
fn set_requires_attach() {
    let f = fx();
    assert_eq!(f.m.set("c1", &dirs(&[("/a", "/a")])), Err(NotAttached));
    assert_eq!(f.m.set("", &dirs(&[("/a", "/a")])), Err(NotAttached));
    assert_eq!(NotAttached.to_string(), "fswatch: client not attached");
}

#[test]
fn shared_dir_watched_once_and_lease_scoped() {
    let f = fx();
    let e1 = f.m.attach("c1");
    let e2 = f.m.attach("c2");
    f.m.set("c1", &dirs(&[("/a", "/a"), ("/b", "/b")])).unwrap();
    f.m.set("c2", &dirs(&[("/a", "/a")])).unwrap();
    let b = f.backend();
    assert_eq!(b.list(), ["/a", "/b"]);
    assert_eq!(b.st.lock().unwrap().adds, 2);
    f.m.detach("c1", e1);
    assert_eq!(b.list(), ["/a"]);
    f.m.detach("c2", e2);
    assert!(b.list().is_empty());
}

#[test]
fn set_replaces_whole_set() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a"), ("/b", "/b")])).unwrap();
    let got = f.m.set("c1", &dirs(&[("/c", "/c"), ("/b", "/b")])).unwrap();
    assert_eq!(got, ["/b", "/c"]);
    assert_eq!(f.backend().list(), ["/b", "/c"]);
}

#[test]
fn stale_detach_ignored() {
    let f = fx();
    let old = f.m.attach("c1");
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a")])).unwrap();
    f.m.detach("c1", old);
    assert_eq!(f.backend().list().len(), 1);
}

#[test]
fn failed_add_excluded() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &[]).unwrap();
    f.backend()
        .st
        .lock()
        .unwrap()
        .fail_add
        .insert("/bad".into());
    assert_eq!(
        f.m.set("c1", &dirs(&[("/ok", "/ok"), ("/bad", "/bad")]))
            .unwrap(),
        ["/ok"]
    );
}

#[test]
fn unwatchable_excluded() {
    let f = fx_with(Arc::new(|p| p != "/Volumes/x"), true);
    f.m.attach("c1");
    let got =
        f.m.set("c1", &dirs(&[("/Volumes/x", "/Volumes/x"), ("/ok", "/ok")]))
            .unwrap();
    assert_eq!(got, ["/ok"]);
}

#[test]
fn events_use_registered_spellings() {
    let f = fx();
    f.m.attach("c1");
    f.m.attach("c2");
    let p = filepath::from_slash;
    f.m.set("c1", &dirs(&[(&p("/link/d"), &p("/real/d"))]))
        .unwrap();
    f.m.set("c2", &dirs(&[(&p("/real/d"), &p("/real/d"))]))
        .unwrap();
    f.m.handle_raw(RawEvent {
        name: p("/real/d/x.txt"),
        op: OP_WRITE,
    });
    f.clk.advance(Duration::from_secs(1));
    let got = f.emitted.lock().unwrap().0.clone();
    assert_eq!(
        got,
        [
            Change::new(p("/link/d/x.txt"), Kind::Updated),
            Change::new(p("/real/d/x.txt"), Kind::Updated)
        ]
    );
}

#[test]
fn events_outside_watched_dirs_dropped() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a")])).unwrap();
    f.m.handle_raw(RawEvent {
        name: "/zzz/x".into(),
        op: OP_WRITE,
    });
    f.clk.advance(Duration::from_secs(1));
    assert!(f.emitted.lock().unwrap().0.is_empty());
}

#[test]
fn watched_dir_itself_deleted() {
    let f = fx_with(Arc::new(|_| true), false);
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a/sub", "/a/sub")])).unwrap();
    f.m.handle_raw(RawEvent {
        name: "/a/sub".into(),
        op: OP_REMOVE,
    });
    f.clk.advance(Duration::from_secs(1));
    assert_eq!(
        f.emitted.lock().unwrap().0,
        [Change::new("/a/sub", Kind::Deleted)]
    );
}

#[test]
fn restarts_on_error_up_to_five() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a")])).unwrap();
    for i in 1..=MAX_RESTARTS as usize {
        f.backend()
            .send(BackendMsg::Error(BackendError::Other("boom".into())));
        wait_for(|| f.count() == i + 1 && f.backend().list() == ["/a"]);
    }
    f.backend()
        .send(BackendMsg::Error(BackendError::Other("boom".into())));
    std::thread::sleep(Duration::from_millis(50));
    assert_eq!(f.count(), MAX_RESTARTS as usize + 1);
}

#[test]
fn no_restart_on_exhaustion() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a")])).unwrap();
    f.backend().send(BackendMsg::Error(BackendError::Exhausted(
        "too many open files".into(),
    )));
    std::thread::sleep(Duration::from_millis(80));
    assert_eq!(f.count(), 1);
}

#[test]
fn overflow_error_signals_overflow() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &dirs(&[("/a", "/a")])).unwrap();
    f.backend().send(BackendMsg::Error(BackendError::Overflow));
    wait_for(|| f.emitted.lock().unwrap().1 == 1);
    assert_eq!(f.count(), 1);
}

// WINDOWS_FS_WATCH_SRS V-WFW-1: 같은 기준점 아래 디렉터리들은 감시 하나를 나눠 쓴다.
#[test]
fn anchor_watched_once_for_dirs_under_it() {
    let f = fx();
    let p = filepath::from_slash;
    f.m.attach("c1");
    let got = f.m.set("c1", &under("/r", &["/r/a", "/r/b"])).unwrap();
    assert_eq!(got, [p("/r/a"), p("/r/b")]);
    let b = f.backend();
    assert_eq!(b.list(), [p("/r")]);
    assert_eq!(b.st.lock().unwrap().adds, 1);
    f.m.set("c1", &under("/r", &["/r/a"])).unwrap();
    assert_eq!(b.list(), [p("/r")]);
    f.m.set("c1", &[]).unwrap();
    assert!(b.list().is_empty());
}

// V-WFW-2: 감시자가 다시 서면 기준점을 다시 건다.
#[test]
fn restart_rewatches_anchors() {
    let f = fx();
    f.m.attach("c1");
    f.m.set("c1", &under("/r", &["/r/a", "/r/b"])).unwrap();
    f.backend()
        .send(BackendMsg::Error(BackendError::Other("boom".into())));
    let want = [filepath::from_slash("/r")];
    wait_for(|| f.count() == 2 && f.backend().list() == want);
    assert_eq!(f.backend().st.lock().unwrap().adds, 1);
}

// V-WFW-3: 기준점 아래 사건 가운데 등록 디렉터리의 직속 항목만 낸다.
#[test]
fn anchored_events_only_for_registered_dirs() {
    let f = fx();
    let p = filepath::from_slash;
    f.m.attach("c1");
    f.m.set("c1", &under("/r", &["/r/a"])).unwrap();
    for n in ["/r/a/x.txt", "/r/b/y.txt", "/r/a/deep/z.txt", "/r/top.txt"] {
        f.m.handle_raw(RawEvent {
            name: p(n),
            op: OP_WRITE,
        });
    }
    f.clk.advance(Duration::from_secs(1));
    assert_eq!(
        f.emitted.lock().unwrap().0,
        [Change::new(p("/r/a/x.txt"), Kind::Updated)]
    );
}

// 실제 백엔드(notify)로 일반 쓰기·원자적 쓰기·추가·삭제가 이벤트로 나오는지 잰다 (V-WFW-6).
#[test]
fn real_backend_reports_changes() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = filepath::eval_symlinks(&tmp.path().to_string_lossy()).unwrap();
    let file = filepath::join(&[dir.as_str(), "a.txt"]);
    std::fs::write(&file, "one\n").unwrap();
    let seen: Arc<StdMutex<HashMap<String, Vec<Kind>>>> = Arc::default();
    let s2 = Arc::clone(&seen);
    let m = Manager::new(ManagerOptions::defaults(Arc::new(move |c, _| {
        let mut g = s2.lock().unwrap();
        for x in c {
            g.entry(x.path.clone()).or_default().push(x.kind);
        }
    })));
    m.attach("c1");
    let got = m
        .set(
            "c1",
            &[Dir {
                path: dir.clone(),
                real: dir.clone(),
                anchor: dir.clone(),
            }],
        )
        .unwrap();
    assert_eq!(got.len(), 1);
    let has = |p: &str, k: Kind| seen.lock().unwrap().get(p).is_some_and(|v| v.contains(&k));
    let wait = |cond: &dyn Fn() -> bool| {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !cond() {
            assert!(Instant::now() < deadline, "이벤트가 오지 않았다");
            std::thread::sleep(Duration::from_millis(10));
        }
    };
    let reset = || seen.lock().unwrap().clear();

    std::fs::write(&file, "two\n").unwrap();
    wait(&|| has(&file, Kind::Updated));

    reset();
    let tmpf = filepath::join(&[dir.as_str(), ".a.txt.tmp"]);
    std::fs::write(&tmpf, "three\n").unwrap();
    std::fs::rename(&tmpf, &file).unwrap();
    wait(&|| has(&file, Kind::Updated) || has(&file, Kind::Added));
    assert!(!has(&file, Kind::Deleted), "원자적 저장이 삭제로 보였다");

    reset();
    let nf = filepath::join(&[dir.as_str(), "b.txt"]);
    std::fs::write(&nf, "x").unwrap();
    wait(&|| has(&nf, Kind::Added));

    reset();
    std::fs::remove_file(&nf).unwrap();
    wait(&|| has(&nf, Kind::Deleted));
    m.close();
}

#[cfg(windows)]
#[test]
fn watchable_windows() {
    let tmp = tempfile::tempdir().unwrap();
    assert!(crate::os::watchable(&tmp.path().to_string_lossy()));
}

// V-WFW-5: 루트를 기준점으로 펼친 하위 폴더를 감시하는 동안 그 폴더의 이름을 바꿀 수 있다 (D-8).
#[cfg(windows)]
#[test]
fn anchored_watch_lets_subdir_rename() {
    let tmp = tempfile::tempdir().unwrap();
    let root = filepath::eval_symlinks(&tmp.path().to_string_lossy()).unwrap();
    let sub = filepath::join(&[root.as_str(), "sub"]);
    let moved = filepath::join(&[root.as_str(), "sub2"]);
    std::fs::create_dir(&sub).unwrap();
    let seen: Arc<StdMutex<HashMap<String, Vec<Kind>>>> = Arc::default();
    let s2 = Arc::clone(&seen);
    let m = Manager::new(ManagerOptions::defaults(Arc::new(move |c, _| {
        let mut g = s2.lock().unwrap();
        for x in c {
            g.entry(x.path.clone()).or_default().push(x.kind);
        }
    })));
    m.attach("c1");
    let at = |d: &str| Dir {
        path: d.to_owned(),
        real: d.to_owned(),
        anchor: root.clone(),
    };
    assert_eq!(m.set("c1", &[at(&root), at(&sub)]).unwrap().len(), 2);
    let has = |p: &str, k: Kind| seen.lock().unwrap().get(p).is_some_and(|v| v.contains(&k));
    let wait = |cond: &dyn Fn() -> bool| {
        let deadline = Instant::now() + Duration::from_secs(5);
        while !cond() {
            assert!(Instant::now() < deadline, "이벤트가 오지 않았다");
            std::thread::sleep(Duration::from_millis(10));
        }
    };
    let nf = filepath::join(&[sub.as_str(), "n.txt"]);
    std::fs::write(&nf, "x").unwrap();
    wait(&|| has(&nf, Kind::Added));
    std::fs::rename(&sub, &moved).expect("감시 중인 하위 폴더의 이름을 바꾸지 못했다");
    wait(&|| has(&moved, Kind::Added));
    m.close();
}

// 보안 강화: 감시 디렉터리에 FIFO 가 있어도 감시자가 멈추지 않는다(kqueue 는 블로킹 open).
#[cfg(unix)]
#[test]
fn real_backend_survives_fifo() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = filepath::eval_symlinks(&tmp.path().to_string_lossy()).unwrap();
    let fifo = std::ffi::CString::new(filepath::join(&[dir.as_str(), "pipe"])).unwrap();
    // SAFETY: 시험 전용. fifo 는 호출 동안 살아 있는 NUL 종료 경로다.
    assert_eq!(unsafe { libc::mkfifo(fifo.as_ptr(), 0o600) }, 0);
    let (tx, rx) = std::sync::mpsc::channel();
    let (mut b, _ev) = crate::backend::new_notify_backend().unwrap();
    let d2 = dir.clone();
    std::thread::spawn(move || {
        let r = b.add(&d2);
        let _ = tx.send(r);
        b.close();
    });
    let r = rx
        .recv_timeout(Duration::from_secs(5))
        .expect("FIFO 때문에 감시자가 멈췄다");
    assert!(r.is_ok());
}

#[test]
fn attach_not_blocked_by_slow_set() {
    let (entered_tx, entered_rx) = mpsc::channel::<()>();
    let (release_tx, release_rx) = mpsc::channel::<()>();
    let gate = Arc::new(StdMutex::new(Some((entered_tx, release_rx))));
    let watchable: WatchableFn = Arc::new(move |_| {
        if let Some((entered, release)) = gate.lock().unwrap().take() {
            let _ = entered.send(());
            let _ = release.recv();
        }
        true
    });
    let f = fx_with(watchable, true);
    f.m.attach("c1");
    let m = f.m.clone();
    let setter = std::thread::spawn(move || m.set("c1", &dirs(&[("/a", "/a")])));
    entered_rx.recv_timeout(Duration::from_secs(2)).unwrap();
    let (done_tx, done_rx) = mpsc::channel();
    let m = f.m.clone();
    std::thread::spawn(move || {
        let _ = done_tx.send(m.attach("c2"));
    });
    let attached = done_rx.recv_timeout(Duration::from_secs(1));
    release_tx.send(()).unwrap();
    assert!(attached.is_ok(), "감시 등록이 도는 동안 attach 가 막혔다");
    assert_eq!(setter.join().unwrap(), Ok(vec!["/a".to_owned()]));
    assert_eq!(
        f.m.set("c2", &dirs(&[("/a", "/a")])),
        Ok(vec!["/a".to_owned()])
    );
}

#[test]
fn detach_not_blocked_by_slow_set() {
    let (entered_tx, entered_rx) = mpsc::channel::<()>();
    let (release_tx, release_rx) = mpsc::channel::<()>();
    let gate = Arc::new(StdMutex::new(None::<(Sender<()>, mpsc::Receiver<()>)>));
    let g2 = Arc::clone(&gate);
    let watchable: WatchableFn = Arc::new(move |_| {
        if let Some((entered, release)) = g2.lock().unwrap().take() {
            let _ = entered.send(());
            let _ = release.recv();
        }
        true
    });
    let f = fx_with(watchable, true);
    let e2 = f.m.attach("c2");
    f.m.set("c2", &dirs(&[("/b", "/b")])).unwrap();
    f.m.attach("c1");
    *gate.lock().unwrap() = Some((entered_tx, release_rx));
    let m = f.m.clone();
    let setter = std::thread::spawn(move || m.set("c1", &dirs(&[("/a", "/a")])));
    entered_rx.recv_timeout(Duration::from_secs(2)).unwrap();
    let (done_tx, done_rx) = mpsc::channel();
    let m = f.m.clone();
    std::thread::spawn(move || {
        m.detach("c2", e2);
        let _ = done_tx.send(());
    });
    let detached = done_rx.recv_timeout(Duration::from_secs(1));
    release_tx.send(()).unwrap();
    assert!(detached.is_ok(), "감시 등록이 도는 동안 detach 가 막혔다");
    assert_eq!(setter.join().unwrap(), Ok(vec!["/a".to_owned()]));
    let b = f.backend();
    wait_for(|| b.list() == vec!["/a".to_owned()]);
    assert_eq!(f.m.set("c2", &dirs(&[("/b", "/b")])), Err(NotAttached));
}
