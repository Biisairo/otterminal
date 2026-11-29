//! `uninstall` 의 두 단계 (FR-GUI-57). 같은 인자의 미리보기가 성공한 뒤에만 지울 수 있다.

#[derive(Debug, Default)]
pub struct UninstallFlow {
    previewed: Option<Vec<String>>,
}

impl UninstallFlow {
    /// 미리보기(`--dry-run`)가 끝났다.
    pub fn finished(&mut self, dry_args: &[String], code: Option<i32>) {
        self.previewed = (code == Some(0)).then(|| dry_args.to_vec());
    }

    pub fn can_apply(&self, dry_args: &[String]) -> bool {
        self.previewed.as_deref() == Some(dry_args)
    }

    pub fn reset(&mut self) {
        self.previewed = None;
    }
}

#[cfg(test)]
#[path = "tests/flow.rs"]
mod tests;
