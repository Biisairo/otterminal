use super::*;
use std::fs;

pub(crate) fn fake_pe(subsystem_value: u16, pe32_plus: bool) -> Vec<u8> {
    let mut b = vec![0u8; 0x200];
    b[0..2].copy_from_slice(b"MZ");
    b[0x3C..0x40].copy_from_slice(&0x80u32.to_le_bytes());
    b[0x80..0x84].copy_from_slice(b"PE\0\0");
    let opt = 0x80 + 24;
    let magic: u16 = if pe32_plus { 0x20b } else { 0x10b };
    b[opt..opt + 2].copy_from_slice(&magic.to_le_bytes());
    b[opt + 68..opt + 70].copy_from_slice(&subsystem_value.to_le_bytes());
    b
}

#[test]
fn reads_subsystem_of_pe32_and_pe32_plus() {
    assert_eq!(
        subsystem(&fake_pe(SUBSYSTEM_GUI, true)),
        Some(SUBSYSTEM_GUI)
    );
    assert_eq!(
        subsystem(&fake_pe(SUBSYSTEM_CONSOLE, false)),
        Some(SUBSYSTEM_CONSOLE)
    );
}

#[test]
fn rejects_what_is_not_a_pe() {
    assert_eq!(subsystem(b"\x7fELF\x02\x01\x01"), None);
    assert_eq!(subsystem(b""), None);
    let full = fake_pe(SUBSYSTEM_GUI, true);
    assert_eq!(subsystem(&full[..0x90]), None);
    let mut sig = full.clone();
    sig[0x80] = b'X';
    assert_eq!(subsystem(&sig), None);
    let mut magic = full.clone();
    magic[0x80 + 24] = 0;
    assert_eq!(subsystem(&magic), None);
    let mut far = full;
    far[0x3C..0x40].copy_from_slice(&u32::MAX.to_le_bytes());
    assert_eq!(subsystem(&far), None);
}

#[test]
fn patch_changes_only_the_subsystem() {
    let a = fake_pe(SUBSYSTEM_GUI, true);
    let mut b = a.clone();
    set_subsystem(&mut b, SUBSYSTEM_CONSOLE).unwrap();
    assert_eq!(subsystem(&b), Some(SUBSYSTEM_CONSOLE));
    let diff = a.iter().zip(&b).filter(|(x, y)| x != y).count();
    assert!(diff <= 2, "{diff}");
    assert!(set_subsystem(&mut [0u8; 10], SUBSYSTEM_CONSOLE).is_err());
}

#[test]
fn console_image_only_for_gui_pe() {
    let img = console_image(&fake_pe(SUBSYSTEM_GUI, true)).unwrap();
    assert_eq!(subsystem(&img), Some(SUBSYSTEM_CONSOLE));
    assert!(console_image(&fake_pe(SUBSYSTEM_CONSOLE, true)).is_none());
    assert!(console_image(b"#!/bin/sh\n").is_none());
}

// GUI_APP_SRS FR-GUI-16: GUI subsystem 실행 파일이면 헬퍼는 console 로 고친 사본이다.
#[test]
fn gui_exe_installs_console_helper_copies() {
    let root = tempfile::tempdir().unwrap();
    let opt = root.path().join("opt");
    fs::create_dir_all(&opt).unwrap();
    let exe = opt.join(format!("otterminal{}", crate::exe_suffix()));
    fs::write(&exe, fake_pe(SUBSYSTEM_GUI, true)).unwrap();
    let bin = root.path().join("bin");
    for _ in 0..2 {
        crate::install_with(&bin, &exe).unwrap();
        for n in otter_shared_otterenv::helper_names() {
            let p = bin.join(format!("{n}{}", crate::exe_suffix()));
            assert!(
                fs::symlink_metadata(&p).unwrap().file_type().is_file(),
                "{n}"
            );
            assert_eq!(
                subsystem(&fs::read(&p).unwrap()),
                Some(SUBSYSTEM_CONSOLE),
                "{n}"
            );
        }
    }
}
