use std::fs;
use std::io;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};

use tempfile::TempDir;

use crate::{By, ChangeKind, Error, FILE_NAME, Op, Patch, State, Store, TITLE_MAX, Todo, Wait};

const T: &str = "tool-1";

fn store() -> (TempDir, Store) {
    let d = tempfile::tempdir().unwrap();
    let s = Store::new(d.path());
    (d, s)
}

fn add_op(title: &str, after: &[&str]) -> Op {
    Op::Add {
        title: title.to_owned(),
        memo: String::new(),
        after: after.iter().map(|s| (*s).to_owned()).collect(),
        before: None,
    }
}

fn add(s: &Store, by: &By, title: &str, after: &[&str]) -> String {
    let t = s.apply(T, by, add_op(title, after)).unwrap();
    t.items.last().map(|i| i.id.clone()).unwrap_or_default()
}

fn edit(s: &Store, by: &By, id: &str, patch: Patch) -> Result<Todo, Error> {
    let rev = s
        .get(T)
        .and_then(|t| t.items.iter().find(|i| i.id == id).map(|i| i.rev))
        .unwrap_or_default();
    s.apply(
        T,
        by,
        Op::Edit {
            id: id.to_owned(),
            rev,
            patch,
        },
    )
}

fn to(state: State) -> Patch {
    Patch {
        state: Some(state),
        ..Patch::default()
    }
}

fn titled(title: &str) -> Patch {
    Patch {
        title: Some(title.to_owned()),
        ..Patch::default()
    }
}

fn after(ids: &[&str]) -> Patch {
    Patch {
        after: Some(ids.iter().map(|s| (*s).to_owned()).collect()),
        ..Patch::default()
    }
}

fn remove(s: &Store, by: &By, id: &str) {
    let rev = s
        .get(T)
        .and_then(|t| t.items.iter().find(|i| i.id == id).map(|i| i.rev))
        .unwrap_or_default();
    s.apply(
        T,
        by,
        Op::Remove {
            id: id.to_owned(),
            rev,
        },
    )
    .unwrap();
}

fn titles(s: &Store) -> Vec<String> {
    s.get(T)
        .map(|t| t.items.into_iter().map(|i| i.title).collect())
        .unwrap_or_default()
}

fn kinds(s: &Store) -> Vec<ChangeKind> {
    s.get(T)
        .map(|t| t.pending.into_iter().map(|c| c.kind).collect())
        .unwrap_or_default()
}

#[test]
fn first_item_makes_the_todo() {
    let (_d, s) = store();
    assert!(s.get(T).is_none());
    add(&s, &By::Owner, "하나", &[]);
    assert_eq!(titles(&s), ["하나"]);
}

#[test]
fn editing_a_missing_todo_is_unknown_and_makes_nothing() {
    let (_d, s) = store();
    assert_eq!(
        edit(&s, &By::Owner, "x", titled("t")),
        Err(Error::UnknownItem)
    );
    assert!(s.get(T).is_none());
}

#[test]
fn items_move_before_another_or_to_the_end() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    add(&s, &By::Owner, "b", &[]);
    let c = add(&s, &By::Owner, "c", &[]);
    let mv = |id: &str, before: Option<&str>| {
        s.apply(
            T,
            &By::Owner,
            Op::Move {
                id: id.to_owned(),
                before: before.map(str::to_owned),
            },
        )
    };
    mv(&c, Some(&a)).unwrap();
    assert_eq!(titles(&s), ["c", "a", "b"]);
    mv(&c, None).unwrap();
    assert_eq!(titles(&s), ["a", "b", "c"]);
    assert_eq!(mv(&c, Some("none")), Err(Error::UnknownItem));
    assert_eq!(titles(&s), ["a", "b", "c"]);
}

#[test]
fn several_items_run_at_once() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[]);
    edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    let t = edit(&s, &By::Owner, &b, to(State::Doing)).unwrap();
    assert!(t.items.iter().all(|i| i.state == State::Doing));
}

