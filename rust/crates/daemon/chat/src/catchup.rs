use std::collections::{BTreeMap, HashMap};
use std::time::{Duration, Instant};

use otter_daemon_chatlog::{Ingest, Raw, open};
use otter_gocompat::json::{self, RawMessage};
use otter_shared_edgemesh::{Frame, encode, sign_frame, verify};

use crate::frame::{
    FRAME_LOG_HAVE, FRAME_LOG_NONE, FRAME_LOG_OPS, FRAME_LOG_WANT, LogHave, LogNone, LogOps,
    LogWant, OpBody, StateBody, op_frame, random_hex,
};
use crate::image::node_may_read;
use crate::service::{
    CHAT_VERSION, ID_BYTES, Pending, Service, State, local_deliveries, part_in_room, party_ok,
    record_locked,
};
use crate::upper::valid_op;

pub(crate) const LOG_CHUNK: usize = 512 << 10;
const LOG_TTL: Duration = Duration::from_secs(60);
const LOG_PENDING_MAX: usize = 1024;

#[derive(Clone, PartialEq, Eq)]
enum Ask {
    Have,
    Want(String),
}

struct Asked {
    room: String,
    node: String,
    ask: Ask,
    deliver: bool,
    stale: bool,
    at: Instant,
}

#[derive(Default)]
pub(crate) struct Logs {
    pending: HashMap<String, Asked>,
    routes: HashMap<String, (String, Instant)>,
}

impl Logs {
    fn sweep(&mut self) {
        let now = Instant::now();
        self.pending
            .retain(|_, a| now.duration_since(a.at) < LOG_TTL);
        self.routes
            .retain(|_, (_, at)| now.duration_since(*at) < LOG_TTL);
    }

    fn wanting(&self, room: &str, author: &str) -> bool {
        let now = Instant::now();
        self.pending.values().any(|a| {
            !a.stale
                && a.room == room
                && a.ask == Ask::Want(author.to_string())
                && now.duration_since(a.at) < LOG_TTL
        })
    }

    fn expire_wants(&mut self) {
        self.pending.retain(|_, a| !a.stale);
        for a in self.pending.values_mut() {
            a.stale |= matches!(a.ask, Ask::Want(_));
        }
    }

    fn add(&mut self, rid: &str, a: Asked) -> bool {
        self.sweep();
        if self.pending.len() >= LOG_PENDING_MAX {
            return false;
        }
        self.pending.insert(rid.to_string(), a);
        true
    }

    fn route(&mut self, rid: &str, prev: &str) {
        self.sweep();
        if self.routes.len() < LOG_PENDING_MAX {
            self.routes
                .insert(rid.to_string(), (prev.to_string(), Instant::now()));
        }
    }
}

#[cfg(test)]
impl Logs {
    pub(crate) fn pending_wants(&self) -> usize {
        self.pending
            .values()
            .filter(|a| matches!(a.ask, Ask::Want(_)))
            .count()
    }
}

enum What {
    Have(BTreeMap<String, u32>),
    Want(String, u32, u32),
}

struct Req {
    rid: String,
    room: String,
    req: String,
    node: String,
}

fn chunks(raws: Vec<Raw>) -> (Vec<OpBody>, bool) {
    let mut out = Vec::new();
    let mut size = 0;
    for r in &raws {
        let op = OpBody::of(r);
        let n = op.h.len() + op.p.len();
        if !out.is_empty() && size + n > LOG_CHUNK {
            return (out, true);
        }
        size += n;
        out.push(op);
    }
    (out, false)
}

fn plain<T: serde::Serialize>(t: &str, v: &T) -> Frame {
    Frame {
        t: t.into(),
        b: RawMessage(json::marshal(v).unwrap_or_default()),
        s: String::new(),
    }
}

impl Service {
    pub(crate) fn holders_locked(&self, st: &State, room: &str) -> Vec<String> {
        let reach = self.reachable();
        let mut out: Vec<(bool, String)> = st
            .nodes
            .iter()
            .filter(|(fp, r)| {
                reach.contains(*fp) && r.st.chat == CHAT_VERSION && holds(&r.st, room)
            })
            .map(|(fp, _)| (!self.is_linked(fp), fp.clone()))
            .collect();
        out.sort();
        out.into_iter().map(|(_, fp)| fp).collect()
    }

