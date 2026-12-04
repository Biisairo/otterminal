use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::SystemTime;

use base64::Engine;
use base64::engine::general_purpose::STANDARD as B64;
use otter_gocompat::json::{self, RawMessage};
use otter_shared_chatimage as ci;
use otter_shared_chatwire as chatwire;
use serde::{Deserialize, Serialize};

use super::{ChatConn, ChatMcp, ToolResult, raw_text, tool_error, tool_text};
use crate::budgets::{CHAT_IMAGE_KEEP, CHAT_IMAGE_WAIT};

const IMAGE_DIR: &str = "otter-chat-images-";
#[cfg(unix)]
const PRIVATE_DIR_MODE: u32 = 0o700;

#[derive(Serialize)]
pub(super) struct ReadImage {
    id: String,
    node: String,
    mime: String,
    size: u64,
    w: u32,
    h: u32,
}

impl From<&ci::ImageRef> for ReadImage {
    fn from(r: &ci::ImageRef) -> Self {
        Self {
            id: r.id.clone(),
            node: r.node.clone(),
            mime: r.mime.clone(),
            size: r.size,
            w: r.w,
            h: r.h,
        }
    }
}

#[derive(Serialize)]
struct ImageFile {
    path: String,
    mime: String,
    size: u64,
    w: u32,
    h: u32,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct ImageArgs {
    node: String,
    id: String,
}

#[derive(Deserialize, Default)]
#[serde(default)]
struct SendImages {
    room: String,
    text: String,
    call: Option<Vec<String>>,
    images: Vec<String>,
    reply_to: String,
}

fn old(m: &std::fs::Metadata, now: SystemTime) -> bool {
    m.modified()
        .ok()
        .and_then(|t| now.duration_since(t).ok())
        .is_some_and(|age| age > CHAT_IMAGE_KEEP)
}

fn sweep(root: &Path, mine: &Path) {
    let now = SystemTime::now();
    if let Ok(rd) = std::fs::read_dir(mine) {
        for e in rd.flatten() {
            if e.metadata().is_ok_and(|m| m.is_file() && old(&m, now)) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let Ok(rd) = std::fs::read_dir(root) else {
        return;
    };
    for e in rd.flatten() {
        let ours = e.file_name().to_string_lossy().starts_with(IMAGE_DIR);
        let stale = e
            .metadata()
            .is_ok_and(|m| m.is_dir() && !m.file_type().is_symlink() && old(&m, now));
        if ours && stale && e.path() != mine {
            let _ = std::fs::remove_dir_all(e.path());
        }
    }
}

#[cfg(unix)]
fn ident(p: &Path) -> Option<(u64, u64)> {
    use std::os::unix::fs::MetadataExt;
    std::fs::symlink_metadata(p)
        .ok()
        .filter(|m| {
            m.is_dir() && !m.file_type().is_symlink() && m.mode() & 0o777 == PRIVATE_DIR_MODE
        })
        .map(|m| (m.dev(), m.ino()))
}

#[cfg(not(unix))]
fn ident(p: &Path) -> Option<(u64, u64)> {
    std::fs::symlink_metadata(p)
        .ok()
        .filter(|m| m.is_dir() && !m.file_type().is_symlink())
        .map(|_| (0, 0))
}

fn new_dir() -> Result<(PathBuf, (u64, u64)), String> {
    let mut b = tempfile::Builder::new();
    b.prefix(IMAGE_DIR);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        b.permissions(std::fs::Permissions::from_mode(PRIVATE_DIR_MODE));
    }
    let dir = b
        .tempdir()
        .map(tempfile::TempDir::keep)
        .map_err(|e| e.to_string())?;
    let id = ident(&dir).ok_or_else(|| "image dir".to_owned())?;
    Ok((dir, id))
}

fn image_dir() -> Result<PathBuf, String> {
    static DIR: Mutex<Option<(PathBuf, (u64, u64))>> = Mutex::new(None);
    let mut g = DIR.lock().unwrap_or_else(|e| e.into_inner());
    let live = g.as_ref().filter(|(d, id)| ident(d) == Some(*id)).cloned();
    let (dir, id) = match live {
        Some(v) => v,
        None => new_dir()?,
    };
    if let Ok(f) = std::fs::File::open(&dir) {
        let _ = f.set_modified(SystemTime::now());
    }
    *g = Some((dir.clone(), id));
    Ok(dir)
}

fn write_new(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let _ = std::fs::remove_file(path);
    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)?
        .write_all(bytes)
}

fn read_image(path: &str) -> Result<Vec<u8>, ToolResult> {
    let meta = std::fs::metadata(path)
        .map_err(|e| tool_error(chatwire::CODE_BAD_REQUEST, &format!("{path}: {e}")))?;
    if meta.len() > ci::MAX_BYTES as u64 {
        return Err(tool_error(ci::CODE_TOO_LARGE, path));
    }
    let b = std::fs::read(path)
        .map_err(|e| tool_error(chatwire::CODE_BAD_REQUEST, &format!("{path}: {e}")))?;
    ci::probe(&b).map_err(|e| tool_error(e.code(), path))?;
    Ok(b)
}

fn put(cc: &ChatConn, room: &str, b: &[u8]) -> Result<String, ToolResult> {
    let chunks: Vec<&[u8]> = b.chunks(ci::CHUNK).collect();
    let mut up = String::new();
    for (i, c) in chunks.iter().enumerate() {
        let last = i + 1 == chunks.len();
        let a = chatwire::ImagePutArgs {
            room: room.to_owned(),
            up: up.clone(),
            data: B64.encode(c),
            last,
            thumb: String::new(),
        };
        let res: chatwire::ImagePutResult = call(cc, chatwire::OP_IMAGE_PUT, &a)?;
        if last {
            return res
                .image
                .map(|r| r.id)
                .ok_or_else(|| tool_error(ci::CODE_BAD, "no image"));
        }
        up = res.up;
    }
    Err(tool_error(ci::CODE_BAD, "empty image"))
}

fn call<A: Serialize, T: for<'de> Deserialize<'de>>(
    cc: &ChatConn,
    op: &str,
    args: &A,
) -> Result<T, ToolResult> {
    let raw =
        json::marshal(args).map_err(|e| tool_error(chatwire::CODE_BAD_REQUEST, &e.to_string()))?;
    let f = cc
        .call_within(op, RawMessage(raw), CHAT_IMAGE_WAIT)
        .map_err(|e| tool_error(chatwire::CODE_DAEMON_UNAVAILABLE, &e))?;
    if let Some(e) = f.error {
        return Err(tool_error(&e.code, &e.message));
    }
    json::unmarshal(&f.result.0).map_err(|e| tool_error(ci::CODE_BAD, &e.to_string()))
}

fn fetch(cc: &ChatConn, node: &str, id: &str) -> Result<(ci::ImageRef, Vec<u8>), ToolResult> {
    let mut out: Vec<u8> = Vec::new();
    loop {
        let a = chatwire::ImageGetArgs {
            node: node.to_owned(),
            id: id.to_owned(),
            off: out.len() as u64,
        };
        let res: chatwire::ImageGetResult = call(cc, chatwire::OP_IMAGE_GET, &a)?;
        let data = B64
            .decode(res.data.as_bytes())
            .map_err(|e| tool_error(ci::CODE_BAD, &e.to_string()))?;
        if res.off != out.len() as u64 || data.is_empty() || res.total > ci::MAX_BYTES as u64 {
            return Err(tool_error(ci::CODE_BAD, "bad part"));
        }
        out.extend_from_slice(&data);
        if out.len() as u64 >= res.total {
            let ok = out.len() as u64 == res.total
                && ci::MIMES.contains(&res.image.mime.as_str())
                && ci::sha256_hex(&out) == res.image.sha256;
            if !ok {
                return Err(tool_error(ci::CODE_BAD, "digest mismatch"));
            }
            return Ok((res.image, out));
        }
    }
}

impl ChatMcp {
    pub(super) fn image_tool(self: &Arc<Self>, args: &RawMessage) -> ToolResult {
        let a = json::unmarshal::<ImageArgs>(&args.0).unwrap_or_default();
        if !ci::valid_id(&a.id) {
            return tool_error(ci::CODE_GONE, &a.id);
        }
        let cc = match self.connected() {
            Ok(cc) => cc,
            Err(e) => return tool_error(chatwire::CODE_DAEMON_UNAVAILABLE, &e),
        };
        let (r, bytes) = match fetch(&cc, &a.node, &a.id) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let dir = match image_dir() {
            Ok(d) => d,
            Err(e) => return tool_error(chatwire::CODE_BAD_REQUEST, &e),
        };
        sweep(&std::env::temp_dir(), &dir);
        let path = dir.join(format!("{}.{}", a.id, ci::ext(&r.mime)));
        if let Err(e) = write_new(&path, &bytes) {
            return tool_error(chatwire::CODE_BAD_REQUEST, &e.to_string());
        }
        tool_text(&ImageFile {
            path: path.to_string_lossy().into_owned(),
            mime: r.mime,
            size: bytes.len() as u64,
            w: r.w,
            h: r.h,
        })
    }

