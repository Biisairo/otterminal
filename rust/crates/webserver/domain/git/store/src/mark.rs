//! 관측값의 짧은 지문.

use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::Path;

use otter_webserver_domain_git_query::Status;

use crate::store::Observation;

const WORKTREE_STAMP_MAX: usize = 256;

/// 관측의 지문이다 — signature 값과 status JSON(Go `json.Encoder`, 끝 개행 포함), 바뀐 파일의 시각과 크기의
/// FNV-1a 64 를 36진수로 쓴다.
pub fn mark(o: &Observation) -> String {
    let mut h: u64 = 0xcbf2_9ce4_8422_2325;
    let mut write = |b: &[u8]| {
        for &c in b {
            h ^= u64::from(c);
            h = h.wrapping_mul(0x0000_0100_0000_01b3);
        }
    };
    write(o.signature.value.as_bytes());
    write(b"|");
    if let Ok(j) = otter_gocompat::json::Encoder::new().encode(&o.status) {
        write(&j);
    }
    if o.worktree != 0 {
        write(b"|");
        write(&o.worktree.to_be_bytes());
    }
    base36(h)
}

pub(crate) fn worktree_stamp(repo: &str, st: &Status) -> u64 {
    let mut h = DefaultHasher::new();
    let mut seen = false;
    let dirty = [&st.changes, &st.conflicts, &st.untracked];
    for e in dirty.into_iter().flatten().take(WORKTREE_STAMP_MAX) {
        let Ok(meta) = std::fs::symlink_metadata(Path::new(repo).join(&e.path)) else {
            continue;
        };
        seen = true;
        (&e.path, meta.len(), meta.modified().ok()).hash(&mut h);
    }
    if seen { h.finish().max(1) } else { 0 }
}

/// Go `strconv.FormatUint(n, 36)`.
fn base36(mut n: u64) -> String {
    const DIGITS: &[u8; 36] = b"0123456789abcdefghijklmnopqrstuvwxyz";
    if n == 0 {
        return "0".into();
    }
    let mut out = Vec::new();
    while n > 0 {
        out.push(DIGITS[(n % 36) as usize]);
        n /= 36;
    }
    out.reverse();
    String::from_utf8(out).unwrap_or_default()
}
