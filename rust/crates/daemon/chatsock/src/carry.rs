//! 데몬 교체의 채팅 소켓 인계다 (PERF FR-CKP-3·5·6, D-73·D-74). 사람 참가자, MCP 세션 키 → 참가자,
//! 트리 방 규칙을 넘긴다. 채팅 핵심의 상태(`chat::Carry`)와 함께 한 값이다.

use std::collections::{BTreeMap, HashSet};
use std::sync::Arc;
use std::time::Duration;

use otter_daemon_chat as chat;
use serde::{Deserialize, Serialize};

use crate::{Server, State};

/// 채팅 소켓이 넘기는 것이다.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct SockCarry {
    /// 사람 참가자 id 다. 비었으면 새로 세운다.
    pub user: String,
    pub sessions: Vec<CarrySession>,
    /// 트리 방 규칙: 방 id → 멤버 도구 id.
    pub trees: BTreeMap<String, Vec<String>>,
}

/// MCP 세션 하나가 쥔 참가자다.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarrySession {
    pub session: String,
    pub pid: String,
    pub tool: String,
}

/// 데몬 교체로 넘기는 채팅 전부다 (D-72).
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Handover {
    pub chat: chat::Carry,
    pub sock: SockCarry,
}

impl Server {
    /// 지금 채팅을 넘길 값으로 담는다. 아직 다시 붙지 않은 인계 참가자도 담는다.
    pub fn handover(&self) -> Handover {
        let st = self.lock();
        let mut sessions: Vec<CarrySession> = st
            .by_pid
            .values()
            .map(|c| CarrySession {
                session: c.session.clone(),
                pid: c.pid.clone(),
                tool: c.tool.clone(),
            })
            .chain(st.handed.iter().flat_map(|(s, v)| {
                v.iter().map(move |(pid, tool)| CarrySession {
                    session: s.clone(),
                    pid: pid.clone(),
                    tool: tool.clone(),
                })
            }))
            .collect();
        sessions.sort_by(|a, b| a.pid.cmp(&b.pid));
        let trees = st
            .trees
            .iter()
            .map(|(room, tools)| {
                let mut t: Vec<String> = tools.iter().cloned().collect();
                t.sort();
                (room.clone(), t)
            })
            .collect();
        let user = st.user.id.clone();
        drop(st);
        Handover {
            chat: self.o.chat.export(),
            sock: SockCarry {
                user,
                sessions,
                trees,
            },
        }
    }

    /// 다시 붙은 세션이 넘겨받은 참가자면 그 참가자다 (D-73). 유예가 지났거나 없으면 `None` 이다.
    pub(crate) fn claim_handed(&self, st: &mut State, session: &str) -> Option<chat::Participant> {
        let q = st.handed.get_mut(session)?;
        let found = loop {
            let Some((pid, _)) = q.pop_front() else {
                break None;
            };
            if let Some(p) = self.o.chat.participant(&pid) {
                break Some(p);
            }
        };
        if q.is_empty() {
            st.handed.remove(session);
        }
        found
    }

    /// 유예 `grace` 뒤 다시 붙지 않은 인계 참가자를 지운다 (D-74). 교체 뒤 한 번만 깨어난다.
    pub(crate) fn expire_handed_after(self: &Arc<Self>, grace: Duration) {
        if self.lock().handed.is_empty() {
            return;
        }
        let me = Arc::downgrade(self);
        std::thread::spawn(move || {
            std::thread::sleep(grace);
            let Some(srv) = me.upgrade() else {
                return;
            };
            let left: Vec<String> = std::mem::take(&mut srv.lock().handed)
                .into_values()
                .flatten()
                .map(|(pid, _)| pid)
                .collect();
            for pid in left {
                srv.o.chat.unregister(&pid);
            }
        });
    }
}

/// 넘겨받은 소켓 상태를 세운다. 사람 참가자는 채팅 핵심에 남아 있을 때만 잇는다.
pub(crate) fn restore_locked(st: &mut State, chat: &chat::Service, c: SockCarry) {
    if let Some(u) = chat.participant(&c.user) {
        st.user = u;
    }
    for (room, tools) in c.trees {
        st.trees
            .insert(room, tools.into_iter().collect::<HashSet<_>>());
    }
    for s in c.sessions {
        st.handed
            .entry(s.session)
            .or_default()
            .push_back((s.pid, s.tool));
    }
}
