use super::*;

fn png(w: u32, h: u32) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
    b.extend_from_slice(b"IHDR");
    b.extend_from_slice(&w.to_be_bytes());
    b.extend_from_slice(&h.to_be_bytes());
    b.extend_from_slice(&[8, 6, 0, 0, 0]);
    b
}

fn gif(w: u16, h: u16) -> Vec<u8> {
    let mut b = b"GIF89a".to_vec();
    b.extend_from_slice(&w.to_le_bytes());
    b.extend_from_slice(&h.to_le_bytes());
    b.extend_from_slice(&[0, 0, 0]);
    b
}

fn jpeg(w: u16, h: u16) -> Vec<u8> {
    let mut b = vec![0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8];
    b.extend_from_slice(&h.to_be_bytes());
    b.extend_from_slice(&w.to_be_bytes());
    b.extend_from_slice(&[1, 1, 0x11, 0]);
    b
}

fn riff(chunk: &[u8; 4], payload: &[u8]) -> Vec<u8> {
    let mut b = b"RIFF".to_vec();
    b.extend_from_slice(&((payload.len() + 12) as u32).to_le_bytes());
    b.extend_from_slice(b"WEBP");
    b.extend_from_slice(chunk);
    b.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    b.extend_from_slice(payload);
    b
}

fn webp_vp8(w: u16, h: u16) -> Vec<u8> {
    let mut p = vec![0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a];
    p.extend_from_slice(&w.to_le_bytes());
    p.extend_from_slice(&h.to_le_bytes());
    riff(b"VP8 ", &p)
}

fn webp_vp8l(w: u32, h: u32) -> Vec<u8> {
    let v = (w - 1) | ((h - 1) << 14);
    let mut p = vec![0x2f];
    p.extend_from_slice(&v.to_le_bytes());
    riff(b"VP8L", &p)
}

fn webp_vp8x(w: u32, h: u32) -> Vec<u8> {
    let mut p = vec![0, 0, 0, 0];
    p.extend_from_slice(&(w - 1).to_le_bytes()[..3]);
    p.extend_from_slice(&(h - 1).to_le_bytes()[..3]);
    riff(b"VP8X", &p)
}

#[test]
fn probe_reads_four_formats() {
    assert_eq!(
        probe(&png(640, 480)),
        Ok(Probe {
            mime: MIME_PNG,
            w: 640,
            h: 480
        })
    );
    assert_eq!(
        probe(&gif(17, 9)),
        Ok(Probe {
            mime: MIME_GIF,
            w: 17,
            h: 9
        })
    );
    assert_eq!(
        probe(&jpeg(1920, 1080)),
        Ok(Probe {
            mime: MIME_JPEG,
            w: 1920,
            h: 1080
        })
    );
    assert_eq!(
        probe(&webp_vp8(300, 200)),
        Ok(Probe {
            mime: MIME_WEBP,
            w: 300,
            h: 200
        })
    );
    assert_eq!(
        probe(&webp_vp8l(5000, 3)),
        Ok(Probe {
            mime: MIME_WEBP,
            w: 5000,
            h: 3
        })
    );
    assert_eq!(
        probe(&webp_vp8x(70000, 2)),
        Ok(Probe {
            mime: MIME_WEBP,
            w: 70000,
            h: 2
        })
    );
}

#[test]
fn probe_rejects_other_content() {
    for b in [
        b"<svg xmlns='http://www.w3.org/2000/svg'/>".to_vec(),
        b"hello".to_vec(),
        Vec::new(),
        png(1, 1)[..20].to_vec(),
        png(0, 5),
        jpeg(3, 3)[..10].to_vec(),
        b"RIFF\0\0\0\0WAVEfmt ".to_vec(),
    ] {
        assert_eq!(probe(&b), Err(ImageError::Unsupported), "{b:?}");
    }
}

#[test]
fn probe_rejects_over_limit() {
    let mut b = png(2, 2);
    b.resize(MAX_BYTES + 1, 0);
    assert_eq!(probe(&b), Err(ImageError::TooLarge));
    b.truncate(MAX_BYTES);
    assert!(probe(&b).is_ok());
}

type Mutate = Box<dyn Fn(&mut ImageRef)>;

const NODE: &str = "ab";
const ID: &str = "0123456789abcdef0123456789abcdef";
const THUMB: &str = "data:image/webp;base64,AAAA";

#[test]
fn make_ref_fills_fields() {
    let b = png(4, 3);
    let r = make_ref(ID, NODE, &b, THUMB).unwrap();
    assert_eq!(
        r,
        ImageRef {
            id: ID.into(),
            node: NODE.into(),
            mime: MIME_PNG.into(),
            size: b.len() as u64,
            w: 4,
            h: 3,
            sha256: sha256_hex(&b),
            thumb: THUMB.into(),
        }
    );
    assert!(valid_ref(&r, NODE));
    assert_eq!(
        make_ref(ID, NODE, b"x", "").unwrap_err(),
        ImageError::Unsupported
    );
}

#[test]
fn make_ref_drops_bad_thumb() {
    let b = png(4, 3);
    let big = format!("data:image/png;base64,{}", "A".repeat(MAX_THUMB));
    for t in [
        "javascript:alert(1)",
        "data:image/svg+xml;base64,AAAA",
        "data:text/html;base64,AA",
        big.as_str(),
    ] {
        assert_eq!(make_ref(ID, NODE, &b, t).unwrap().thumb, "", "{t}");
    }
}

#[test]
fn valid_ref_checks_every_field() {
    let good = make_ref(ID, NODE, &png(4, 3), "").unwrap();
    assert!(valid_ref(&good, NODE));
    assert!(!valid_ref(&good, "other"));
    let bad: Vec<Mutate> = vec![
        Box::new(|r| r.id = "short".into()),
        Box::new(|r| r.id = "ZZ23456789abcdef0123456789abcdef".into()),
        Box::new(|r| r.mime = "image/svg+xml".into()),
        Box::new(|r| r.size = 0),
        Box::new(|r| r.size = MAX_BYTES as u64 + 1),
        Box::new(|r| r.w = 0),
        Box::new(|r| r.h = 0),
        Box::new(|r| r.sha256 = "xyz".into()),
        Box::new(|r| r.thumb = "javascript:1".into()),
    ];
    for f in bad {
        let mut r = good.clone();
        f(&mut r);
        assert!(!valid_ref(&r, NODE), "{r:?}");
    }
}

#[test]
fn valid_refs_limits_count_and_duplicates() {
    let one = |i: u8| {
        let mut r = make_ref(ID, NODE, &png(4, 3), "").unwrap();
        r.id = format!("{:032x}", i);
        r
    };
    assert!(valid_refs(&[], NODE));
    assert!(valid_refs(&(0..4).map(one).collect::<Vec<_>>(), NODE));
    assert!(!valid_refs(&(0..5).map(one).collect::<Vec<_>>(), NODE));
    assert!(!valid_refs(&[one(1), one(1)], NODE));
}

#[test]
fn ref_json_omits_empty_thumb() {
    let r = make_ref(ID, NODE, &png(4, 3), "").unwrap();
    let s = String::from_utf8(json::marshal(&r).unwrap()).unwrap();
    assert!(!s.contains("thumb"), "{s}");
}
