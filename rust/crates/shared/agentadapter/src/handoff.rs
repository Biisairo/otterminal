use std::io;
use std::path::{Path, PathBuf};

use otter_shared_platform::write_file_if_changed;

use crate::Adapter;
use crate::install::{InstallSpec, mkdir_all};

pub const NO_SKILL_FLAG: &str = "--no-skill";
pub(crate) const SKILLS_DIR: &str = "codex-skills";
pub(crate) const SKILL: &str = "otterminal-migration";
const COMMAND: &str = "/otterminal:migration";
const SKILL_NAME: &str = "otterminal:migration";
const SKILL_FILE: &str = "SKILL.md";
const FENCE: &str = "---\n";
const DESCRIPTION: &str = "description: ";
const DEFAULT_AGENT: &str = "`claude`";
const ARGUMENTS: &str = "`$ARGUMENTS`";
const SKILL_ARGUMENTS: &str = "사용자가 스킬 이름과 함께 적은 글";
const PLAIN_WORDS: &[(&str, &str)] = &[
    ("AskUserQuestion 대신", "터미널에서 묻는 대신"),
    ("Read 로 열어", "이미지를 여는 도구로 열어"),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Handoff {
    Plugin,
    Skill,
    Extension,
}

impl Adapter {
    pub fn handoff_doc(&self, hooks_dir: &Path) -> PathBuf {
        match self.handoff {
            Handoff::Skill => hooks_dir.join(SKILLS_DIR).join(SKILL).join(SKILL_FILE),
            Handoff::Plugin | Handoff::Extension => {
                hooks_dir.join(format!("{}-migration.md", self.id))
            }
        }
    }

    pub fn plain_words(&self, text: &str) -> String {
        if self.handoff == Handoff::Plugin {
            return text.to_owned();
        }
        PLAIN_WORDS
            .iter()
            .fold(text.to_owned(), |t, (from, to)| t.replace(from, to))
    }

    pub fn localize(&self, text: &str, hooks_dir: &Path, has_skill: bool) -> String {
        let doc = self.handoff_doc(hooks_dir);
        let way = match self.handoff {
            Handoff::Plugin => return text.to_owned(),
            Handoff::Skill if has_skill => format!("${SKILL_NAME}"),
            Handoff::Skill => doc.display().to_string(),
            Handoff::Extension => format!("{COMMAND}(절차 문서: {})", doc.display()),
        };
        self.plain_words(text).replace(COMMAND, &way)
    }

    pub(crate) fn install_handoff(&self, s: &InstallSpec) -> io::Result<()> {
        if s.handoff.is_empty() {
            return Ok(());
        }
        let (head, body) = split_head(&s.handoff);
        let body = body.replace(DEFAULT_AGENT, &format!("`{}`", self.id));
        let text = if self.handoff == Handoff::Skill {
            let description = head
                .lines()
                .find(|l| l.starts_with(DESCRIPTION))
                .unwrap_or(DESCRIPTION);
            format!(
                "{FENCE}name: {SKILL_NAME}\n{description}\n{FENCE}{}",
                body.replace(ARGUMENTS, SKILL_ARGUMENTS)
            )
        } else {
            body
        };
        let path = self.handoff_doc(&s.dir);
        if let Some(dir) = path.parent() {
            mkdir_all(dir)?;
        }
        write_file_if_changed(&path, text.as_bytes(), 0o644)
    }
}

fn split_head(doc: &str) -> (&str, &str) {
    doc.strip_prefix(FENCE)
        .and_then(|rest| rest.split_once(FENCE))
        .unwrap_or(("", doc))
}
