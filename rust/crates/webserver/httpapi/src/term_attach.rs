use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use http::StatusCode;
use otter_gocompat::filepath;
use otter_shared_agentadapter as agentadapter;
use otter_shared_httpresp::Response;
use otter_shared_otterlog::{infof, warnf};
use otter_webserver_action::{self as action, Answer};
use otter_webserver_apierr as apierr;
use sha2::{Digest, Sha256};

use crate::Server;
use crate::files_transfer::{UploadResp, status_of};
use crate::fs::FsError;
use crate::fs_transfer::fs_upload_target;
use crate::httperr::{http_err, write_json};
use crate::multipart::Form;
use crate::req::Req;
use crate::tools_api::off_thread;

pub(crate) const ATTACH_KEEP: Duration = Duration::from_secs(7 * 24 * 60 * 60);
const ATTACH_DIR: &str = "otterminal-attach-";
const INSTANCE_CHARS: usize = 12;
const BATCH_MAX: usize = 32;
const STEM_MAX: usize = 60;
const EXT_MAX: usize = 16;
const NAME_MARKS: &str = ".-_";
const NAME_EMPTY: &str = "file";
#[cfg(unix)]
const PRIVATE_DIR_PERM: u32 = 0o700;
const PRIVATE_FILE_PERM: u32 = 0o600;

pub(crate) struct TermAttach {
    root: PathBuf,
}

impl TermAttach {
    pub(crate) fn new(base: &Path, data_dir: &Path) -> Self {
        let base = base.to_string_lossy();
        let base = filepath::eval_symlinks(&base).unwrap_or_else(|_| base.into_owned());
        let sum = hex::encode(Sha256::digest(data_dir.to_string_lossy().as_bytes()));
        Self {
            root: Path::new(&base).join(format!("{ATTACH_DIR}{}", &sum[..INSTANCE_CHARS])),
        }
    }

    pub(crate) fn root(&self) -> &Path {
        &self.root
    }

    fn batch_dir(&self, tool: &str, batch: &str) -> std::io::Result<PathBuf> {
        let tool_dir = self.root.join(tool);
        let dir = tool_dir.join(batch);
        for d in [&self.root, &tool_dir, &dir] {
            make_private(d)?;
        }
        Ok(dir)
    }

    fn tool_dirs(&self) -> Vec<PathBuf> {
        if is_private(&self.root) {
            sub_dirs(&self.root)
        } else {
            Vec::new()
        }
    }

    pub(crate) fn drop_dead(&self, live: impl Fn(&str) -> bool) {
        for dir in self.tool_dirs() {
            let tool = dir.file_name().unwrap_or_default().to_string_lossy();
            if !live(&tool) {
                remove(&dir, "탭 사라짐");
            }
        }
    }

    pub(crate) fn expire(&self, now: SystemTime) -> Option<Duration> {
        let mut due = None;
        for dir in self.tool_dirs().iter().flat_map(|d| sub_dirs(d)) {
            let Ok(made) = std::fs::symlink_metadata(&dir).and_then(|m| m.modified()) else {
                continue;
            };
            let age = now.duration_since(made).unwrap_or_default();
            if age >= ATTACH_KEEP {
                remove(&dir, "기한 지남");
                continue;
            }
            let left = ATTACH_KEEP - age;
            due = Some(due.map_or(left, |d: Duration| d.min(left)));
        }
        due
    }
}

pub(crate) fn temp_base() -> PathBuf {
    if cfg!(windows) {
        std::env::temp_dir()
    } else {
        PathBuf::from("/tmp")
    }
}

fn remove(dir: &Path, why: &str) {
    match std::fs::remove_dir_all(dir) {
        Ok(()) => infof!(None, "[attach] 지웠다 dir={} why={why}", dir.display()),
        Err(e) => warnf!(None, "[attach] 지우지 못했다 dir={}: {e}", dir.display()),
    }
}

fn sub_dirs(dir: &Path) -> Vec<PathBuf> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .map(|e| e.path())
        .collect()
}

fn make_private(dir: &Path) -> std::io::Result<()> {
    #[cfg_attr(not(unix), allow(unused_mut))]
    let mut b = std::fs::DirBuilder::new();
    #[cfg(unix)]
    std::os::unix::fs::DirBuilderExt::mode(&mut b, PRIVATE_DIR_PERM);
    match b.create(dir) {
        Err(e) if e.kind() != std::io::ErrorKind::AlreadyExists => Err(e),
        _ if is_private(dir) => Ok(()),
        _ => Err(std::io::ErrorKind::PermissionDenied.into()),
    }
}

#[cfg(unix)]
fn is_private(dir: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    std::fs::symlink_metadata(dir).is_ok_and(|m| {
        m.is_dir()
            && m.uid() == nix::unistd::geteuid().as_raw()
            && m.mode() & 0o777 == PRIVATE_DIR_PERM
    })
}

