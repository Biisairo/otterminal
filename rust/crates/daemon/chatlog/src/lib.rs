use std::collections::{BTreeMap, BTreeSet, HashMap, VecDeque};

use otter_shared_chatimage::ImageRef;
use otter_shared_edge::Identity;
use otter_shared_edgemesh::{parse_key, public_key, sign, verify};
use p2panda_core::{
    Body, Hash, Header, Operation, SeqNum, SigningKey, VerifyingKey, validate_backlink,
    validate_operation,
};
use serde::{Deserialize, Serialize};

pub const ROOM_MAX_OPS: usize = 1000;
pub const ROOM_MAX_BYTES: usize = 4 << 20;
pub const NODE_MAX_BYTES: usize = 64 << 20;
pub const RECENT: usize = 20;
pub const PAGE: usize = 50;
pub const PID_PREFIX: usize = 64;
const CERT_KIND: &str = "chatkey";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cert {
    pub node: String,
    pub nkey: String,
    pub sig: String,
}

fn cert_body(pid: &str, author: &VerifyingKey) -> Vec<u8> {
    let mut b = pid.as_bytes().to_vec();
    b.push(0);
    b.extend_from_slice(author.to_hex().as_bytes());
    b
}

fn bound_to(pid: &str, node: &str) -> bool {
    node.len() >= PID_PREFIX
        && pid.len() > PID_PREFIX
        && pid.as_bytes()[..PID_PREFIX] == node.as_bytes()[..PID_PREFIX]
        && pid.as_bytes()[PID_PREFIX] == b'-'
}

impl Cert {
    pub fn issue(id: &Identity, pid: &str, author: &VerifyingKey) -> Option<Cert> {
        let sig = sign(id, CERT_KIND, &cert_body(pid, author)).ok()?;
        Some(Cert {
            node: id.fingerprint.clone(),
            nkey: public_key(id),
            sig,
        })
    }

