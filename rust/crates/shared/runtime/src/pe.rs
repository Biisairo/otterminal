//! PE 헤더의 subsystem (GUI_APP_SRS FR-GUI-16, D-GUI-6).
//!
//! GUI 판의 Windows 실행 파일은 GUI subsystem 이다. 셸은 GUI subsystem 프로그램의 종료를 기다리지
//! 않으므로, 헬퍼는 subsystem 값만 console 로 바꾼 사본으로 설치한다.

use std::fs::File;
use std::io::Read;
use std::path::Path;

pub const SUBSYSTEM_GUI: u16 = 2;
pub const SUBSYSTEM_CONSOLE: u16 = 3;
/// 판정에 읽는 앞부분이다. PE 헤더는 이 안에 있다.
pub const HEADER_PROBE: u64 = 4096;
const DOS_MAGIC: &[u8] = b"MZ";
const LFANEW_AT: usize = 0x3C;
const PE_SIGNATURE: &[u8] = b"PE\0\0";
const COFF_HEADER_LEN: usize = 20;
const OPT_MAGIC_PE32: u16 = 0x10b;
const OPT_MAGIC_PE32_PLUS: u16 = 0x20b;
/// 옵션 헤더 안 subsystem 의 자리다. PE32·PE32+ 가 같다.
const SUBSYSTEM_OFFSET: usize = 68;

fn u16_at(b: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(
        b.get(at..at.checked_add(2)?)?.try_into().ok()?,
    ))
}

fn subsystem_at(b: &[u8]) -> Option<usize> {
    if b.get(..DOS_MAGIC.len())? != DOS_MAGIC {
        return None;
    }
    let raw = b.get(LFANEW_AT..LFANEW_AT + 4)?.try_into().ok()?;
    let lfanew = usize::try_from(u32::from_le_bytes(raw)).ok()?;
    let sig_end = lfanew.checked_add(PE_SIGNATURE.len())?;
    if b.get(lfanew..sig_end)? != PE_SIGNATURE {
        return None;
    }
    let opt = sig_end.checked_add(COFF_HEADER_LEN)?;
    let magic = u16_at(b, opt)?;
    if magic != OPT_MAGIC_PE32 && magic != OPT_MAGIC_PE32_PLUS {
        return None;
    }
    let at = opt.checked_add(SUBSYSTEM_OFFSET)?;
    u16_at(b, at).map(|_| at)
}

/// PE 이미지의 subsystem 이다. PE 가 아니면 `None` 이다.
pub fn subsystem(b: &[u8]) -> Option<u16> {
    subsystem_at(b).and_then(|at| u16_at(b, at))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NotPe;

impl std::fmt::Display for NotPe {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("PE 이미지가 아닙니다")
    }
}

impl std::error::Error for NotPe {}

pub fn set_subsystem(b: &mut [u8], value: u16) -> Result<(), NotPe> {
    let at = subsystem_at(b).ok_or(NotPe)?;
    b[at..at + 2].copy_from_slice(&value.to_le_bytes());
    Ok(())
}

/// GUI subsystem 이미지면 console 로 고친 사본이다. 그 밖에는 `None` 이다.
pub fn console_image(exe: &[u8]) -> Option<Vec<u8>> {
    if subsystem(exe)? != SUBSYSTEM_GUI {
        return None;
    }
    let mut copy = exe.to_vec();
    set_subsystem(&mut copy, SUBSYSTEM_CONSOLE).ok()?;
    Some(copy)
}

/// 실행 파일이 GUI subsystem PE 이면 헬퍼용 console 사본이다. 앞부분만 먼저 읽어 판정한다.
pub fn console_helper_image(exe: &Path) -> Option<Vec<u8>> {
    let mut head = Vec::new();
    File::open(exe)
        .ok()?
        .take(HEADER_PROBE)
        .read_to_end(&mut head)
        .ok()?;
    if subsystem(&head)? != SUBSYSTEM_GUI {
        return None;
    }
    console_image(&std::fs::read(exe).ok()?)
}

#[cfg(test)]
#[path = "tests_pe.rs"]
mod tests;
