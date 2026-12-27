//! 데몬 교체의 채팅 인계다 (PERF FR-CKP-1·2, D-72). 이 노드의 참가자·방 기록·순번을 넘긴다. 디스크에
//! 쓰지 않는다 — 인계 파일은 이름 없는 임시 파일이다(D-DSK-12).

use std::collections::{BTreeMap, HashMap, HashSet};

use otter_daemon_chatlog::{Writer, WriterCarry, open};
use otter_gocompat::json::RawMessage;
use otter_shared_edge::Identity;
use serde::{Deserialize, Serialize};

use crate::frame::{OpBody, SignedRecord, open_record, valid_body};
use crate::service::{
    MAX_CARD, Part, Participant, Room, Service, State, drop_unclaimed, sync_replicas,
};

/// 넘기는 채팅 상태다. 순번을 이어 다른 노드가 이 노드의 글을 새 것으로 본다.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Carry {
    pub epoch: i64,
    pub seq: u64,
    pub parts: Vec<CarryPart>,
    pub rooms: Vec<CarryRoom>,
    pub replicas: Vec<CarryReplica>,
    pub names: Vec<crate::CarryName>,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarryReplica {
    pub room: String,
    pub ops: Vec<OpBody>,
}

/// 이 노드의 참가자 하나다.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarryPart {
    pub id: String,
    pub label: String,
    pub kind: String,
    pub rooms: Vec<String>,
    pub left: Vec<String>,
    #[serde(rename = "peerSeen")]
    pub peer_seen: Vec<String>,
    pub notify: BTreeMap<String, String>,
    pub writer: WriterCarry,
    pub card: String,
}

/// 방의 생성 기록 원문과 서명이다. 되살릴 때 서명을 다시 본다.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct CarryRoom {
    pub b: RawMessage,
    pub s: String,
}

fn sorted(s: &HashSet<String>) -> Vec<String> {
    let mut v: Vec<String> = s.iter().cloned().collect();
    v.sort();
    v
}

impl Service {
    /// 지금 채팅 상태를 넘길 값으로 담는다.
    pub fn export(&self) -> Carry {
        let st = self.lock();
        let mut parts: Vec<CarryPart> = st
            .parts
            .values()
            .map(|p| CarryPart {
                id: p.p.id.clone(),
                label: p.p.label.clone(),
                kind: p.p.kind.clone(),
                rooms: sorted(&p.rooms),
                left: sorted(&p.left),
                peer_seen: sorted(&p.peer_seen),
                notify: p
                    .notify
                    .iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
                writer: p.writer.as_ref().map(Writer::export).unwrap_or_default(),
                card: p.card.clone(),
            })
            .collect();
        parts.sort_by(|a, b| a.id.cmp(&b.id));
        let mut rooms: Vec<CarryRoom> = st
            .rooms
            .values()
            .map(|r| CarryRoom {
                b: r.rec.b.clone(),
                s: r.rec.s.clone(),
            })
            .collect();
        rooms.sort_by(|a, b| a.b.0.cmp(&b.b.0));
        let mut replicas: Vec<CarryReplica> = st
            .replicas
            .values()
            .map(|r| CarryReplica {
                room: r.room().to_string(),
                ops: r.raws().iter().map(OpBody::of).collect(),
            })
            .collect();
        replicas.sort_by(|a, b| a.room.cmp(&b.room));
        Carry {
            epoch: st.epoch,
            seq: st.seq,
            parts,
            rooms,
            replicas,
            names: st.carry_names(),
        }
    }
}

/// 넘겨받은 상태를 세운다. 서명이 맞지 않는 방 기록은 버리고, 없는 방은 참가자에게서 지운다.
pub(crate) fn restore_locked(st: &mut State, id: &Identity, c: Carry) {
    st.epoch = c.epoch;
    st.seq = c.seq;
    for r in c.rooms {
        let rec = SignedRecord { b: r.b, s: r.s };
        if let Some(body) = open_record(&rec) {
            st.rooms.insert(rec.id(), Room { rec, body });
        }
    }
    let known = |ids: Vec<String>, rooms: &HashMap<String, Room>| -> HashSet<String> {
        ids.into_iter().filter(|r| rooms.contains_key(r)).collect()
    };
    for p in c.parts {
        let rooms = known(p.rooms, &st.rooms);
        let notify = p
            .notify
            .into_iter()
            .filter(|(r, _)| rooms.contains(r))
            .collect();
        let writer = Writer::restore(id, &p.id, &p.writer).or_else(|| Writer::generate(id, &p.id));
        let card = if p.card.len() <= MAX_CARD && valid_body(&p.card) {
            p.card
        } else {
            String::new()
        };
        st.parts.insert(
            p.id.clone(),
            Part {
                p: Participant {
                    id: p.id,
                    label: p.label,
                    kind: p.kind,
                },
                rooms,
                left: p.left.into_iter().collect(),
                peer_seen: p.peer_seen.into_iter().collect(),
                notify,
                writer,
                card,
            },
        );
    }
    drop_unclaimed(st);
    sync_replicas(st);
    for r in c.replicas {
        for op in r.ops {
            let Some(e) = op.raw().and_then(|raw| open(&raw).ok()) else {
                continue;
            };
            if e.ext.room == r.room {
                st.remember(&e.id);
                st.store(e);
            }
        }
    }
    for n in c.names {
        st.names.entry(n.id).or_insert((n.label, n.kind));
    }
    st.sync_names();
}
