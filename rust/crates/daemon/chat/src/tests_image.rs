use std::sync::Arc;
use std::time::Duration;

use otter_shared_chatimage::{self as ci, ImageRef};
use time::OffsetDateTime;

use crate::image::Store;
use otter_shared_edgemesh::sign_frame;

use crate::frame::{FRAME_IMG_GET, FRAME_IMG_NONE, FRAME_IMG_PART, ImgGet, ImgPart};
use crate::tests::{
    FakePeer, eventually, link, must_code, never, new_fake_peer, new_test_node, part, rt,
    until_online_part,
};
use crate::*;
use otter_gocompat::json;

pub(crate) fn png(w: u32, h: u32, len: usize) -> Vec<u8> {
    let mut b = vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13];
    b.extend_from_slice(b"IHDR");
    b.extend_from_slice(&w.to_be_bytes());
    b.extend_from_slice(&h.to_be_bytes());
    let mut i = 0u32;
    while b.len() < len {
        b.push((i % 251) as u8);
        i += 1;
    }
    b
}

fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> T + Send + 'static,
) -> tokio::task::JoinHandle<T> {
    tokio::task::spawn_blocking(f)
}

#[test]
fn image_with_any_thumb_is_sent() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/user", KIND_USER);
        let room = a.create(&pa.id, "img", "").unwrap();
        let prefix = "data:image/png;base64,";
        for len in [0, 300, 511, 512, 513, 819, 5055, 8192, 9000] {
            let thumb = if len == 0 {
                String::new()
            } else {
                format!("{prefix}{}", "A".repeat(len - prefix.len()))
            };
            let r = a
                .put_image(&pa.id, &room.id, png(4, 3, 64), &thumb)
                .unwrap();
            a.send_images(&pa.id, &room.id, "", &[], std::slice::from_ref(&r.id))
                .unwrap_or_else(|e| panic!("thumb {len}: {e}"));
            let kept = if len <= ci::MAX_THUMB { len } else { 0 };
            let last = a.svc.history(&pa.id, &room.id).unwrap().pop().unwrap();
            assert_eq!(last.images[0].id, r.id);
            assert_eq!(last.images[0].thumb.len(), kept, "thumb {len}");
        }
    });
}

#[test]
fn image_crosses_two_hops() {
    rt().block_on(async {
        let (a, b, c) = (new_test_node("a"), new_test_node("b"), new_test_node("c"));
        let _k = [link(&a, &b), link(&b, &c)];
        let pa = a.register("a/user", KIND_USER);
        let pc = c.register("c/claude", KIND_AGENT);
        let room = a.create(&pa.id, "img", "").unwrap();
        eventually("C 가 방을 본다", || c.room_visible(&pc.id, &room.id)).await;
        c.join(&pc.id, &room.id).unwrap();
        eventually("A 가 C 의 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        eventually("A 가 C 를 온라인으로 본다", || {
            a.node_online(&c.fp())
        })
        .await;
        let bytes = png(40, 30, 3 * ci::CHUNK + 17);
        let r = a.put_image(&pa.id, &room.id, bytes.clone(), "").unwrap();
        assert!(ci::valid_ref(&r, &a.fp()), "{r:?}");
        a.send_images(&pa.id, &room.id, "", &[], std::slice::from_ref(&r.id))
            .unwrap();
        eventually("C 가 이미지 글을 받는다", || {
            c.deliveries(&pc.id).len() == 1
        })
        .await;
        let m = c.deliveries(&pc.id)[0].clone();
        assert_eq!(m.text, "");
        assert_eq!(m.images, vec![r.clone()]);
        let svc = c.svc.clone();
        let (pid, id, node) = (pc.id.clone(), r.id.clone(), a.fp());
        let (got_ref, got) = blocking(move || svc.image(&pid, &node, &id))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got_ref, r);
        assert_eq!(got.as_slice(), bytes.as_slice());
        let svc = b.svc.clone();
        let (id, node) = (r.id.clone(), a.fp());
        assert!(
            blocking(move || svc.image("nobody", &node, &id))
                .await
                .unwrap()
                .is_err()
        );
    });
}

