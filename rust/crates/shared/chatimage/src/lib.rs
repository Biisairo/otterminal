use otter_gocompat::json;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub const MAX_BYTES: usize = 10 << 20;
pub const MAX_IMAGES: usize = 4;
pub const MAX_THUMB: usize = 8 << 10;
pub const CHUNK: usize = 512 << 10;
pub const ID_LEN: usize = 32;

pub const MIME_PNG: &str = "image/png";
pub const MIME_JPEG: &str = "image/jpeg";
pub const MIME_WEBP: &str = "image/webp";
pub const MIME_GIF: &str = "image/gif";
pub const MIMES: [&str; 4] = [MIME_PNG, MIME_JPEG, MIME_WEBP, MIME_GIF];

pub const CODE_UNSUPPORTED: &str = "unsupported_image";
pub const CODE_TOO_LARGE: &str = "image_too_large";
pub const CODE_GONE: &str = "image_gone";
pub const CODE_BAD: &str = "image_bad";
pub const CODE_TIMEOUT: &str = "image_timeout";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImageError {
    Unsupported,
    TooLarge,
}

impl ImageError {
    pub fn code(self) -> &'static str {
        match self {
            ImageError::Unsupported => CODE_UNSUPPORTED,
            ImageError::TooLarge => CODE_TOO_LARGE,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Probe {
    pub mime: &'static str,
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default, rename = "chatimage.ImageRef")]
pub struct ImageRef {
    pub id: String,
    pub node: String,
    pub mime: String,
    pub size: u64,
    pub w: u32,
    pub h: u32,
    pub sha256: String,
    #[serde(skip_serializing_if = "json::is_empty")]
    pub thumb: String,
}

mod probe;

pub use probe::probe;

pub fn sha256_hex(b: &[u8]) -> String {
    hex::encode(Sha256::digest(b))
}

pub fn ext(mime: &str) -> &'static str {
    match mime {
        MIME_PNG => "png",
        MIME_JPEG => "jpg",
        MIME_WEBP => "webp",
        MIME_GIF => "gif",
        _ => "bin",
    }
}

const THUMB_PREFIXES: [&str; 4] = [
    "data:image/png;base64,",
    "data:image/jpeg;base64,",
    "data:image/webp;base64,",
    "data:image/gif;base64,",
];

pub fn valid_thumb(t: &str) -> bool {
    t.is_empty()
        || t.len() <= MAX_THUMB
            && THUMB_PREFIXES.iter().any(|p| {
                t.strip_prefix(p).is_some_and(|rest| {
                    rest.bytes()
                        .all(|c| c.is_ascii_alphanumeric() || c == b'+' || c == b'/' || c == b'=')
                })
            })
}

fn hex_of_len(s: &str, n: usize) -> bool {
    s.len() == n
        && s.bytes()
            .all(|c| c.is_ascii_digit() || (b'a'..=b'f').contains(&c))
}

pub fn valid_id(s: &str) -> bool {
    hex_of_len(s, ID_LEN)
}

pub fn make_ref(id: &str, node: &str, b: &[u8], thumb: &str) -> Result<ImageRef, ImageError> {
    let p = probe(b)?;
    Ok(ImageRef {
        id: id.into(),
        node: node.into(),
        mime: p.mime.into(),
        size: b.len() as u64,
        w: p.w,
        h: p.h,
        sha256: sha256_hex(b),
        thumb: if valid_thumb(thumb) {
            thumb.into()
        } else {
            String::new()
        },
    })
}

pub fn valid_ref(r: &ImageRef, node: &str) -> bool {
    valid_id(&r.id)
        && r.node == node
        && MIMES.contains(&r.mime.as_str())
        && r.size > 0
        && r.size <= MAX_BYTES as u64
        && r.w > 0
        && r.h > 0
        && hex_of_len(&r.sha256, 64)
        && valid_thumb(&r.thumb)
}

pub fn valid_refs(rs: &[ImageRef], node: &str) -> bool {
    rs.len() <= MAX_IMAGES
        && rs.iter().all(|r| valid_ref(r, node))
        && rs
            .iter()
            .enumerate()
            .all(|(i, r)| rs[..i].iter().all(|o| o.id != r.id))
}

#[cfg(test)]
mod tests;