#[test]
fn blocked_needs_a_reason_and_loses_it_when_it_moves_on() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    assert_eq!(
        edit(&s, &By::Owner, &a, to(State::Blocked)),
        Err(Error::ReasonRequired)
    );
    let blank = Patch {
        reason: Some("  ".to_owned()),
        ..to(State::Blocked)
    };
    assert_eq!(edit(&s, &By::Owner, &a, blank), Err(Error::ReasonRequired));
    let why = Patch {
        reason: Some("답을 기다림".to_owned()),
        ..to(State::Blocked)
    };
    let t = edit(&s, &By::Owner, &a, why).unwrap();
    assert_eq!(t.items[0].reason, "답을 기다림");
    let t = edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    assert_eq!(t.items[0].reason, "");
}

#[test]
fn blocked_says_what_it_waits_for() {
    let (d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let waits = |t: &Todo| t.items[0].wait;
    block(&s, T, &a, "답을 기다림");
    assert_eq!(waits(&s.get(T).unwrap()), Wait::User);
    assert_eq!(s.overview()[0].asks.len(), 1);

    let other = Patch {
        wait: Some(Wait::Other),
        reason: Some("CI 를 기다림".to_owned()),
        ..Patch::default()
    };
    assert_eq!(
        waits(&edit(&s, &By::Owner, &a, other).unwrap()),
        Wait::Other
    );
    assert!(s.overview()[0].asks.is_empty());
    let t = edit(&s, &By::Owner, &a, titled("새 이름")).unwrap();
    assert_eq!(waits(&t), Wait::Other);

    let again = Store::new(d.path());
    again.load();
    assert_eq!(waits(&again.get(T).unwrap()), Wait::Other);

    let t = edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    assert_eq!(waits(&t), Wait::User);
    block(&s, T, &a, "다시 물음");
    assert_eq!(s.overview()[0].asks.len(), 1);
    assert!(
        !fs::read_to_string(d.path().join(FILE_NAME))
            .unwrap()
            .contains("\"wait\"")
    );
}

#[test]
fn an_unknown_wait_is_refused() {
    assert!(otter_gocompat::json::unmarshal::<Patch>(br#"{"wait":"nobody"}"#).is_err());
    let p: Patch = otter_gocompat::json::unmarshal(br#"{"wait":"other"}"#).unwrap();
    assert_eq!(p.wait, Some(Wait::Other));
}

#[test]
fn an_item_waits_for_its_predecessor() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[&a]);
    assert_eq!(
        edit(&s, &By::Owner, &b, to(State::Doing)),
        Err(Error::NotReady)
    );
    assert_eq!(
        edit(&s, &By::User, &b, to(State::Done)),
        Err(Error::NotReady)
    );
    edit(&s, &By::Owner, &a, to(State::Done)).unwrap();
    edit(&s, &By::Owner, &b, to(State::Doing)).unwrap();
}

#[test]
fn removing_a_predecessor_frees_the_item() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[&a]);
    remove(&s, &By::Owner, &a);
    let t = edit(&s, &By::Owner, &b, to(State::Doing)).unwrap();
    assert!(t.items[0].after.is_empty());
}

#[test]
fn cycles_and_unknown_predecessors_are_refused() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[&a]);
    let c = add(&s, &By::Owner, "c", &[&b]);
    assert_eq!(edit(&s, &By::Owner, &a, after(&[&c])), Err(Error::Cycle));
    assert_eq!(edit(&s, &By::Owner, &a, after(&[&a])), Err(Error::Cycle));
    assert_eq!(
        edit(&s, &By::Owner, &a, after(&["none"])),
        Err(Error::UnknownItem)
    );
    assert_eq!(
        s.apply(T, &By::Owner, add_op("d", &["none"])),
        Err(Error::UnknownItem)
    );
    assert!(s.get(T).unwrap().items[0].after.is_empty());
}