#[test]
fn send_images_validates() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/user", KIND_USER);
        let room = a.create(&pa.id, "img", "").unwrap();
        must_code(
            a.put_image(&pa.id, &room.id, b"<svg/>".to_vec(), ""),
            ci::CODE_UNSUPPORTED,
        );
        must_code(
            a.put_image(&pa.id, &room.id, png(2, 2, ci::MAX_BYTES + 1), ""),
            ci::CODE_TOO_LARGE,
        );
        must_code(
            a.put_image(&pa.id, "nope", png(2, 2, 64), ""),
            "not_in_room",
        );
        let ids: Vec<String> = (0..5)
            .map(|_| a.put_image(&pa.id, &room.id, png(2, 2, 64), "").unwrap().id)
            .collect();
        must_code(
            a.send_images(&pa.id, &room.id, "x", &[], &ids),
            "bad_request",
        );
        must_code(a.send_images(&pa.id, &room.id, "", &[], &[]), "bad_request");
        must_code(
            a.send_images(&pa.id, &room.id, "x", &[], &["0".repeat(32)]),
            ci::CODE_GONE,
        );
        a.send_images(&pa.id, &room.id, "4장", &[], &ids[..4])
            .unwrap();
        let other = a.create(&pa.id, "other", "").unwrap();
        must_code(
            a.send_images(&pa.id, &other.id, "x", &[], &ids[..1]),
            "bad_request",
        );
    });
}

#[test]
fn image_local_needs_room() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/user", KIND_USER);
        let px = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "img", "").unwrap();
        let r = a.put_image(&pa.id, &room.id, png(3, 3, 100), "").unwrap();
        let (svc, id, node) = (a.svc.clone(), r.id.clone(), a.fp());
        let pid = pa.id.clone();
        assert!(
            blocking(move || svc.image(&pid, &node, &id))
                .await
                .unwrap()
                .is_ok()
        );
        let (svc, id, node) = (a.svc.clone(), r.id.clone(), a.fp());
        let pid = px.id.clone();
        must_code(
            blocking(move || svc.image(&pid, &node, &id)).await.unwrap(),
            "not_in_room",
        );
        let (svc, node) = (a.svc.clone(), a.fp());
        let pid = pa.id.clone();
        must_code(
            blocking(move || svc.image(&pid, &node, &"1".repeat(32)))
                .await
                .unwrap(),
            ci::CODE_GONE,
        );
    });
}