#[cfg(not(unix))]
fn is_private(dir: &Path) -> bool {
    std::fs::symlink_metadata(dir).is_ok_and(|m| m.is_dir())
}

pub(crate) fn safe_name(name: &str) -> String {
    let safe: String = name
        .trim_start_matches('.')
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || NAME_MARKS.contains(c) {
                c
            } else {
                '_'
            }
        })
        .collect();
    let (stem, ext) = split_ext(safe.trim_end_matches('.'));
    let stem: String = stem.chars().take(STEM_MAX).collect();
    let ext: String = ext.chars().take(EXT_MAX).collect();
    match (stem.is_empty(), ext.is_empty()) {
        (true, _) => NAME_EMPTY.to_owned(),
        (false, true) => stem,
        (false, false) => format!("{stem}.{ext}"),
    }
}

fn split_ext(name: &str) -> (&str, &str) {
    name.rsplit_once('.').unwrap_or((name, ""))
}

fn free_path(dir: &Path, name: &str) -> PathBuf {
    let (stem, ext) = split_ext(name);
    let dot = if ext.is_empty() { "" } else { "." };
    let mut path = dir.join(name);
    let mut n = 1u64;
    while std::fs::symlink_metadata(&path).is_ok() {
        path = dir.join(format!("{stem}-{n}{dot}{ext}"));
        n += 1;
    }
    path
}

pub(crate) fn insert_text(batch: &Path, placed: &str) -> String {
    let top = Path::new(placed)
        .strip_prefix(batch)
        .ok()
        .and_then(|p| p.components().next())
        .map_or_else(|| PathBuf::from(placed), |c| batch.join(c));
    let top = top.to_string_lossy();
    if top.contains(char::is_whitespace) {
        format!("\"{top}\"")
    } else {
        top.into_owned()
    }
}

pub(crate) fn attach_answer(shows_agent: bool) -> Answer {
    if shows_agent {
        action::allow()
    } else {
        action::deny(409, apierr::CODE_UPLOAD_NO_AGENT, None)
    }
}

fn pick(dir: &str, name: &str, form: &Form) -> Result<String, FsError> {
    let rel = form.value("relPath");
    if let Some((top, inside)) = rel.split_once('/') {
        return fs_upload_target(dir, dir, &format!("{}/{inside}", safe_name(top)), name);
    }
    let name = if rel.is_empty() { name } else { &rel };
    let path = free_path(Path::new(dir), &safe_name(name));
    Ok(path.to_string_lossy().into_owned())
}

impl Server {
    pub(crate) async fn attach_answer_of(&self, tool: &str) -> Answer {
        let (Some(srv), false) = (self.arc(), tool.is_empty()) else {
            return attach_answer(false);
        };
        let tool = tool.to_owned();
        let shown = off_thread(move || srv.foreground_of(&tool)).await;
        attach_answer(shown.is_some_and(|name| agentadapter::get(&name).is_ok()))
    }

    pub(crate) async fn upload_attached(&self, r: &Req, tool: &str, batch: &str) -> Response {
        if batch.len() > BATCH_MAX || !batch.bytes().all(|c| c.is_ascii_alphanumeric()) {
            return http_err(
                "invalid attach",
                StatusCode::BAD_REQUEST,
                apierr::CODE_BAD_REQUEST,
            );
        }
        let a = self.attach_answer_of(tool).await;
        if !a.ok {
            return http_err(&a.why, status_of(a.status), &a.why);
        }
        let dir = match self.attach.batch_dir(tool, batch) {
            Ok(d) => d,
            Err(e) => {
                warnf!(
                    None,
                    "[attach] 첨부 폴더를 쓸 수 없다 dir={}: {e}",
                    self.attach.root().display()
                );
                return if e.kind() == std::io::ErrorKind::PermissionDenied {
                    http_err(
                        "attach folder refused",
                        StatusCode::FORBIDDEN,
                        apierr::CODE_FORBIDDEN,
                    )
                } else {
                    http_err(
                        "cannot create attach folder",
                        StatusCode::INTERNAL_SERVER_ERROR,
                        apierr::CODE_INTERNAL,
                    )
                };
            }
        };
        self.kick_tool_prune();
        let into = dir.to_string_lossy();
        let fail = crate::files::Fail::Text;
        match self
            .upload_into(r, &into, &pick, PRIVATE_FILE_PERM, fail)
            .await
        {
            Ok((out, size)) => write_json(&UploadResp {
                name: filepath::base(&out),
                insert: insert_text(&dir, &out),
                path: out,
                size,
            }),
            Err(res) => res,
        }
    }
}
