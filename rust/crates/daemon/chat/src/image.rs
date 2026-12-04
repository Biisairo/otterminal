use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::mpsc::{RecvTimeoutError, Sender, channel};
use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage::{self as ci, ImageRef};
use otter_shared_edgemesh::{Frame, sign_frame, verify};
use time::OffsetDateTime;

use crate::error::{CODE_BAD_REQUEST, CODE_NOT_IN_ROOM, Error};
use crate::frame::{
    FRAME_IMG_GET, FRAME_IMG_NONE, FRAME_IMG_PART, ImgGet, ImgNone, ImgPart, StateBody, random_hex,
};
use crate::service::{ID_BYTES, Service, State, party_ok, record_locked};

pub(crate) const STORE_CAP: usize = 256 << 20;
pub(crate) const STORE_TTL: Duration = Duration::from_secs(24 * 60 * 60);
const KNOWN_MAX: usize = 4096;
const ROUTES_MAX: usize = 1024;
const ROUTE_TTL: Duration = Duration::from_secs(60);
pub(crate) const FETCH_TIMEOUT: Duration = Duration::from_secs(30);

struct Entry {
    r: ImageRef,
    room: String,
    bytes: Arc<Vec<u8>>,
    at: OffsetDateTime,
    used: u64,
}

pub(crate) struct Store {
    items: HashMap<String, Entry>,
    total: usize,
    cap: usize,
    ttl: time::Duration,
    tick: u64,
}

impl Store {
    pub fn new(cap: usize, ttl: Duration) -> Self {
        Self {
            items: HashMap::new(),
            total: 0,
            cap,
            ttl: time::Duration::try_from(ttl).unwrap_or(time::Duration::MAX),
            tick: 0,
        }
    }

    #[cfg(test)]
    pub fn total(&self) -> usize {
        self.total
    }

    fn remove(&mut self, key: &str) {
        if let Some(e) = self.items.remove(key) {
            self.total -= e.bytes.len();
        }
    }

    fn prune(&mut self, now: OffsetDateTime) {
        let old: Vec<String> = self
            .items
            .iter()
            .filter(|(_, e)| now - e.at > self.ttl)
            .map(|(k, _)| k.clone())
            .collect();
        for k in old {
            self.remove(&k);
        }
    }

    pub fn put(&mut self, r: ImageRef, room: String, bytes: Arc<Vec<u8>>, now: OffsetDateTime) {
        let key = key(&r.node, &r.id);
        if bytes.len() > self.cap || self.items.contains_key(&key) {
            return;
        }
        self.prune(now);
        while self.total + bytes.len() > self.cap {
            let Some(victim) = self
                .items
                .iter()
                .min_by_key(|(_, e)| e.used)
                .map(|(k, _)| k.clone())
            else {
                break;
            };
            self.remove(&victim);
        }
        self.tick += 1;
        self.total += bytes.len();
        self.items.insert(
            key,
            Entry {
                r,
                room,
                bytes,
                at: now,
                used: self.tick,
            },
        );
    }

    pub fn get(
        &mut self,
        node: &str,
        id: &str,
        now: OffsetDateTime,
    ) -> Option<(ImageRef, String, Arc<Vec<u8>>)> {
        let key = key(node, id);
        if self.items.get(&key).is_some_and(|e| now - e.at > self.ttl) {
            self.remove(&key);
        }
        self.tick += 1;
        let tick = self.tick;
        let e = self.items.get_mut(&key)?;
        e.used = tick;
        Some((e.r.clone(), e.room.clone(), e.bytes.clone()))
    }
}

fn key(node: &str, id: &str) -> String {
    format!("{node}/{id}")
}

pub(crate) enum Reply {
    Part { off: u64, total: u64, data: Vec<u8> },
    None,
}