    pub(super) fn send_images(self: &Arc<Self>, args: &RawMessage) -> Option<ToolResult> {
        let a = json::unmarshal::<SendImages>(&args.0).unwrap_or_default();
        if a.images.is_empty() {
            return None;
        }
        if a.images.len() > ci::MAX_IMAGES {
            return Some(tool_error(
                chatwire::CODE_BAD_REQUEST,
                &format!("images: {} 개까지", ci::MAX_IMAGES),
            ));
        }
        let mut files = Vec::with_capacity(a.images.len());
        for p in &a.images {
            match read_image(p) {
                Ok(b) => files.push(b),
                Err(e) => return Some(e),
            }
        }
        let cc = match self.connected() {
            Ok(cc) => cc,
            Err(e) => return Some(tool_error(chatwire::CODE_DAEMON_UNAVAILABLE, &e)),
        };
        let mut ids = Vec::with_capacity(files.len());
        for b in &files {
            match put(&cc, &a.room, b) {
                Ok(id) => ids.push(id),
                Err(e) => return Some(e),
            }
        }
        let send = chatwire::SendArgs {
            room: a.room,
            text: a.text,
            call: a.call.filter(|c| !c.is_empty()),
            images: Some(ids),
            reply: a.reply_to,
        };
        let res: Result<RawMessage, ToolResult> = json::marshal(&send)
            .map_err(|e| tool_error(chatwire::CODE_BAD_REQUEST, &e.to_string()))
            .and_then(|raw| {
                cc.call(chatwire::OP_SEND, RawMessage(raw))
                    .map_err(|e| tool_error(chatwire::CODE_DAEMON_UNAVAILABLE, &e))
            })
            .and_then(|f| match f.error {
                Some(e) => Err(tool_error(&e.code, &e.message)),
                None => Ok(f.result),
            });
        Some(match res {
            Ok(raw) => raw_text(&raw),
            Err(e) => e,
        })
    }
}