#[test]
fn image_gone_when_origin_unreachable() {
    rt().block_on(async {
        let (a, c) = (new_test_node("a"), new_test_node("c"));
        let k = link(&a, &c);
        let pa = a.register("a/user", KIND_USER);
        let pc = c.register("c/user", KIND_USER);
        let room = a.create(&pa.id, "img", "").unwrap();
        eventually("C 가 방을 본다", || c.room_visible(&pc.id, &room.id)).await;
        c.join(&pc.id, &room.id).unwrap();
        eventually("A 가 C 의 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        let r = a.put_image(&pa.id, &room.id, png(3, 3, 100), "").unwrap();
        a.send_images(&pa.id, &room.id, "", &[], std::slice::from_ref(&r.id))
            .unwrap();
        eventually("C 가 받는다", || c.deliveries(&pc.id).len() == 1).await;
        k.cancel();
        eventually("C 가 A 를 오프라인으로 본다", || {
            !c.node_online(&a.fp())
        })
        .await;
        let (svc, pid, id, node) = (c.svc.clone(), pc.id.clone(), r.id.clone(), a.fp());
        let started = std::time::Instant::now();
        must_code(
            blocking(move || svc.image(&pid, &node, &id)).await.unwrap(),
            ci::CODE_GONE,
        );
        assert!(started.elapsed() < Duration::from_secs(5));
    });
}

fn entry(id: u8, len: usize) -> (ImageRef, Arc<Vec<u8>>) {
    let b = png(2, 2, len);
    let mut r = ci::make_ref(&format!("{id:032x}"), "n", &b, "").unwrap();
    r.size = b.len() as u64;
    (r, Arc::new(b))
}

#[test]
fn store_evicts_least_recently_used() {
    let t0 = OffsetDateTime::UNIX_EPOCH;
    let mut s = Store::new(300, Duration::from_secs(60));
    for i in 1..=3u8 {
        let (r, b) = entry(i, 100);
        s.put(r, "room".into(), b, t0);
    }
    assert!(s.get("n", &format!("{:032x}", 1), t0).is_some());
    let (r, b) = entry(4, 100);
    s.put(r, "room".into(), b, t0);
    assert!(s.get("n", &format!("{:032x}", 1), t0).is_some());
    assert!(s.get("n", &format!("{:032x}", 2), t0).is_none());
    assert!(s.total() <= 300);
}

#[test]
fn store_expires() {
    let t0 = OffsetDateTime::UNIX_EPOCH;
    let mut s = Store::new(1000, Duration::from_secs(60));
    let (r, b) = entry(1, 100);
    s.put(r, "room".into(), b, t0);
    assert!(
        s.get("n", &format!("{:032x}", 1), t0 + Duration::from_secs(59))
            .is_some()
    );
    assert!(
        s.get("n", &format!("{:032x}", 1), t0 + Duration::from_secs(61))
            .is_none()
    );
    assert_eq!(s.total(), 0);
}

#[test]
fn store_skips_larger_than_cap() {
    let mut s = Store::new(50, Duration::from_secs(60));
    let (r, b) = entry(1, 100);
    s.put(r, "room".into(), b, OffsetDateTime::UNIX_EPOCH);
    assert_eq!(s.total(), 0);
}

#[test]
fn received_refs_must_be_valid() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/x", KIND_AGENT);
        let room = a.create(&pa.id, "r", "").unwrap();
        let mut f = new_fake_peer(&a);
        let rec = a.record_of(&room.id);
        let from = f.pid("fp1");
        f.state(
            vec![part(from.clone(), "fake/x", std::slice::from_ref(&room.id))],
            vec![rec],
            Some(&[a.fp()]),
        )
        .await;
        eventually("A 가 가짜 참가자를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        let good = ci::make_ref(&"a".repeat(32), &f.fp(), &png(5, 5, 50), "").unwrap();
        let mut foreign = good.clone();
        foreign.node = a.fp();
        let five: Vec<ImageRef> = (0..5u8)
            .map(|i| {
                let mut r = good.clone();
                r.id = format!("{i:032x}");
                r
            })
            .collect();
        for (text, images) in [("x", vec![foreign]), ("x", five), ("", Vec::new())] {
            let fr = f.op_full(&room.id, &from, text, &[], &images);
            f.write(&fr).await;
        }
        never("규칙을 어긴 이미지 글이 전달된다", || {
            !a.deliveries(&pa.id).is_empty()
        })
        .await;
        let fr = f.op_full(&room.id, &from, "", &[], std::slice::from_ref(&good));
        f.write(&fr).await;
        eventually("바른 이미지 글이 전달된다", || {
            a.deliveries(&pa.id).len() == 1
        })
        .await;
        assert_eq!(a.deliveries(&pa.id)[0].images, vec![good]);
    });
}

#[test]
fn same_id_from_other_node_does_not_shadow() {
    rt().block_on(async {
        let (a, c) = (new_test_node("a"), new_test_node("c"));
        let _k = link(&a, &c);
        let pa = a.register("a/user", KIND_USER);
        let pc = c.register("c/user", KIND_USER);
        let room = a.create(&pa.id, "img", "").unwrap();
        eventually("C 가 방을 본다", || c.room_visible(&pc.id, &room.id)).await;
        c.join(&pc.id, &room.id).unwrap();
        let mut f = new_fake_peer(&c);
        let from = f.pid("x");
        let rec = c.record_of(&room.id);
        f.state(
            vec![part(from.clone(), "fake/x", std::slice::from_ref(&room.id))],
            vec![rec],
            Some(&[c.fp()]),
        )
        .await;
        eventually("A 가 C 의 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        eventually("C 가 가짜 참가자를 본다", || {
            c.first_room_members(&pc.id) == 3
        })
        .await;
        let bytes = png(6, 6, 300);
        let r = a.put_image(&pa.id, &room.id, bytes.clone(), "").unwrap();
        let forged = ci::make_ref(&r.id, &f.fp(), &png(6, 6, 200), "").unwrap();
        let fr = f.op_full(&room.id, &from, "", &[], &[forged]);
        f.write(&fr).await;
        eventually("C 가 가짜 글을 받는다", || {
            c.deliveries(&pc.id).len() == 1
        })
        .await;
        a.send_images(&pa.id, &room.id, "", &[], std::slice::from_ref(&r.id))
            .unwrap();
        eventually("C 가 진짜 글을 받는다", || {
            c.deliveries(&pc.id).len() == 2
        })
        .await;
        let (svc, pid, id, node) = (c.svc.clone(), pc.id.clone(), r.id.clone(), a.fp());
        let (got_ref, got) = blocking(move || svc.image(&pid, &node, &id))
            .await
            .unwrap()
            .unwrap();
        assert_eq!(got_ref, r);
        assert_eq!(got.as_slice(), bytes.as_slice());
    });
}

