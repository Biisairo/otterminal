mod client;
mod files;
mod identity;
mod limits;
mod login;
mod logins;
mod meter;
mod owned;
mod renew;
mod running;
mod switch;
mod turns;

#[cfg(test)]
mod tests;

pub use client::{Client, LoginApi, Renewed};
pub use login::Login;
pub use logins::{Launch, LoginKind, LoginShape, Logins, SOURCE_ACTIVE};
pub use meter::{Meter, mark_lost};
pub use owned::OwnedShape;
pub use switch::OUTGOING_ADDED;

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;
