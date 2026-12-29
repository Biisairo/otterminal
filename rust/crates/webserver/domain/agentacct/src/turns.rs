use std::collections::BTreeSet;
use std::sync::{Arc, Condvar, Mutex, PoisonError};
use std::time::Duration;

#[derive(Default)]
pub(crate) struct Turns {
    taken: Mutex<BTreeSet<String>>,
    freed: Condvar,
}

pub(crate) struct Turn {
    turns: Arc<Turns>,
    id: String,
}

impl Turns {
    pub(crate) fn take(self: &Arc<Self>, id: &str, wait: Duration) -> Option<Turn> {
        let taken = self.taken.lock().unwrap_or_else(PoisonError::into_inner);
        let (mut taken, _) = self
            .freed
            .wait_timeout_while(taken, wait, |taken| taken.contains(id))
            .unwrap_or_else(PoisonError::into_inner);
        taken.insert(id.to_owned()).then(|| Turn {
            turns: self.clone(),
            id: id.to_owned(),
        })
    }
}

impl Drop for Turn {
    fn drop(&mut self) {
        let mut taken = self
            .turns
            .taken
            .lock()
            .unwrap_or_else(PoisonError::into_inner);
        taken.remove(&self.id);
        self.turns.freed.notify_all();
    }
}