    fn is_linked(&self, fp: &str) -> bool {
        self.opts.mesh.as_ref().is_some_and(|m| m.linked(fp))
    }

    fn send_to_locked(&self, node: &str, fr: &Frame) {
        if let (Some(m), Some(hop)) = (&self.opts.mesh, self.next_hop(node)) {
            m.send(&hop, fr);
        }
    }

    fn have_frame_locked(
        &self,
        st: &mut State,
        room: &str,
        node: &str,
        deliver: bool,
    ) -> Option<Frame> {
        let heights = st.replicas.get(room)?.heights().into_iter().collect();
        let rid = random_hex(ID_BYTES);
        let fr = sign_frame(
            &self.id,
            FRAME_LOG_HAVE,
            &LogHave {
                rid: rid.clone(),
                room: room.to_string(),
                req: self.id.fingerprint.clone(),
                node: node.to_string(),
                heights,
            },
        )
        .ok()?;
        st.logs
            .add(
                &rid,
                Asked {
                    room: room.to_string(),
                    node: node.to_string(),
                    ask: Ask::Have,
                    deliver,
                    stale: false,
                    at: Instant::now(),
                },
            )
            .then_some(fr)
    }

    pub(crate) fn ask_have_locked(&self, st: &mut State, room: &str, deliver: bool) {
        let Some(node) = self.holders_locked(st, room).into_iter().next() else {
            return;
        };
        if let Some(fr) = self.have_frame_locked(st, room, &node, deliver) {
            self.send_to_locked(&node, &fr);
        }
    }

    pub(crate) fn linked_haves_locked(&self, st: &mut State, fp: &str) -> Vec<Vec<u8>> {
        let rooms: Vec<String> = match st.nodes.get(fp) {
            Some(r) if r.st.chat == CHAT_VERSION => st
                .replicas
                .keys()
                .filter(|room| holds(&r.st, room))
                .cloned()
                .collect(),
            _ => return Vec::new(),
        };
        rooms
            .iter()
            .filter_map(|room| self.have_frame_locked(st, room, fp, true))
            .map(|fr| encode(&fr))
            .collect()
    }

    pub(crate) fn ask_holes_locked(&self, st: &mut State, room: &str, author: &str) {
        let Some(&(_, from, to)) = st
            .replicas
            .get(room)
            .map(|r| r.holes())
            .unwrap_or_default()
            .iter()
            .find(|(a, _, _)| a == author)
        else {
            return;
        };
        if st.logs.wanting(room, author) {
            return;
        }
        let Some(node) = self.holders_locked(st, room).into_iter().next() else {
            return;
        };
        let rid = random_hex(ID_BYTES);
        let Ok(fr) = sign_frame(
            &self.id,
            FRAME_LOG_WANT,
            &LogWant {
                rid: rid.clone(),
                room: room.to_string(),
                req: self.id.fingerprint.clone(),
                node: node.clone(),
                author: author.to_string(),
                from,
                to,
            },
        ) else {
            return;
        };
        let asked = Asked {
            room: room.to_string(),
            node: node.clone(),
            ask: Ask::Want(author.to_string()),
            deliver: true,
            stale: false,
            at: Instant::now(),
        };
        if st.logs.add(&rid, asked) {
            self.send_to_locked(&node, &fr);
        }
    }

    pub(crate) fn reask_holes_locked(&self, st: &mut State) {
        st.logs.expire_wants();
        let mut found: Vec<(String, String)> = st
            .replicas
            .iter()
            .flat_map(|(room, r)| r.holes().into_iter().map(|(a, _, _)| (room.clone(), a)))
            .collect();
        found.dedup();
        for (room, author) in found {
            self.ask_holes_locked(st, &room, &author);
        }
    }

