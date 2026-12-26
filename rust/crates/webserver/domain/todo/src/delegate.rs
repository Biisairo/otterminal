use std::collections::BTreeMap;

use crate::{Change, ChangeKind, Error, Item, Origin, State, Todo, Wait, ops};

const DROPPED: &str = "맡은 탭의 목록에서 지워졌다";

type Todos = BTreeMap<String, Todo>;

fn holds(all: &Todos, worker: &str, origin: &Origin) -> bool {
    all.get(worker).is_some_and(|t| {
        t.items
            .iter()
            .any(|i| i.origin.as_ref() == Some(origin) && i.state != State::Done)
    })
}

pub(crate) fn delegate(
    all: &mut Todos,
    from: &str,
    item: &str,
    rev: u64,
    to: &str,
    new_id: &str,
) -> Result<(), Error> {
    let t = all.get(from).ok_or(Error::UnknownItem)?;
    let at = ops::fresh(t, item, rev)?;
    let i = &t.items[at];
    if i.origin.is_some() {
        return Err(Error::Received);
    }
    let origin = Origin {
        tool: from.to_owned(),
        item: item.to_owned(),
    };
    if i.state == State::Doing && holds(all, &i.assignee, &origin) {
        return Err(Error::Delegated);
    }
    if i.state == State::Done || !ops::ready(t, i) {
        return Err(Error::NotReady);
    }
    let given = Item {
        id: new_id.to_owned(),
        rev: 1,
        title: i.title.clone(),
        memo: i.memo.clone(),
        origin: Some(origin),
        ..Item::default()
    };
    if let Some(i) = all.get_mut(from).and_then(|t| t.items.get_mut(at)) {
        to.clone_into(&mut i.assignee);
        i.state = State::Doing;
        i.reason.clear();
        i.wait = Wait::User;
        i.result.clear();
        i.rev += 1;
    }
    let worker = all.entry(to.to_owned()).or_insert_with(|| Todo {
        tool_id: to.to_owned(),
        ..Todo::default()
    });
    ops::record(
        &mut worker.pending,
        Change {
            item: given.id.clone(),
            kind: ChangeKind::Added,
            title: given.title.clone(),
            by: vec![from.to_owned()],
        },
    );
    worker.items.push(given);
    Ok(())
}

pub(crate) fn report(all: &mut Todos, worker: &str, before: &[Item]) {
    for old in before {
        let Some(origin) = &old.origin else {
            continue;
        };
        let now = all
            .get(worker)
            .and_then(|t| t.items.iter().find(|i| i.id == old.id))
            .cloned();
        match now {
            None if old.state != State::Done => {
                put(all, worker, origin, State::Blocked, DROPPED, "");
            }
            Some(n) if (n.state, &n.reason, &n.result) != (old.state, &old.reason, &old.result) => {
                put(all, worker, origin, n.state, &n.reason, &n.result);
            }
            _ => {}
        }
    }
}

pub(crate) fn lose(all: &mut Todos, worker: &str, why: &str) {
    let open: Vec<Origin> = all
        .get(worker)
        .into_iter()
        .flat_map(|t| &t.items)
        .filter(|i| !matches!(i.state, State::Done | State::Blocked))
        .filter_map(|i| i.origin.clone())
        .collect();
    for origin in open {
        put(all, worker, &origin, State::Blocked, why, "");
    }
}

fn put(all: &mut Todos, worker: &str, to: &Origin, state: State, reason: &str, result: &str) {
    let Some(t) = all.get_mut(&to.tool) else {
        return;
    };
    let Some(i) = t
        .items
        .iter_mut()
        .find(|i| i.id == to.item && i.assignee == worker)
    else {
        return;
    };
    let mut next = i.clone();
    next.state = match state {
        State::Todo => State::Doing,
        s => s,
    };
    next.wait = Wait::User;
    reason.clone_into(&mut next.reason);
    result.clone_into(&mut next.result);
    if next == *i {
        return;
    }
    next.rev += 1;
    let told = Change {
        item: next.id.clone(),
        kind: ChangeKind::Edited,
        title: next.title.clone(),
        by: vec![worker.to_owned()],
    };
    let settled = matches!(next.state, State::Done | State::Blocked);
    *i = next;
    if settled {
        ops::record(&mut t.pending, told);
    }
}

pub(crate) fn relink(all: &mut Todos, from: &str, to: &str) {
    for i in all.values_mut().flat_map(|t| &mut t.items) {
        if i.assignee == from {
            to.clone_into(&mut i.assignee);
        }
        if let Some(o) = i.origin.as_mut().filter(|o| o.tool == from) {
            to.clone_into(&mut o.tool);
        }
    }
}