#[test]
fn the_later_of_two_overlapping_edits_is_refused() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let rev = s.get(T).unwrap().items[0].rev;
    edit(&s, &By::User, &a, titled("사용자")).unwrap();
    let late = s.apply(
        T,
        &By::Owner,
        Op::Edit {
            id: a.clone(),
            rev,
            patch: titled("에이전트"),
        },
    );
    assert_eq!(late, Err(Error::StaleItem));
    let gone = s.apply(T, &By::Owner, Op::Remove { id: a, rev });
    assert_eq!(gone, Err(Error::StaleItem));
    assert_eq!(titles(&s), ["사용자"]);
}

#[test]
fn titles_are_one_short_line() {
    let (_d, s) = store();
    let long = "가".repeat(TITLE_MAX + 1);
    for bad in ["", "  ", "a\nb", "a\rb", "a\u{2028}b", long.as_str()] {
        assert_eq!(
            s.apply(T, &By::User, add_op(bad, &[])),
            Err(Error::BadTitle),
            "{bad:?}"
        );
    }
    assert!(s.get(T).is_none());
    add(&s, &By::User, &"가".repeat(TITLE_MAX), &[]);
}

#[test]
fn owner_changes_are_not_told_but_others_are() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    edit(&s, &By::Owner, &a, titled("b")).unwrap();
    assert_eq!(s.take_notice(T), Ok(None));
    add(&s, &By::User, "사용자 일", &[]);
    add(&s, &By::Agent("tool-9".to_owned()), "동료 일", &[]);
    let text = s.take_notice(T).unwrap().unwrap();
    assert!(
        text.ends_with("\n바꾼 이: 사용자, 에이전트(tool-9)"),
        "{text}"
    );
    assert!(
        text.contains("사용자가 직접 넣은 것이 확실하지 않으면 하기 전에 사용자에게 확인한다"),
        "{text}"
    );
    assert!(
        !text.contains("사용자 일") && !text.contains("동료 일"),
        "{text}"
    );
    assert!(!text.starts_with('/'));
}

#[test]
fn changes_before_delivery_become_one() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let n = add(&s, &By::User, "n", &[]);
    edit(&s, &By::User, &n, titled("n2")).unwrap();
    assert_eq!(kinds(&s), [ChangeKind::Added]);
    remove(&s, &By::User, &n);
    assert!(kinds(&s).is_empty());
    edit(&s, &By::User, &a, titled("a2")).unwrap();
    edit(&s, &By::User, &a, titled("a3")).unwrap();
    assert_eq!(kinds(&s), [ChangeKind::Edited]);
    remove(&s, &By::User, &a);
    assert_eq!(kinds(&s), [ChangeKind::Removed]);
    assert!(s.take_notice(T).unwrap().is_some());
}

#[test]
fn a_dropped_notice_comes_back_merged() {
    let (_d, s) = store();
    let n = add(&s, &By::User, "n", &[]);
    assert!(s.take_notice(T).unwrap().is_some());
    edit(&s, &By::User, &n, titled("n2")).unwrap();
    assert_eq!(s.take_notice(T), Ok(None));
    s.settle_notice(T, false).unwrap();
    assert_eq!(kinds(&s), [ChangeKind::Added]);
    assert!(s.take_notice(T).unwrap().is_some());
}

#[test]
fn a_change_after_handing_is_told_next() {
    let (_d, s) = store();
    let n = add(&s, &By::User, "n", &[]);
    s.take_notice(T).unwrap();
    remove(&s, &By::User, &n);
    s.settle_notice(T, true).unwrap();
    assert_eq!(kinds(&s), [ChangeKind::Removed]);
}

