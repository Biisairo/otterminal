mod files;
mod identity;
mod logins;
mod owned;
mod running;
mod switch;

#[cfg(test)]
mod tests;

pub use logins::{Launch, LoginKind, LoginShape, Logins, SOURCE_ACTIVE};
pub use owned::OwnedShape;
pub use switch::OUTGOING_ADDED;

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;
