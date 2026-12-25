use std::path::Path;

use crate::relaunch::{relaunch_command, relaunch_ready};

#[test]
fn command_starts_the_same_home_detached_from_this_tool() {
    let cmd = relaunch_command(Path::new("/opt/otterminal"), "/h o");
    assert_eq!(cmd.get_program(), "/opt/otterminal");
    let args: Vec<_> = cmd.get_args().collect();
    assert_eq!(args, ["start", "--home", "/h o"]);
    let env: Vec<_> = cmd.get_envs().collect();
    assert!(
        env.contains(&("OTTERMINAL_RESTART_RUNNER".as_ref(), Some("1".as_ref()))),
        "{env:?}"
    );
    for gone in [
        "OTTERMINAL_TOOL_ID",
        "PORT",
        "OTTERMINAL_PORT",
        "OTTERMINAL_HOST",
    ] {
        assert!(env.contains(&(gone.as_ref(), None)), "{gone}: {env:?}");
    }
}

#[test]
fn missing_program_is_not_ready() {
    let d = tempfile::tempdir().unwrap();
    let exe = d.path().join("otterminal");
    let e = relaunch_ready(&exe).unwrap_err();
    assert!(e.contains(exe.to_str().unwrap()), "{e}");
    std::fs::write(&exe, b"x").unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o644)).unwrap();
        assert!(relaunch_ready(&exe).is_err());
        std::fs::set_permissions(&exe, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    assert_eq!(relaunch_ready(&exe), Ok(()));
}
