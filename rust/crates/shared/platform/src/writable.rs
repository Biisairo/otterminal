use std::path::Path;

#[cfg(unix)]
pub fn is_read_only(path: &Path) -> bool {
    use std::os::unix::ffi::OsStrExt;

    let Ok(c) = std::ffi::CString::new(path.as_os_str().as_bytes()) else {
        return false;
    };
    if unsafe { libc::access(c.as_ptr(), libc::W_OK) } == 0 {
        return false;
    }
    matches!(
        std::io::Error::last_os_error().raw_os_error(),
        Some(libc::EACCES | libc::EPERM | libc::EROFS)
    )
}

#[cfg(not(unix))]
pub fn is_read_only(path: &Path) -> bool {
    std::fs::metadata(path).is_ok_and(|m| m.permissions().readonly())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_and_plain_files_are_not_read_only() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("a");
        assert!(!is_read_only(&f));
        std::fs::write(&f, "x").unwrap();
        assert!(!is_read_only(&f));
    }
}