type Shared = Arc<(Mutex<Option<Result<Arc<Vec<u8>>, &'static str>>>, Condvar)>;

pub(crate) struct Images {
    pub store: Store,
    known: HashMap<String, (ImageRef, String)>,
    order: VecDeque<String>,
    routes: HashMap<String, (String, Instant)>,
    pending: HashMap<String, Sender<Reply>>,
    fetching: HashMap<String, Shared>,
}

impl Images {
    pub fn new() -> Self {
        Self {
            store: Store::new(STORE_CAP, STORE_TTL),
            known: HashMap::new(),
            order: VecDeque::new(),
            routes: HashMap::new(),
            pending: HashMap::new(),
            fetching: HashMap::new(),
        }
    }

    pub fn learn(&mut self, r: &ImageRef, room: &str) {
        let k = key(&r.node, &r.id);
        if self.known.contains_key(&k) {
            return;
        }
        if self.order.len() >= KNOWN_MAX
            && let Some(old) = self.order.pop_front()
        {
            self.known.remove(&old);
        }
        self.order.push_back(k.clone());
        self.known.insert(k, (r.clone(), room.into()));
    }

    fn route(&mut self, rid: &str, prev: &str) {
        let now = Instant::now();
        self.routes
            .retain(|_, (_, at)| now.duration_since(*at) < ROUTE_TTL);
        if self.routes.len() < ROUTES_MAX {
            self.routes.insert(rid.into(), (prev.into(), now));
        }
    }
}

pub(crate) fn node_may_read(st: &State, req: &StateBody, room: &str) -> bool {
    let Some(rm) = record_locked(st, room) else {
        return false;
    };
    req.parts()
        .iter()
        .any(|p| p.rooms().iter().any(|r| r == room) && party_ok(rm, &req.node, &p.id))
}

fn plain_frame<T: serde::Serialize>(t: &str, b: &T) -> Frame {
    Frame {
        t: t.into(),
        b: RawMessage(json::marshal(b).unwrap_or_default()),
        s: String::new(),
    }
}

fn in_room(st: &State, pid: &str, room: &str) -> Result<(), Error> {
    if st.parts.get(pid).is_some_and(|p| p.rooms.contains(room)) {
        Ok(())
    } else {
        Err(Error::fail(CODE_NOT_IN_ROOM, room))
    }
}

impl Service {
    pub fn put_image(
        &self,
        pid: &str,
        room: &str,
        bytes: Vec<u8>,
        thumb: &str,
    ) -> Result<ImageRef, Error> {
        let mut st = self.lock();
        in_room(&st, pid, room)?;
        let r = ci::make_ref(&random_hex(ID_BYTES), &self.id.fingerprint, &bytes, thumb)
            .map_err(|e| Error::fail(e.code(), "image"))?;
        let now = self.now();
        st.img
            .store
            .put(r.clone(), room.into(), Arc::new(bytes), now);
        st.img.learn(&r, room);
        Ok(r)
    }

    pub(crate) fn images_for_send_locked(
        &self,
        st: &mut State,
        room: &str,
        ids: &[String],
    ) -> Result<Vec<ImageRef>, Error> {
        if ids.len() > ci::MAX_IMAGES || ids.iter().collect::<HashSet<_>>().len() != ids.len() {
            return Err(Error::fail(CODE_BAD_REQUEST, "images"));
        }
        let now = self.now();
        let mut out = Vec::with_capacity(ids.len());
        for id in ids {
            let Some((r, at, _)) = st.img.store.get(&self.id.fingerprint, id, now) else {
                return Err(Error::fail(ci::CODE_GONE, id.clone()));
            };
            if at != room {
                return Err(Error::fail(CODE_BAD_REQUEST, "images"));
            }
            out.push(r);
        }
        Ok(out)
    }

    pub fn image(
        &self,
        pid: &str,
        node: &str,
        id: &str,
    ) -> Result<(ImageRef, Arc<Vec<u8>>), Error> {
        let gone = || Error::fail(ci::CODE_GONE, id.to_string());
        if !ci::valid_id(id) {
            return Err(gone());
        }
        let k = key(node, id);
        let (r, room, shared, lead) = {
            let mut st = self.lock();
            let now = self.now();
            if let Some((r, room, b)) = st.img.store.get(node, id, now) {
                in_room(&st, pid, &room)?;
                return Ok((r, b));
            }
            let Some((r, room)) = st.img.known.get(&k).cloned() else {
                return Err(gone());
            };
            in_room(&st, pid, &room)?;
            if r.node == self.id.fingerprint {
                return Err(gone());
            }
            let (shared, lead) = match st.img.fetching.get(&k) {
                Some(s) => (s.clone(), false),
                None => {
                    let s: Shared = Arc::default();
                    st.img.fetching.insert(k.clone(), s.clone());
                    (s, true)
                }
            };
            (r, room, shared, lead)
        };
        if lead {
            let res = self.fetch(&r, &room);
            self.lock().img.fetching.remove(&k);
            let (m, cv) = &*shared;
            *m.lock().unwrap_or_else(|e| e.into_inner()) = Some(res.clone().map_err(|e| e.code()));
            cv.notify_all();
            return res.map(|b| (r, b));
        }
        let (m, cv) = &*shared;
        let mut g = m.lock().unwrap_or_else(|e| e.into_inner());
        while g.is_none() {
            g = cv.wait(g).unwrap_or_else(|e| e.into_inner());
        }
        match g.clone() {
            Some(Ok(b)) => Ok((r, b)),
            Some(Err(code)) => Err(Error::fail(code, id.to_string())),
            None => Err(gone()),
        }
    }

    fn fetch(&self, r: &ImageRef, room: &str) -> Result<Arc<Vec<u8>>, Error> {
        let fail = |code: &'static str| Error::fail(code, r.id.clone());
        let deadline = Instant::now() + FETCH_TIMEOUT;
        let mut buf: Vec<u8> = Vec::with_capacity(usize::try_from(r.size).unwrap_or(0));
        while (buf.len() as u64) < r.size {
            let rid = random_hex(ID_BYTES);
            let (tx, rx) = channel();
            {
                let mut st = self.lock();
                let Some(hop) = self.next_hop(&r.node) else {
                    return Err(fail(ci::CODE_GONE));
                };
                let g = ImgGet {
                    rid: rid.clone(),
                    id: r.id.clone(),
                    origin: r.node.clone(),
                    req: self.id.fingerprint.clone(),
                    off: buf.len() as u64,
                };
                let fr = sign_frame(&self.id, FRAME_IMG_GET, &g).map_err(Error::plain)?;
                st.img.pending.insert(rid.clone(), tx);
                if let Some(m) = &self.opts.mesh {
                    m.send(&hop, &fr);
                }
            }
            let got = rx.recv_timeout(deadline.saturating_duration_since(Instant::now()));
            self.lock().img.pending.remove(&rid);
            match got {
                Ok(Reply::Part { off, total, data })
                    if off == buf.len() as u64 && total == r.size && !data.is_empty() =>
                {
                    buf.extend_from_slice(&data);
                }
                Ok(Reply::Part { .. }) => return Err(fail(ci::CODE_BAD)),
                Ok(Reply::None) => return Err(fail(ci::CODE_GONE)),
                Err(RecvTimeoutError::Timeout) => return Err(fail(ci::CODE_TIMEOUT)),
                Err(RecvTimeoutError::Disconnected) => return Err(fail(ci::CODE_GONE)),
            }
        }
        if buf.len() as u64 != r.size || ci::sha256_hex(&buf) != r.sha256 {
            return Err(fail(ci::CODE_BAD));
        }
        let b = Arc::new(buf);
        let now = self.now();
        self.lock()
            .img
            .store
            .put(r.clone(), room.into(), b.clone(), now);
        Ok(b)
    }

    pub(crate) fn next_hop(&self, origin: &str) -> Option<String> {
        let mesh = self.opts.mesh.as_ref()?;
        if mesh.linked(origin) {
            return Some(origin.into());
        }
        let view = mesh.view();
        let mut adj: HashMap<&str, Vec<&str>> = HashMap::new();
        for [a, b] in &view.links {
            adj.entry(a).or_default().push(b);
            adj.entry(b).or_default().push(a);
        }
        let me = self.id.fingerprint.as_str();
        let mut prev: HashMap<&str, &str> = HashMap::new();
        let mut q = VecDeque::new();
        for n in adj.get(me).into_iter().flatten() {
            if mesh.linked(n) && !prev.contains_key(n) {
                prev.insert(n, n);
                q.push_back(*n);
            }
        }
        while let Some(n) = q.pop_front() {
            if n == origin {
                return prev.get(n).map(|s| s.to_string());
            }
            let first = prev[n];
            for m in adj.get(n).into_iter().flatten() {
                if *m != me && !prev.contains_key(m) {
                    prev.insert(m, first);
                    q.push_back(*m);
                }
            }
        }
        None
    }

    pub(crate) fn on_img_get_locked(&self, st: &mut State, from: &str, fr: &Frame) {
        let Ok(g) = json::unmarshal::<ImgGet>(&fr.b.0) else {
            return;
        };
        if !ci::valid_id(&g.id) || !ci::valid_id(&g.rid) {
            return;
        }
        let Some(req) = st.nodes.get(&g.req) else {
            return;
        };
        if !verify(&req.key, FRAME_IMG_GET, &fr.b.0, &fr.s) {
            return;
        }
        let req_st = req.st.clone();
        if req_st.node != g.req {
            return;
        }
        let none = plain_frame(
            FRAME_IMG_NONE,
            &ImgNone {
                rid: g.rid.clone(),
                id: g.id.clone(),
            },
        );
        let Some(mesh) = self.opts.mesh.clone() else {
            return;
        };
        let now = self.now();
        if let Some((_, room, bytes)) = st.img.store.get(&g.origin, &g.id, now) {
            let off = usize::try_from(g.off).unwrap_or(usize::MAX);
            if !node_may_read(st, &req_st, &room) || off >= bytes.len() {
                mesh.send(from, &none);
                return;
            }
            let end = (off + ci::CHUNK).min(bytes.len());
            let part = ImgPart {
                rid: g.rid,
                id: g.id,
                off: g.off,
                total: bytes.len() as u64,
                data: B64.encode(&bytes[off..end]),
            };
            mesh.send(from, &plain_frame(FRAME_IMG_PART, &part));
            return;
        }
        if g.origin == self.id.fingerprint {
            mesh.send(from, &none);
            return;
        }
        match self.next_hop(&g.origin).filter(|h| h != from) {
            Some(hop) => {
                st.img.route(&g.rid, from);
                mesh.send(&hop, fr);
            }
            None => mesh.send(from, &none),
        }
    }

    pub(crate) fn on_img_reply_locked(&self, st: &mut State, fr: &Frame) {
        let Ok(n) = json::unmarshal::<ImgNone>(&fr.b.0) else {
            return;
        };
        if let Some(tx) = st.img.pending.remove(&n.rid) {
            let reply = if fr.t == FRAME_IMG_PART {
                json::unmarshal::<ImgPart>(&fr.b.0)
                    .ok()
                    .and_then(|p| {
                        B64.decode(p.data.as_bytes()).ok().map(|data| Reply::Part {
                            off: p.off,
                            total: p.total,
                            data,
                        })
                    })
                    .unwrap_or(Reply::None)
            } else {
                Reply::None
            };
            let _ = tx.send(reply);
            return;
        }
        if let Some((prev, _)) = st.img.routes.remove(&n.rid)
            && let Some(m) = &self.opts.mesh
        {
            m.send(&prev, fr);
        }
    }
}