#[test]
fn a_restart_keeps_items_and_untold_changes() {
    let (d, s) = store();
    add(&s, &By::User, "보낸 것", &[]);
    s.take_notice(T).unwrap();
    add(&s, &By::User, "남은 것", &[]);
    let again = Store::new(d.path());
    again.load();
    assert_eq!(titles(&again), ["보낸 것", "남은 것"]);
    assert_eq!(kinds(&again), [ChangeKind::Added, ChangeKind::Added]);
}

#[test]
fn a_broken_file_starts_empty() {
    let (d, s) = store();
    fs::write(d.path().join(FILE_NAME), b"{broken").unwrap();
    s.load();
    assert!(s.get(T).is_none());
    add(&s, &By::Owner, "a", &[]);
    assert_eq!(titles(&s), ["a"]);
}

#[test]
fn a_failed_write_changes_nothing() {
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
    add(&s, &By::Owner, "a", &[]);
    fail.store(true, Ordering::SeqCst);
    assert!(matches!(
        s.apply(T, &By::Owner, add_op("b", &[])),
        Err(Error::Write(_))
    ));
    assert_eq!(titles(&s), ["a"]);
}

#[test]
fn a_settled_notice_moves_on_even_if_the_disk_refuses() {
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
    add(&s, &By::User, "a", &[]);
    s.take_notice(T).unwrap();
    assert!(!s.untold(T));
    fail.store(true, Ordering::SeqCst);
    assert!(s.settle_notice(T, false).is_err());
    assert!(s.untold(T));
}

#[test]
fn a_successor_gets_the_todo_before_its_own_items() {
    let (_d, s) = store();
    add(&s, &By::Owner, "옛 일", &[]);
    s.apply("tool-2", &By::Owner, add_op("새 일", &[])).unwrap();
    s.hand_over(T, "tool-2").unwrap();
    assert!(s.get(T).is_none());
    let t = s.get("tool-2").unwrap();
    assert_eq!(t.tool_id, "tool-2");
    let got: Vec<_> = t.items.iter().map(|i| i.title.as_str()).collect();
    assert_eq!(got, ["옛 일", "새 일"]);
    let text = s.take_notice("tool-2").unwrap().unwrap();
    assert!(text.ends_with("\n바꾼 이: 에이전트(tool-1)"), "{text}");
    assert!(!text.contains("새 일"), "{text}");
    s.hand_over("none", "tool-2").unwrap();
    assert!(s.get("tool-2").is_some());
}

#[test]
fn a_long_list_is_handed_over_without_its_items() {
    let (d, s) = store();
    for n in 0..30 {
        add(&s, &By::Owner, &format!("일 {n}"), &[]);
    }
    s.hand_over(T, "tool-2").unwrap();
    s.hand_over("tool-2", "tool-3").unwrap();
    let again = Store::new(d.path());
    again.load();
    let text = again.take_notice("tool-3").unwrap().unwrap();
    assert_eq!(text.lines().count(), 2, "{text}");
    assert!(!text.contains("(id="), "{text}");
}

#[test]
fn an_empty_todo_is_handed_over_quietly() {
    let (_d, s) = store();
    s.set_auto(T, false).unwrap();
    s.hand_over(T, "tool-2").unwrap();
    assert_eq!(s.take_notice("tool-2"), Ok(None));
}

#[test]
fn a_notice_is_the_same_for_one_change_and_many() {
    let told = |n: usize| {
        let (_d, s) = store();
        for i in 0..n {
            add(&s, &By::User, &format!("일 {i}"), &[]);
        }
        s.take_notice(T).unwrap().unwrap()
    };
    assert_eq!(told(1), told(30));
    assert!(told(1).ends_with("\n바꾼 이: 사용자"), "{}", told(1));
}

#[test]
fn a_removed_todo_is_gone_from_disk() {
    let (d, s) = store();
    add(&s, &By::Owner, "a", &[]);
    s.prune(|t| t != T).unwrap();
    let again = Store::new(d.path());
    again.load();
    assert!(again.get(T).is_none());
}

