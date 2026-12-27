use std::collections::{HashMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::service::{Service, State};

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarryName {
    pub id: String,
    pub label: String,
    pub kind: String,
}

pub(crate) type Names = HashMap<String, (String, String)>;

impl Service {
    pub fn relabel(&self, f: impl Fn(&str) -> Option<String>) {
        let mut st = self.lock();
        let mut hit = false;
        for p in st.parts.values_mut() {
            if let Some(label) = f(&p.p.label) {
                p.p.label = label;
                hit = true;
            }
        }
        if hit {
            self.changed_locked(&mut st);
        }
    }
}

impl State {
    fn live_name(&self, node: &str, pid: &str) -> Option<(String, String)> {
        if let Some(p) = self.parts.get(pid) {
            return Some((p.p.label.clone(), p.p.kind.clone()));
        }
        self.nodes
            .get(node)
            .and_then(|r| r.st.parts().iter().rfind(|sp| sp.id == pid))
            .map(|sp| (sp.label.clone(), sp.kind.clone()))
    }

    pub(crate) fn name_of(&self, node: &str, pid: &str) -> (String, String) {
        self.live_name(node, pid)
            .or_else(|| self.names.get(pid).cloned())
            .unwrap_or_default()
    }

    pub(crate) fn note_name(&mut self, node: &str, pid: &str) {
        if let Some(n) = self.live_name(node, pid) {
            self.names.insert(pid.to_string(), n);
        }
    }

    pub(crate) fn sync_names(&mut self) {
        let authors: HashSet<(String, String)> = self
            .replicas
            .values()
            .flat_map(|r| r.recent(r.len()))
            .map(|e| (e.ext.cert.node.clone(), e.ext.from.clone()))
            .collect();
        for (node, pid) in &authors {
            if !self.names.contains_key(pid) {
                self.note_name(node, pid);
            }
        }
        let held: HashSet<&str> = authors.iter().map(|(_, pid)| pid.as_str()).collect();
        self.names.retain(|pid, _| held.contains(pid.as_str()));
    }

    pub(crate) fn carry_names(&self) -> Vec<CarryName> {
        let mut out: Vec<CarryName> = self
            .names
            .iter()
            .map(|(id, (label, kind))| CarryName {
                id: id.clone(),
                label: label.clone(),
                kind: kind.clone(),
            })
            .collect();
        out.sort_by(|a, b| a.id.cmp(&b.id));
        out
    }
}