    pub fn check(&self, pid: &str, author: &VerifyingKey) -> bool {
        bound_to(pid, &self.node)
            && parse_key(&self.node, &self.nkey)
                .is_some_and(|k| verify(&k, CERT_KIND, &cert_body(pid, author), &self.sig))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct ChatExt {
    pub room: String,
    pub from: String,
    pub at: i64,
    pub call: Vec<String>,
    pub reply: Option<String>,
    pub images: Vec<ImageRef>,
    pub cert: Cert,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Raw {
    pub h: Vec<u8>,
    pub p: Option<Vec<u8>>,
}

impl Raw {
    pub fn size(&self) -> usize {
        self.h.len() + self.p.as_ref().map_or(0, Vec::len)
    }
}

#[derive(Debug, Clone)]
pub struct Entry {
    pub id: String,
    pub author: String,
    pub seq: SeqNum,
    pub ext: ChatExt,
    pub text: String,
    pub raw: Raw,
    header: Header<ChatExt>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fork {
    pub author: String,
    pub from: String,
    pub seq: SeqNum,
    pub first: String,
    pub second: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Reject {
    Malformed,
    Invalid,
    BadCert,
    WrongRoom,
    BelowFloor,
    Fork(Fork),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ingest {
    Added,
    Duplicate,
}

pub fn open(raw: &Raw) -> Result<Entry, Reject> {
    let header = Header::<ChatExt>::decode(&raw.h).map_err(|_| Reject::Malformed)?;
    let op = Operation::from_parts(header, raw.p.as_ref().map(Body::from_bytes));
    validate_operation(&op).map_err(|_| Reject::Invalid)?;
    let text = match &op.body {
        Some(b) => String::from_utf8(b.to_bytes()).map_err(|_| Reject::Malformed)?,
        None => String::new(),
    };
    let author = op.header.verifying_key;
    if !op
        .header
        .extensions
        .cert
        .check(&op.header.extensions.from, &author)
    {
        return Err(Reject::BadCert);
    }
    Ok(Entry {
        id: op.hash.to_hex(),
        author: author.to_hex(),
        seq: op.header.seq_num,
        ext: op.header.extensions.clone(),
        text,
        raw: raw.clone(),
        header: op.header,
    })
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct WriterHead {
    pub room: String,
    pub seq: SeqNum,
    pub hash: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct WriterCarry {
    pub secret: String,
    pub heads: Vec<WriterHead>,
}

pub struct Writer {
    key: SigningKey,
    pid: String,
    cert: Cert,
    heads: BTreeMap<String, (SeqNum, Hash)>,
}

impl Writer {
    pub fn generate(id: &Identity, pid: &str) -> Option<Writer> {
        Self::with_key(id, pid, SigningKey::generate())
    }

    fn with_key(id: &Identity, pid: &str, key: SigningKey) -> Option<Writer> {
        let cert = Cert::issue(id, pid, &key.verifying_key())?;
        Some(Writer {
            key,
            pid: pid.to_string(),
            cert,
            heads: BTreeMap::new(),
        })
    }

    pub fn public(&self) -> VerifyingKey {
        self.key.verifying_key()
    }

    pub fn write(
        &mut self,
        room: &str,
        text: &str,
        call: &[String],
        reply: Option<&str>,
        images: &[ImageRef],
        at: i64,
    ) -> Option<Raw> {
        let ext = ChatExt {
            room: room.to_string(),
            from: self.pid.clone(),
            at,
            call: call.to_vec(),
            reply: reply.map(str::to_string),
            images: images.to_vec(),
            cert: self.cert.clone(),
        };
        let body = (!text.is_empty()).then(|| Body::from_bytes(text.as_bytes()));
        let mut b = Header::<ChatExt>::builder();
        if let Some(body) = &body {
            b = b.body(body);
        }
        if let Some((seq, hash)) = self.heads.get(room) {
            b = b.chain(seq.checked_add(1)?, *hash);
        }
        let header = b.build(&self.key, ext);
        self.heads
            .insert(room.to_string(), (header.seq_num, header.hash()));
        Some(Raw {
            h: header.encode(),
            p: body.map(|b| b.to_bytes()),
        })
    }

    pub fn export(&self) -> WriterCarry {
        WriterCarry {
            secret: hex::encode(self.key.as_bytes()),
            heads: self
                .heads
                .iter()
                .map(|(room, (seq, hash))| WriterHead {
                    room: room.clone(),
                    seq: *seq,
                    hash: hash.to_hex(),
                })
                .collect(),
        }
    }

    pub fn restore(id: &Identity, pid: &str, c: &WriterCarry) -> Option<Writer> {
        let bytes = hex::decode(&c.secret).ok()?;
        let key = SigningKey::try_from(bytes.as_slice()).ok()?;
        let mut w = Self::with_key(id, pid, key)?;
        for h in &c.heads {
            w.heads
                .insert(h.room.clone(), (h.seq, h.hash.parse::<Hash>().ok()?));
        }
        Some(w)
    }
}

#[derive(Default)]
struct Log {
    entries: BTreeMap<SeqNum, Entry>,
    floor: SeqNum,
}

pub struct Replica {
    room: String,
    logs: BTreeMap<String, Log>,
    order: VecDeque<(String, SeqNum)>,
    index: HashMap<String, (String, SeqNum)>,
    count: usize,
    bytes: usize,
    forks: Vec<Fork>,
    forked: BTreeSet<String>,
}

impl Replica {
    pub fn new(room: &str) -> Replica {
        Replica {
            room: room.to_string(),
            logs: BTreeMap::new(),
            order: VecDeque::new(),
            index: HashMap::new(),
            count: 0,
            bytes: 0,
            forks: Vec::new(),
            forked: BTreeSet::new(),
        }
    }

    pub fn room(&self) -> &str {
        &self.room
    }

    pub fn len(&self) -> usize {
        self.count
    }

    pub fn is_empty(&self) -> bool {
        self.count == 0
    }

    pub fn bytes(&self) -> usize {
        self.bytes
    }

    pub fn forked(&self) -> &BTreeSet<String> {
        &self.forked
    }

    pub fn forks(&self) -> &[Fork] {
        &self.forks
    }

    pub fn insert(&mut self, e: Entry) -> Result<Ingest, Reject> {
        if e.ext.room != self.room {
            return Err(Reject::WrongRoom);
        }
        let log = self.logs.entry(e.author.clone()).or_default();
        if e.seq < log.floor {
            return Err(Reject::BelowFloor);
        }
        let fork = |seq, first: &str, second: String| Fork {
            author: e.author.clone(),
            from: e.ext.from.clone(),
            seq,
            first: first.to_string(),
            second,
        };
        let mut found = None;
        if let Some(same) = log.entries.get(&e.seq) {
            if same.id == e.id {
                return Ok(Ingest::Duplicate);
            }
            found = Some(fork(e.seq, &same.id, e.id.clone()));
        }
        if found.is_none()
            && let Some(prev) = e.seq.checked_sub(1).and_then(|s| log.entries.get(&s))
            && validate_backlink(&prev.header, &e.header).is_err()
        {
            let second = e
                .header
                .backlink
                .map_or_else(|| e.id.clone(), |h| h.to_hex());
            found = Some(fork(prev.seq, &prev.id, second));
        }
        if found.is_none()
            && let Some(next) = e.seq.checked_add(1).and_then(|s| log.entries.get(&s))
            && validate_backlink(&e.header, &next.header).is_err()
        {
            let second = next
                .header
                .backlink
                .map_or_else(|| next.id.clone(), |h| h.to_hex());
            found = Some(fork(e.seq, &e.id, second));
        }
        if let Some(f) = found {
            self.forked.insert(f.from.clone());
            self.forks.push(f.clone());
            return Err(Reject::Fork(f));
        }
        self.count += 1;
        self.bytes += e.raw.size();
        self.order.push_back((e.author.clone(), e.seq));
        self.index.insert(e.id.clone(), (e.author.clone(), e.seq));
        log.entries.insert(e.seq, e);
        Ok(Ingest::Added)
    }

    pub fn trim(&mut self, max_ops: usize, max_bytes: usize) -> usize {
        let mut dropped = 0;
        while self.count > max_ops || self.bytes > max_bytes {
            let Some((author, seq)) = self.order.pop_front() else {
                break;
            };
            let Some(log) = self.logs.get_mut(&author) else {
                continue;
            };
            if !log.entries.contains_key(&seq) {
                continue;
            }
            let keep = log.entries.split_off(&(seq + 1));
            for (_, e) in std::mem::replace(&mut log.entries, keep) {
                self.count -= 1;
                self.bytes -= e.raw.size();
                self.index.remove(&e.id);
                dropped += 1;
            }
            log.floor = log.floor.max(seq + 1);
        }
        dropped
    }

    pub fn missing(&self) -> Vec<(String, SeqNum, SeqNum)> {
        let mut gaps = Vec::new();
        for (author, log) in &self.logs {
            let mut expect = log.floor;
            for seq in log.entries.keys() {
                if *seq > expect {
                    gaps.push((author.clone(), expect, seq - 1));
                }
                expect = seq + 1;
            }
        }
        gaps
    }

    pub fn holes(&self) -> Vec<(String, SeqNum, SeqNum)> {
        let mut gaps = Vec::new();
        for (author, log) in &self.logs {
            let mut prev: Option<SeqNum> = None;
            for seq in log.entries.keys() {
                if let Some(p) = prev
                    && *seq > p + 1
                {
                    gaps.push((author.clone(), p + 1, seq - 1));
                }
                prev = Some(*seq);
            }
        }
        gaps
    }

    pub fn heights(&self) -> BTreeMap<String, SeqNum> {
        self.logs
            .iter()
            .filter_map(|(a, l)| l.entries.last_key_value().map(|(s, _)| (a.clone(), *s)))
            .collect()
    }

    pub fn needs(&self, remote: &BTreeMap<String, SeqNum>) -> Vec<Raw> {
        let mut out = Vec::new();
        for (author, log) in &self.logs {
            let after = remote.get(author);
            out.extend(
                log.entries
                    .iter()
                    .filter(|(s, _)| after.is_none_or(|a| *s > a))
                    .map(|(_, e)| e.raw.clone()),
            );
        }
        out
    }

    pub fn range(&self, author: &str, from: SeqNum, to: SeqNum) -> Vec<Raw> {
        if from > to {
            return Vec::new();
        }
        self.logs.get(author).map_or_else(Vec::new, |l| {
            l.entries
                .range(from..=to)
                .map(|(_, e)| e.raw.clone())
                .collect()
        })
    }

    pub fn get(&self, id: &str) -> Option<&Entry> {
        let (author, seq) = self.index.get(id)?;
        self.logs.get(author)?.entries.get(seq)
    }

    fn arrived(&self) -> Vec<&Entry> {
        self.order
            .iter()
            .filter_map(|(a, s)| self.logs.get(a).and_then(|l| l.entries.get(s)))
            .collect()
    }

    pub fn recent(&self, n: usize) -> Vec<&Entry> {
        let all = self.arrived();
        let start = all.len().saturating_sub(n);
        all[start..].to_vec()
    }

    pub fn page(&self, before: Option<&str>, from: &[String], limit: usize) -> Vec<&Entry> {
        let all = self.arrived();
        let end = before
            .and_then(|id| all.iter().position(|e| e.id == id))
            .unwrap_or(all.len());
        let picked: Vec<&Entry> = all[..end]
            .iter()
            .filter(|e| from.is_empty() || from.contains(&e.ext.from))
            .copied()
            .collect();
        let start = picked.len().saturating_sub(limit);
        picked[start..].to_vec()
    }

    pub fn raws(&self) -> Vec<Raw> {
        self.arrived().into_iter().map(|e| e.raw.clone()).collect()
    }
}

pub fn trim_node(reps: &mut HashMap<String, Replica>, max: usize) -> usize {
    let mut dropped = 0;
    loop {
        let total: usize = reps.values().map(Replica::bytes).sum();
        if total <= max {
            return dropped;
        }
        let Some(big) = reps.values_mut().max_by_key(|r| r.bytes()) else {
            return dropped;
        };
        let target = big.bytes().saturating_sub(total - max);
        let n = big.trim(usize::MAX, target);
        if n == 0 {
            return dropped;
        }
        dropped += n;
    }
}

#[cfg(test)]
mod tests;