#[test]
fn going_on_needs_an_item_of_its_own_to_do() {
    let (_d, s) = store();
    assert!(s.to_go_on(T).is_none());
    let a = add(&s, &By::Owner, "a", &[]);
    add(&s, &By::Owner, "b", &[&a]);
    let given = |who: &str| Patch {
        assignee: Some(who.to_owned()),
        ..Patch::default()
    };
    assert_eq!(s.to_go_on(T).unwrap().len(), 2);
    edit(&s, &By::Owner, &a, given("tool-2")).unwrap();
    assert!(s.to_go_on(T).is_none(), "맡긴 결과를 기다리지 않았다");
    edit(&s, &By::Owner, &a, given(T)).unwrap();
    edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    assert!(s.to_go_on(T).is_some());
    let blocked = Patch {
        reason: Some("이유".to_owned()),
        ..to(State::Blocked)
    };
    edit(&s, &By::Owner, &a, blocked).unwrap();
    assert!(s.to_go_on(T).is_none(), "막힌 항목 뒤를 시작하려 했다");
    edit(&s, &By::Owner, &a, to(State::Done)).unwrap();
    assert!(s.to_go_on(T).is_some());
}

#[test]
fn the_switch_survives_a_restart_and_a_hand_over() {
    let (d, s) = store();
    s.set_auto(T, true).unwrap();
    assert!(s.get(T).is_none(), "켜는 것만으로 만들었다");
    s.set_auto(T, false).unwrap();
    add(&s, &By::Owner, "a", &[]);
    assert!(s.to_go_on(T).is_none());
    let again = Store::new(d.path());
    again.load();
    assert!(again.to_go_on(T).is_none());
    again.hand_over(T, "tool-2").unwrap();
    assert!(again.to_go_on("tool-2").is_none());
    again.set_auto("tool-2", true).unwrap();
    assert!(again.to_go_on("tool-2").is_some());
}

fn give(s: &Store, item: &str, to: &str) -> Result<(), Error> {
    let rev = s
        .get(T)
        .and_then(|t| t.items.iter().find(|i| i.id == item).map(|i| i.rev))
        .unwrap_or_default();
    s.delegate(T, item, rev, to)
}

fn finish(s: &Store, tool: &str) {
    let i = s.get(tool).unwrap().items[0].clone();
    let op = Op::Edit {
        id: i.id,
        rev: i.rev,
        patch: to(State::Done),
    };
    s.apply(tool, &By::Owner, op).unwrap();
}

#[test]
fn several_items_are_out_at_once() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[]);
    let c = add(&s, &By::Owner, "c", &[&a]);
    give(&s, &a, "w1").unwrap();
    give(&s, &b, "w2").unwrap();
    assert_eq!(give(&s, &c, "w3"), Err(Error::NotReady));
    assert!(s.get("w3").is_none());
    finish(&s, "w1");
    let states: Vec<State> = s.get(T).unwrap().items.iter().map(|i| i.state).collect();
    assert_eq!(states, [State::Done, State::Doing, State::Todo]);
}

#[test]
fn a_former_workers_report_is_ignored() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    give(&s, &a, "w1").unwrap();
    assert_eq!(s.lose("w1", "끝났다").unwrap(), [T]);
    assert_eq!(s.get(T).unwrap().items[0].state, State::Blocked);
    give(&s, &a, "w2").unwrap();
    finish(&s, "w1");
    assert_eq!(s.get(T).unwrap().items[0].state, State::Doing);
    finish(&s, "w2");
    assert_eq!(s.get(T).unwrap().items[0].state, State::Done);
    assert!(s.lose("w2", "끝났다").unwrap().is_empty());
}

#[test]
fn an_unfinished_item_the_worker_drops_is_blocked() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    give(&s, &a, "w1").unwrap();
    let i = s.get("w1").unwrap().items[0].clone();
    let op = Op::Remove {
        id: i.id,
        rev: i.rev,
    };
    s.apply("w1", &By::Owner, op).unwrap();
    assert_eq!(s.get(T).unwrap().items[0].state, State::Blocked);
}

