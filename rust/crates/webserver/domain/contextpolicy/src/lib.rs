//! 맥락 등급과 정책 (ORCHESTRATION_V2_SRS 묶음 C).

pub const LEVEL_OK: &str = "ok";
pub const LEVEL_WARN: &str = "warn";
pub const LEVEL_CRITICAL: &str = "critical";

/// 정책 기본 창.
pub const DEFAULT_WINDOW_TOKENS: f64 = 200_000.0;

/// 바이트에서 토큰을 어림하고 등급을 매기는 정책. 0 이하인 값은 기본값을 쓴다.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct ContextPolicy {
    pub bytes_per_token: f64,
    pub limit_tokens: f64,
    pub warn_ratio: f64,
    pub critical_ratio: f64,
}

impl ContextPolicy {
    pub fn default_policy() -> Self {
        Self {
            bytes_per_token: 3.6,
            limit_tokens: DEFAULT_WINDOW_TOKENS,
            warn_ratio: 0.70,
            critical_ratio: 0.85,
        }
    }

    fn with_defaults(mut self) -> Self {
        let d = Self::default_policy();
        if self.bytes_per_token <= 0.0 {
            self.bytes_per_token = d.bytes_per_token;
        }
        if self.limit_tokens <= 0.0 {
            self.limit_tokens = d.limit_tokens;
        }
        if self.warn_ratio <= 0.0 {
            self.warn_ratio = d.warn_ratio;
        }
        if self.critical_ratio <= 0.0 {
            self.critical_ratio = d.critical_ratio;
        }
        if self.critical_ratio < self.warn_ratio {
            std::mem::swap(&mut self.warn_ratio, &mut self.critical_ratio);
        }
        self
    }

    pub fn ratio(self, bytes: i64) -> f64 {
        let p = self.with_defaults();
        (bytes as f64 / p.bytes_per_token) / p.limit_tokens
    }

    pub fn estimate_tokens(self, bytes: i64) -> f64 {
        bytes as f64 / self.with_defaults().bytes_per_token
    }

    /// 압축이 한 번이라도 있었으면 critical 이다 — 정보는 이미 유실됐다 (FR-CBG-1).
    pub fn grade(self, ratio: f64, compact_count: i64) -> &'static str {
        if compact_count > 0 {
            return LEVEL_CRITICAL;
        }
        let d = self.with_defaults();
        if ratio >= d.critical_ratio {
            LEVEL_CRITICAL
        } else if ratio >= d.warn_ratio {
            LEVEL_WARN
        } else {
            LEVEL_OK
        }
    }

    pub fn level(self, bytes: i64, compact_count: i64) -> &'static str {
        self.grade(self.ratio(bytes), compact_count)
    }
}
