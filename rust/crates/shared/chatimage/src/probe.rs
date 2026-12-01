use crate::{ImageError, MAX_BYTES, MIME_GIF, MIME_JPEG, MIME_PNG, MIME_WEBP, Probe};

const PNG_SIG: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a];

pub fn probe(b: &[u8]) -> Result<Probe, ImageError> {
    if b.len() > MAX_BYTES {
        return Err(ImageError::TooLarge);
    }
    let found = png(b)
        .or_else(|| gif(b))
        .or_else(|| jpeg(b))
        .or_else(|| webp(b));
    match found {
        Some(p) if p.w > 0 && p.h > 0 => Ok(p),
        _ => Err(ImageError::Unsupported),
    }
}

fn be16(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from(u16::from_be_bytes([*b.get(i)?, *b.get(i + 1)?])))
}

fn le16(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from(u16::from_le_bytes([*b.get(i)?, *b.get(i + 1)?])))
}

fn be32(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from_be_bytes(b.get(i..i + 4)?.try_into().ok()?))
}

fn le24(b: &[u8], i: usize) -> Option<u32> {
    let s = b.get(i..i + 3)?;
    Some(u32::from(s[0]) | u32::from(s[1]) << 8 | u32::from(s[2]) << 16)
}

fn png(b: &[u8]) -> Option<Probe> {
    if !b.starts_with(&PNG_SIG) || b.get(12..16)? != b"IHDR" {
        return None;
    }
    Some(Probe {
        mime: MIME_PNG,
        w: be32(b, 16)?,
        h: be32(b, 20)?,
    })
}

fn gif(b: &[u8]) -> Option<Probe> {
    if !b.starts_with(b"GIF87a") && !b.starts_with(b"GIF89a") {
        return None;
    }
    Some(Probe {
        mime: MIME_GIF,
        w: le16(b, 6)?,
        h: le16(b, 8)?,
    })
}

fn jpeg(b: &[u8]) -> Option<Probe> {
    if !b.starts_with(&[0xff, 0xd8]) {
        return None;
    }
    let mut i = 2;
    loop {
        while *b.get(i)? != 0xff {
            i += 1;
        }
        while *b.get(i)? == 0xff {
            i += 1;
        }
        let m = *b.get(i)?;
        i += 1;
        if m == 0x01 || (0xd0..=0xd9).contains(&m) {
            continue;
        }
        let len = be16(b, i)? as usize;
        if matches!(m, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
            return Some(Probe {
                mime: MIME_JPEG,
                w: be16(b, i + 5)?,
                h: be16(b, i + 3)?,
            });
        }
        if len < 2 {
            return None;
        }
        i += len;
    }
}

fn webp(b: &[u8]) -> Option<Probe> {
    if b.get(0..4)? != b"RIFF" || b.get(8..12)? != b"WEBP" {
        return None;
    }
    let (w, h) = match b.get(12..16)? {
        b"VP8 " => {
            if b.get(23..26)? != [0x9d, 0x01, 0x2a] {
                return None;
            }
            (le16(b, 26)? & 0x3fff, le16(b, 28)? & 0x3fff)
        }
        b"VP8L" => {
            if *b.get(20)? != 0x2f {
                return None;
            }
            let v = u32::from_le_bytes(b.get(21..25)?.try_into().ok()?);
            ((v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1)
        }
        b"VP8X" => (le24(b, 24)? + 1, le24(b, 27)? + 1),
        _ => return None,
    };
    Some(Probe {
        mime: MIME_WEBP,
        w,
        h,
    })
}