#[test]
fn the_link_follows_a_hand_over_on_either_side() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    give(&s, &a, "w1").unwrap();
    s.hand_over("w1", "w2").unwrap();
    assert_eq!(s.get(T).unwrap().items[0].assignee, "w2");
    s.hand_over(T, "tool-2").unwrap();
    assert_eq!(s.delegators("w2"), ["tool-2"]);
    finish(&s, "w2");
    assert_eq!(s.get("tool-2").unwrap().items[0].state, State::Done);
}

#[test]
fn a_watcher_hears_real_changes_only() {
    let (_d, s) = store();
    let heard = Arc::new(AtomicUsize::new(0));
    let h = Arc::clone(&heard);
    s.on_change(move || {
        h.fetch_add(1, Ordering::SeqCst);
    });
    let id = add(&s, &By::User, "일", &[]);
    assert_eq!(heard.load(Ordering::SeqCst), 1);
    edit(&s, &By::User, &id, titled("일")).unwrap();
    assert!(edit(&s, &By::User, &id, titled("")).is_err());
    assert_eq!(heard.load(Ordering::SeqCst), 1, "바뀌지 않았는데 알렸다");
    s.take_notice(T).unwrap();
    s.settle_notice(T, true).unwrap();
    assert_eq!(heard.load(Ordering::SeqCst), 3);
}

fn clocked(d: &TempDir) -> (Store, Arc<AtomicU64>) {
    let now = Arc::new(AtomicU64::new(1_000));
    let c = now.clone();
    let s = Store::new(d.path()).with_clock(move || c.load(Ordering::SeqCst));
    (s, now)
}

fn times(s: &Store, tool: &str) -> Vec<(u64, u64)> {
    let t = s.get(tool).unwrap();
    t.items.iter().map(|i| (i.since, i.spent)).collect()
}

#[test]
fn only_working_time_is_added_up() {
    let d = tempfile::tempdir().unwrap();
    let (s, now) = clocked(&d);
    let a = add(&s, &By::Owner, "a", &[]);
    assert_eq!(times(&s, T), [(1_000, 0)]);
    let steps = [
        (2_000, State::Doing, (2_000, 0)),
        (5_000, State::Blocked, (5_000, 3_000)),
        (9_000, State::Doing, (9_000, 3_000)),
        (10_000, State::Done, (10_000, 4_000)),
        (20_000, State::Todo, (20_000, 4_000)),
    ];
    for (at, state, want) in steps {
        now.store(at, Ordering::SeqCst);
        let mut p = to(state);
        p.reason = Some("이유".to_owned());
        edit(&s, &By::Owner, &a, p).unwrap();
        assert_eq!(times(&s, T), [want], "{state:?}");
    }
}

#[test]
fn an_edit_that_keeps_the_state_keeps_the_times() {
    let d = tempfile::tempdir().unwrap();
    let (s, now) = clocked(&d);
    let a = add(&s, &By::Owner, "a", &[]);
    edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    now.store(9_000, Ordering::SeqCst);
    edit(&s, &By::Owner, &a, titled("b")).unwrap();
    s.hand_over(T, "next").unwrap();
    assert_eq!(times(&s, "next"), [(1_000, 0)]);
}

#[test]
fn a_clock_that_goes_back_adds_nothing() {
    let d = tempfile::tempdir().unwrap();
    let (s, now) = clocked(&d);
    let a = add(&s, &By::Owner, "a", &[]);
    edit(&s, &By::Owner, &a, to(State::Doing)).unwrap();
    now.store(500, Ordering::SeqCst);
    edit(&s, &By::Owner, &a, to(State::Done)).unwrap();
    assert_eq!(times(&s, T), [(500, 0)]);
}

