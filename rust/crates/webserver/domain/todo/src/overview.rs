use std::collections::BTreeMap;

use serde::Serialize;

use crate::{Item, State, Todo, Wait};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Brief {
    pub id: String,
    pub title: String,
    pub reason: String,
    pub since: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub tool_id: String,
    pub done: usize,
    pub total: usize,
    pub stopped: usize,
    pub asks: Vec<Brief>,
    pub doing: Vec<Brief>,
}

fn brief(i: &Item) -> Brief {
    Brief {
        id: i.id.clone(),
        title: i.title.clone(),
        reason: i.reason.clone(),
        since: i.since,
    }
}

fn asked_by_worker(all: &BTreeMap<String, Todo>, from: &str, item: &Item) -> bool {
    all.get(&item.assignee).is_some_and(|w| {
        w.items.iter().any(|i| {
            i.state == State::Blocked
                && i.origin
                    .as_ref()
                    .is_some_and(|o| o.tool == from && o.item == item.id)
        })
    })
}

pub(crate) fn of(all: &BTreeMap<String, Todo>) -> Vec<Overview> {
    all.values()
        .filter(|t| !t.items.is_empty())
        .map(|t| {
            let state = |s: State| t.items.iter().filter(move |i| i.state == s);
            let (asks, given): (Vec<&Item>, Vec<&Item>) = state(State::Blocked)
                .partition(|i| i.assignee.is_empty() || i.assignee == t.tool_id);
            Overview {
                tool_id: t.tool_id.clone(),
                done: state(State::Done).count(),
                total: t.items.len(),
                stopped: given
                    .into_iter()
                    .filter(|i| !asked_by_worker(all, &t.tool_id, i))
                    .count(),
                asks: asks
                    .into_iter()
                    .filter(|i| i.wait == Wait::User)
                    .map(brief)
                    .collect(),
                doing: state(State::Doing).map(brief).collect(),
            }
        })
        .collect()
}