fn img_reply(f: &FakePeer, rid: &str) -> Option<(String, ImgPart)> {
    f.got.lock().unwrap().iter().find_map(|fr| {
        let p = json::unmarshal::<ImgPart>(&fr.b.0).ok()?;
        ((fr.t == FRAME_IMG_PART || fr.t == FRAME_IMG_NONE) && p.rid == rid)
            .then(|| (fr.t.clone(), p))
    })
}

async fn ask(f: &mut FakePeer, origin: &str, id: &str, rid: &str) -> (String, ImgPart) {
    let g = ImgGet {
        rid: rid.into(),
        id: id.into(),
        origin: origin.into(),
        req: f.fp(),
        off: 0,
    };
    let fr = sign_frame(&f.id, FRAME_IMG_GET, &g).unwrap();
    f.write(&fr).await;
    let f = &*f;
    eventually("원 노드가 답한다", || img_reply(f, rid).is_some()).await;
    img_reply(f, rid).unwrap()
}

#[test]
fn origin_refuses_node_without_room_member() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/user", KIND_USER);
        let room = a.create(&pa.id, "img", "").unwrap();
        let bytes = png(4, 4, 200);
        let r = a.put_image(&pa.id, &room.id, bytes.clone(), "").unwrap();
        let mut f = new_fake_peer(&a);
        let x = f.pid("x");
        let links = [a.fp()];
        f.state(
            vec![part(x.clone(), "fake/x", &[])],
            Vec::new(),
            Some(&links),
        )
        .await;
        until_online_part(&a, &x).await;
        let (t, _) = ask(&mut f, &a.fp(), &r.id, &"1".repeat(32)).await;
        assert_eq!(t, FRAME_IMG_NONE);
        f.state(
            vec![part(x.clone(), "fake/x", std::slice::from_ref(&room.id))],
            vec![a.record_of(&room.id)],
            Some(&links),
        )
        .await;
        eventually("A 가 가짜 참가자의 참가를 본다", || {
            a.first_room_members(&pa.id) == 2
        })
        .await;
        let (t, p) = ask(&mut f, &a.fp(), &r.id, &"2".repeat(32)).await;
        assert_eq!(t, FRAME_IMG_PART);
        assert_eq!(p.total, bytes.len() as u64);
    });
}

#[test]
fn origin_refuses_direct_image_to_third_party() {
    rt().block_on(async {
        let a = new_test_node("a");
        let pa = a.register("a/user", KIND_USER);
        let mut f = new_fake_peer(&a);
        let (x, y) = (f.pid("x"), f.pid("y"));
        let links = [a.fp()];
        f.state(
            vec![
                part(x.clone(), "fake/x", &[]),
                part(y.clone(), "fake/y", &[]),
            ],
            Vec::new(),
            Some(&links),
        )
        .await;
        until_online_part(&a, &x).await;
        let room = a.direct(&pa.id, &x, "").unwrap();
        let bytes = png(4, 4, 200);
        let r = a.put_image(&pa.id, &room.id, bytes.clone(), "").unwrap();
        let rec = a.record_of(&room.id);
        let only = std::slice::from_ref(&room.id);
        f.state(
            vec![
                part(x.clone(), "fake/x", &[]),
                part(y.clone(), "fake/y", only),
            ],
            vec![rec.clone()],
            Some(&links),
        )
        .await;
        let (t, _) = ask(&mut f, &a.fp(), &r.id, &"1".repeat(32)).await;
        assert_eq!(t, FRAME_IMG_NONE);
        f.state(
            vec![
                part(x.clone(), "fake/x", only),
                part(y.clone(), "fake/y", &[]),
            ],
            vec![rec],
            Some(&links),
        )
        .await;
        let (t, p) = ask(&mut f, &a.fp(), &r.id, &"2".repeat(32)).await;
        assert_eq!(t, FRAME_IMG_PART);
        assert_eq!(p.total, bytes.len() as u64);
    });
}
