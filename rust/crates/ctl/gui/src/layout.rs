use crate::form::ActionId;

pub const LABEL_MIN: f32 = 80.0;
pub const LABEL_SHARE: f32 = 0.38;
pub const FIELD_MIN: f32 = 60.0;

pub fn label_column(widths: &[f32], avail: f32) -> f32 {
    let want = widths.iter().copied().fold(LABEL_MIN, f32::max);
    want.min((avail * LABEL_SHARE).max(LABEL_MIN)).ceil()
}

pub fn reserve(text_w: f32, pad: f32, gap: f32) -> f32 {
    (text_w + pad * 2.0 + gap).ceil()
}

pub fn field_width(avail: f32, reserve: f32) -> f32 {
    (avail - reserve).max(FIELD_MIN)
}

pub fn row_fits(items: &[f32], gap: f32, avail: f32) -> bool {
    let n = items.len() as f32;
    items.iter().sum::<f32>() + gap * (n - 1.0).max(0.0) <= avail
}

pub fn hint_width(min: f32, hint_w: f32, pad: f32, avail: f32) -> f32 {
    (hint_w + pad * 2.0).max(min).min(avail)
}

pub fn label_keys(id: ActionId) -> Vec<&'static str> {
    let mut keys = Vec::new();
    if id.takes_port() || id.takes_home() {
        keys.extend(["label.port", "label.home"]);
    }
    keys.extend(match id {
        ActionId::Start => &["opt.start.mode"][..],
        ActionId::Rollback => &["opt.rollback.file", "opt.rollback.gen"][..],
        ActionId::Backup => &["opt.backup.out"][..],
        ActionId::Restore => &["opt.restore.zip"][..],
        ActionId::Service => &["opt.service.out"][..],
        ActionId::Config => &["opt.config.sub", "opt.config.key", "opt.config.value"][..],
        ActionId::Doctor => &["opt.doctor.bundle"][..],
        ActionId::Verify => &["opt.verify.repo"][..],
        _ => &[][..],
    });
    keys
}

#[cfg(test)]
#[path = "tests/layout.rs"]
mod tests;
