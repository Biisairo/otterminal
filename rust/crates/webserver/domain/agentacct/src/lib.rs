mod files;
mod identity;
mod logins;
mod owned;
mod running;

#[cfg(test)]
mod tests;

pub use logins::{Launch, LoginKind, LoginShape, Logins, SOURCE_ACTIVE};
pub use owned::{LOGIN_DIR_PREFIX, OwnedShape};

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;
