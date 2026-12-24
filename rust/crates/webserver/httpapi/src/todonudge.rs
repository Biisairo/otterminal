pub(crate) const NUDGE_AFTER: u32 = 10;

const EVENT_PROMPT: &str = "UserPromptSubmit";
const EVENT_TOOL: &str = "PostToolUse";

#[derive(Debug, Default)]
pub(crate) struct Nudge {
    used: u32,
    settled: bool,
}

impl Nudge {
    pub(crate) fn heard(&mut self, event: &str, has_left: bool) -> Option<u32> {
        match event {
            EVENT_PROMPT => *self = Self::default(),
            EVENT_TOOL => {
                self.used += 1;
                self.settled |= has_left;
                if !self.settled && self.used >= NUDGE_AFTER {
                    self.settled = true;
                    return Some(self.used);
                }
            }
            _ => {}
        }
        None
    }
}
