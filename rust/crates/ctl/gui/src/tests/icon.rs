use super::*;

#[test]
fn app_icon_is_512_rgba() {
    let icon = app_icon().expect("내장 아이콘을 읽지 못했다");
    assert_eq!((icon.width, icon.height), (512, 512));
    assert_eq!(icon.rgba.len(), 512 * 512 * 4);
}
