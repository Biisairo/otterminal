use std::fmt;
use std::io;

#[derive(Debug)]
pub enum Error {
    Invalid(String),
    NotFound,
    KeyLocked,
    Failed(String),
}

impl Error {
    pub(crate) fn invalid(reason: &str) -> Self {
        Error::Invalid(reason.to_owned())
    }
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Error::Invalid(reason) => f.write_str(reason),
            Error::NotFound => f.write_str("그 git 계정이 없습니다"),
            Error::KeyLocked => f.write_str("암호가 걸린 SSH 키는 쓸 수 없습니다"),
            Error::Failed(reason) => f.write_str(reason),
        }
    }
}

impl std::error::Error for Error {}

impl From<io::Error> for Error {
    fn from(e: io::Error) -> Self {
        Error::Failed(e.to_string())
    }
}
