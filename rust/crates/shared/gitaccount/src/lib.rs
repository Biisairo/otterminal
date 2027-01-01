mod error;
mod inject;
mod keys;
mod model;
mod place;
mod render;
mod secret;
mod store;

#[cfg(test)]
mod tests;

pub use error::Error;
pub use inject::inject;
pub use keys::ssh_args;
pub use model::{Access, Account, Book, COLORS, Draft};
pub use place::repository_dir;
pub use secret::SecretKind;
pub use store::{Resolution, SOURCE_DEFAULT, SOURCE_FOLDER, SOURCE_TAB, Store};

const DIR_MODE: u32 = 0o700;
const FILE_MODE: u32 = 0o600;