#[test]
fn an_item_saved_without_times_is_read_and_timed_from_its_next_state() {
    let d = tempfile::tempdir().unwrap();
    let old = r#"{"schemaVersion":1,"todos":[{"toolId":"tool-1","items":[{"id":"a","rev":3,"title":"옛 일","state":"doing"}]}]}"#;
    fs::write(d.path().join(FILE_NAME), old).unwrap();
    let (s, now) = clocked(&d);
    s.load();
    assert_eq!(times(&s, T), [(0, 0)]);
    now.store(7_000, Ordering::SeqCst);
    edit(&s, &By::Owner, "a", to(State::Done)).unwrap();
    assert_eq!(times(&s, T), [(7_000, 0)]);
    let (again, _) = clocked(&d);
    again.load();
    assert_eq!(times(&again, T), [(7_000, 0)]);
}

#[test]
fn both_sides_of_delegated_work_are_timed() {
    let d = tempfile::tempdir().unwrap();
    let (s, now) = clocked(&d);
    let a = add(&s, &By::Owner, "a", &[]);
    now.store(2_000, Ordering::SeqCst);
    s.delegate(T, &a, 1, "worker").unwrap();
    assert_eq!(times(&s, T), [(2_000, 0)]);
    now.store(6_000, Ordering::SeqCst);
    s.lose("worker", "사라졌다").unwrap();
    assert_eq!(times(&s, T), [(6_000, 4_000)]);
}

fn block(s: &Store, tool: &str, id: &str, why: &str) {
    let rev = s
        .get(tool)
        .and_then(|t| t.items.iter().find(|i| i.id == id).map(|i| i.rev))
        .unwrap();
    let mut patch = to(State::Blocked);
    patch.reason = Some(why.to_owned());
    let op = Op::Edit {
        id: id.to_owned(),
        rev,
        patch,
    };
    s.apply(tool, &By::Owner, op).unwrap();
}

#[test]
fn the_overview_gathers_every_agent_that_has_items() {
    let (_d, s) = store();
    s.set_auto("empty", false).unwrap();
    assert!(s.overview().is_empty());
    let a = add(&s, &By::Owner, "a", &[]);
    let b = add(&s, &By::Owner, "b", &[]);
    let c = add(&s, &By::Owner, "c", &[]);
    edit(&s, &By::Owner, &a, to(State::Done)).unwrap();
    edit(&s, &By::Owner, &b, to(State::Doing)).unwrap();
    block(&s, T, &c, "답을 기다림");
    s.apply("tool-2", &By::Owner, add_op("d", &[])).unwrap();
    let all = s.overview();
    let ids: Vec<&str> = all.iter().map(|o| o.tool_id.as_str()).collect();
    assert_eq!(ids, [T, "tool-2"]);
    let o = &all[0];
    assert_eq!((o.done, o.total, o.stopped), (1, 3, 0));
    assert_eq!(o.doing[0].title, "b");
    assert_eq!(
        (o.asks[0].title.as_str(), o.asks[0].reason.as_str()),
        ("c", "답을 기다림")
    );
    assert!(o.asks[0].since > 0);
}

#[test]
fn delegated_work_that_waits_is_asked_once_on_the_workers_side() {
    let (_d, s) = store();
    let a = add(&s, &By::Owner, "a", &[]);
    s.delegate(T, &a, 1, "worker").unwrap();
    let given = s.get("worker").unwrap().items[0].id.clone();
    block(&s, "worker", &given, "답을 기다림");
    let asks = |s: &Store| -> Vec<(String, usize, usize)> {
        let all = s.overview();
        all.iter()
            .map(|o| (o.tool_id.clone(), o.asks.len(), o.stopped))
            .collect()
    };
    assert_eq!(
        asks(&s),
        [(T.to_owned(), 0, 0), ("worker".to_owned(), 1, 0)]
    );
    s.prune(|t| t == T).unwrap();
    assert_eq!(asks(&s), [(T.to_owned(), 0, 1)]);
}