    pub(crate) fn on_log_req_locked(&self, st: &mut State, from: &str, fr: &Frame) {
        let (req, what) = if fr.t == FRAME_LOG_HAVE {
            let Ok(h) = json::unmarshal::<LogHave>(&fr.b.0) else {
                return;
            };
            (
                Req {
                    rid: h.rid,
                    room: h.room,
                    req: h.req,
                    node: h.node,
                },
                What::Have(h.heights.into_iter().collect()),
            )
        } else {
            let Ok(w) = json::unmarshal::<LogWant>(&fr.b.0) else {
                return;
            };
            (
                Req {
                    rid: w.rid,
                    room: w.room,
                    req: w.req,
                    node: w.node,
                },
                What::Want(w.author, w.from, w.to),
            )
        };
        let Some(r) = st.nodes.get(&req.req) else {
            return;
        };
        if r.st.chat != CHAT_VERSION || !verify(&r.key, &fr.t, &fr.b.0, &fr.s) {
            return;
        }
        let req_st = r.st.clone();
        let Some(mesh) = self.opts.mesh.clone() else {
            return;
        };
        let none = plain(
            FRAME_LOG_NONE,
            &LogNone {
                rid: req.rid.clone(),
            },
        );
        if req.node != self.id.fingerprint {
            match self.next_hop(&req.node).filter(|h| h != from) {
                Some(hop) => {
                    st.logs.route(&req.rid, from);
                    mesh.send(&hop, fr);
                }
                None => mesh.send(from, &none),
            }
            return;
        }
        if !st.replicas.contains_key(&req.room) || !node_may_read(st, &req_st, &req.room) {
            mesh.send(from, &none);
            return;
        }
        let raws = st
            .replicas
            .get(&req.room)
            .map_or_else(Vec::new, |r| match &what {
                What::Have(h) => r.needs(h),
                What::Want(a, lo, hi) => r.range(a, *lo, *hi),
            });
        let (ops, more) = chunks(raws);
        mesh.send(
            from,
            &plain(
                FRAME_LOG_OPS,
                &LogOps {
                    rid: req.rid,
                    room: req.room,
                    ops,
                    more,
                },
            ),
        );
    }

    pub(crate) fn on_log_reply_locked(&self, st: &mut State, from: &str, fr: &Frame) {
        let Ok(n) = json::unmarshal::<LogNone>(&fr.b.0) else {
            return;
        };
        let Some(asked) = st.logs.pending.remove(&n.rid) else {
            if let Some((prev, _)) = st.logs.routes.remove(&n.rid)
                && let Some(m) = &self.opts.mesh
            {
                m.send(&prev, fr);
            }
            return;
        };
        if fr.t != FRAME_LOG_OPS {
            return;
        }
        let Ok(got) = json::unmarshal::<LogOps>(&fr.b.0) else {
            return;
        };
        if got.room != asked.room {
            return;
        }
        let mut authors = Vec::new();
        for op in &got.ops {
            let Some((raw, e)) = op.raw().and_then(|raw| open(&raw).ok().map(|e| (raw, e))) else {
                continue;
            };
            let node = e.ext.cert.node.clone();
            if e.ext.room != asked.room
                || node == self.id.fingerprint
                || !valid_op(&e, &node)
                || !record_locked(st, &e.ext.room)
                    .is_some_and(|rm| party_ok(rm, &node, &e.ext.from))
            {
                continue;
            }
            let m = self.message_of(st, &e);
            let id = e.id.clone();
            let author = e.author.clone();
            if st.store(e) != Some(Ingest::Added) {
                continue;
            }
            st.remember(&id);
            for im in &m.images {
                st.img.learn(im, &m.room);
            }
            if let Some(f) = op_frame(&raw) {
                self.broadcast_locked(&f, from);
            }
            if asked.deliver {
                let out: Vec<Pending> = local_deliveries(st, &m);
                self.enqueue_locked(st, &node, out);
            }
            if !authors.contains(&author) {
                authors.push(author);
            }
        }
        if got.more {
            match &asked.ask {
                Ask::Have => {
                    if let Some(f) =
                        self.have_frame_locked(st, &asked.room, &asked.node, asked.deliver)
                    {
                        self.send_to_locked(&asked.node, &f);
                    }
                }
                Ask::Want(a) => self.ask_holes_locked(st, &asked.room, a),
            }
        }
        for a in authors {
            self.ask_holes_locked(st, &asked.room, &a);
        }
    }
}

fn holds(st: &StateBody, room: &str) -> bool {
    st.parts().iter().any(|p| part_in_room(st, &p.id, room))
}
