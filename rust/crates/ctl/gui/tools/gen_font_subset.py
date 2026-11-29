"""GUI 판 내장 한글 글꼴 생성기 (GUI_APP_SRS FR-GUI-81).

Noto Sans KR 가변 글꼴을 굵기 400 고정 인스턴스로 만든 뒤
KS X 1001 한글 2,350자 · 한글 호환 자모 · ASCII · Latin-1 · 문장 부호만 남긴다.

사용 (fonttools 가 든 python, -I 로):
  python -I gen_font_subset.py <NotoSansKR[wght].ttf> <출력.ttf>
원본: https://github.com/google/fonts/tree/main/ofl/notosanskr (SIL OFL 1.1)
"""
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

REGULAR_WEIGHT = 400
RANGES = [
    (0x0020, 0x007E),  # ASCII
    (0x00A0, 0x00FF),  # Latin-1
    (0x2010, 0x2027),  # 문장 부호(대시·따옴표·말줄임)
    (0x2190, 0x2193),  # 화살표
    (0x25A0, 0x25FF),  # 도형(▸ 등)
    (0x3000, 0x303F),  # CJK 기호
    (0x3131, 0x318E),  # 한글 호환 자모
]


def ks_x_1001_hangul():
    out = []
    for cp in range(0xAC00, 0xD7A4):
        try:
            encoded = chr(cp).encode("euc_kr")
        except UnicodeEncodeError:
            continue
        # 표에 있는 음절은 2바이트다. 조합형 확장(8바이트)은 KS X 1001 표 밖이다.
        if len(encoded) == 2:
            out.append(cp)
    return out


def main(src, dst):
    font = TTFont(src)
    if "fvar" in font:
        font = instancer.instantiateVariableFont(font, {"wght": REGULAR_WEIGHT})
    unicodes = ks_x_1001_hangul()
    for lo, hi in RANGES:
        unicodes.extend(range(lo, hi + 1))
    opts = subset.Options()
    opts.layout_features = ["*"]
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    sub = subset.Subsetter(options=opts)
    sub.populate(unicodes=unicodes)
    sub.subset(font)
    font.save(dst)
    hangul = len(ks_x_1001_hangul())
    print(f"{dst}: 한글 {hangul}자, 전체 코드포인트 {len(unicodes)}개")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
