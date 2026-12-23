use otter_webserver_domain_todo::Item;

pub(crate) const STILL_MAX: u32 = 3;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum Opened {
    #[default]
    Other,
    Message,
    GoOn,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Next {
    Rest,
    GoOn,
    Stalled,
}

#[derive(Default)]
pub(crate) struct Pace {
    opened: Opened,
    seen: Vec<Item>,
    still: u32,
}

impl Pace {
    pub(crate) fn open(&mut self, by: Opened) {
        self.opened = by;
    }

    pub(crate) fn turn_ended(&mut self, left: Option<Vec<Item>>) -> Next {
        let opened = std::mem::take(&mut self.opened);
        let Some(items) = left else {
            *self = Self::default();
            return Next::Rest;
        };
        let same = self.seen == items;
        self.seen = items;
        match opened {
            Opened::GoOn if same => {
                self.still += 1;
                if self.still == STILL_MAX {
                    return Next::Stalled;
                }
            }
            Opened::Message if same => {}
            _ => self.still = 0,
        }
        if self.still < STILL_MAX {
            Next::GoOn
        } else {
            Next::Rest
        }
    }
}
