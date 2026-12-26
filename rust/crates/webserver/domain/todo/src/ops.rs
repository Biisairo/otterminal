use crate::{
    BY_USER, By, Change, ChangeKind, Error, Item, Op, Patch, State, TITLE_MAX, Todo, Wait,
};

const LINE_SEPARATORS: [char; 2] = ['\u{2028}', '\u{2029}'];

pub(crate) fn apply(t: &mut Todo, by: &By, op: Op, new_id: &str) -> Result<(), Error> {
    let (id, kind, title) = match op {
        Op::Add {
            title,
            memo,
            after,
            before,
        } => {
            let item = Item {
                id: new_id.to_owned(),
                rev: 1,
                title: clean_title(&title)?,
                memo,
                after: known(t, after)?,
                ..Item::default()
            };
            let at = place(t, before.as_deref())?;
            let title = item.title.clone();
            t.items.insert(at, item);
            (new_id.to_owned(), ChangeKind::Added, title)
        }
        Op::Edit { id, rev, patch } => {
            let at = fresh(t, &id, rev)?;
            let mut next = patched(t, at, patch)?;
            if next == t.items[at] {
                return Ok(());
            }
            next.rev += 1;
            let title = next.title.clone();
            t.items[at] = next;
            (id, ChangeKind::Edited, title)
        }
        Op::Move { id, before } => {
            let from = index(t, &id)?;
            if before.as_deref() == Some(id.as_str()) {
                return Ok(());
            }
            place(t, before.as_deref())?;
            let item = t.items.remove(from);
            let to = place(t, before.as_deref())?;
            let title = item.title.clone();
            t.items.insert(to, item);
            if from == to {
                return Ok(());
            }
            (id, ChangeKind::Moved, title)
        }
        Op::Remove { id, rev } => {
            let at = fresh(t, &id, rev)?;
            let item = t.items.remove(at);
            for i in &mut t.items {
                i.after.retain(|a| *a != id);
            }
            (id, ChangeKind::Removed, item.title)
        }
    };
    let who = match by {
        By::Owner => {
            if kind == ChangeKind::Removed {
                t.pending.retain(|c| c.item != id);
            }
            return Ok(());
        }
        By::User => BY_USER.to_owned(),
        By::Agent(tool) => tool.clone(),
    };
    record(
        &mut t.pending,
        Change {
            item: id,
            kind,
            title,
            by: vec![who],
        },
    );
    Ok(())
}

pub(crate) fn restore_sent(t: &mut Todo) {
    let later = std::mem::replace(&mut t.pending, std::mem::take(&mut t.sent));
    for c in later {
        record(&mut t.pending, c);
    }
}

pub(crate) fn mark_moved(t: &mut Todo, from: &str) {
    if t.items.is_empty() {
        return;
    }
    t.pending.retain(|c| c.kind != ChangeKind::HandedOver);
    t.pending.insert(
        0,
        Change {
            item: String::new(),
            kind: ChangeKind::HandedOver,
            title: String::new(),
            by: vec![from.to_owned()],
        },
    );
}

pub(crate) fn record(log: &mut Vec<Change>, new: Change) {
    if new.kind == ChangeKind::HandedOver {
        log.push(new);
        return;
    }
    let Some(at) = log.iter().position(|c| c.item == new.item) else {
        log.push(new);
        return;
    };
    let kind = match (log[at].kind, new.kind) {
        (ChangeKind::Added, ChangeKind::Removed) => {
            log.remove(at);
            return;
        }
        (_, ChangeKind::Removed) => ChangeKind::Removed,
        (ChangeKind::Added, _) | (_, ChangeKind::Added) => ChangeKind::Added,
        (ChangeKind::Moved, ChangeKind::Moved) => ChangeKind::Moved,
        _ => ChangeKind::Edited,
    };
    let c = &mut log[at];
    c.kind = kind;
    c.title = new.title;
    for who in new.by {
        if !c.by.contains(&who) {
            c.by.push(who);
        }
    }
}

fn index(t: &Todo, id: &str) -> Result<usize, Error> {
    t.items
        .iter()
        .position(|i| i.id == id)
        .ok_or(Error::UnknownItem)
}

pub(crate) fn fresh(t: &Todo, id: &str, rev: u64) -> Result<usize, Error> {
    let at = index(t, id)?;
    if t.items[at].rev == rev {
        Ok(at)
    } else {
        Err(Error::StaleItem)
    }
}

fn place(t: &Todo, before: Option<&str>) -> Result<usize, Error> {
    before.map_or(Ok(t.items.len()), |id| index(t, id))
}

fn clean_title(title: &str) -> Result<String, Error> {
    let title = title.trim();
    let broken = title
        .chars()
        .any(|c| c.is_control() || LINE_SEPARATORS.contains(&c));
    if title.is_empty() || broken || title.chars().count() > TITLE_MAX {
        return Err(Error::BadTitle);
    }
    Ok(title.to_owned())
}

fn known(t: &Todo, after: Vec<String>) -> Result<Vec<String>, Error> {
    let mut out: Vec<String> = Vec::new();
    for id in after {
        index(t, &id)?;
        if !out.contains(&id) {
            out.push(id);
        }
    }
    Ok(out)
}

fn patched(t: &Todo, at: usize, p: Patch) -> Result<Item, Error> {
    let mut i = t.items[at].clone();
    let checks_order = p.state.is_some() || p.after.is_some();
    if let Some(title) = p.title {
        i.title = clean_title(&title)?;
    }
    if let Some(after) = p.after {
        i.after = known(t, after)?;
        if reaches(t, &i.after, &i.id) {
            return Err(Error::Cycle);
        }
    }
    i.memo = p.memo.unwrap_or(i.memo);
    i.state = p.state.unwrap_or(i.state);
    i.reason = p.reason.unwrap_or(i.reason);
    i.wait = p.wait.unwrap_or(i.wait);
    i.assignee = p.assignee.unwrap_or(i.assignee);
    i.result = p.result.unwrap_or(i.result);
    if i.state != State::Blocked {
        i.reason.clear();
        i.wait = Wait::User;
    } else if i.reason.trim().is_empty() {
        return Err(Error::ReasonRequired);
    }
    let started = matches!(i.state, State::Doing | State::Done);
    if checks_order && started && !ready(t, &i) {
        return Err(Error::NotReady);
    }
    Ok(i)
}

pub(crate) fn can_go_on(t: &Todo) -> bool {
    t.items
        .iter()
        .filter(|i| i.assignee.is_empty() || i.assignee == t.tool_id)
        .any(|i| match i.state {
            State::Doing => true,
            State::Todo => ready(t, i),
            State::Blocked | State::Done => false,
        })
}

pub(crate) fn ready(t: &Todo, item: &Item) -> bool {
    t.items
        .iter()
        .filter(|i| item.after.contains(&i.id))
        .all(|i| i.state == State::Done)
}

fn reaches(t: &Todo, from: &[String], target: &str) -> bool {
    let mut left = from.to_vec();
    let mut seen: Vec<String> = Vec::new();
    while let Some(id) = left.pop() {
        if id == target {
            return true;
        }
        if seen.contains(&id) {
            continue;
        }
        if let Some(i) = t.items.iter().find(|i| i.id == id) {
            left.extend(i.after.iter().cloned());
        }
        seen.push(id);
    }
    false
}
