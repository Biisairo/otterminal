/**
 * Run 그래프의 배치 치수와 칸 폭 맞춤 (FR-RVZ-11 · FR-FIT-1~4 · FR-OPT-12-4).
 * `runs-panel.js` 에서 내용 그대로 옮겼다 — 그 파일이 500줄 경계를 넘지 않게 갈랐다(FR-STR-40).
 * 쓰는 곳은 `run-dashboard.js` 다.
 */

// 계층형 배치의 치수. 전부 viewBox 좌표다. 멤버 줄은 칸 폭에 맞춰 꺾는다
// (FR-RVZ-11 개정, UX_RUN_TELEGRAM_SRS FR-URT-23).
const RUN_NODE_W = 112;
const RUN_NODE_H = 66;
const RUN_NODE_ROLE_DY = 21;
const RUN_NODE_SUB_DY = 36;
const RUN_NODE_CTX_DY = 52;
const RUN_NODE_ROLE_UNITS = 16;
const RUN_COORD_Y = 24;
const RUN_ROW_Y = 168;
const RUN_MIN_W = 720;
// FR-OPT-12-4 (FEU-23): 배치의 여백. 멤버 사이 가로 간격 · 좌우 합 · 멤버 줄 아래(호 자리) ·
// 멤버가 없을 때 조정자 아래.
const RUN_NODE_GAP_X = 30;
const RUN_ROW_GAP_Y = 64;
const RUN_EDGE_OFFSET_X = 5;
const RUN_ARC_UP = 46;
const RUN_ARC_DOWN = 24;
const RUN_ARC_STEP = 14;
const RUN_ARC_CLEAR = 8;
const RUN_GRAPH_PAD_X = 60;
const RUN_GRAPH_PAD_BOTTOM = 76;
const RUN_GRAPH_PAD_COORD = 16;
// FR-FIT-2·3·4: 그래프를 분할 칸 폭에 맞춘다.
//
// 하한 1 은 가장 작은 글자(11px)가 그대로 11px 인 지점이다 (UX_RUN_TELEGRAM_SRS FR-URT-23).
//
// 상한 1.5 는 "꽉 차게" 와 "포스터가 되지 않게" 의 경계다. 상한이 1 이면 멤버가
// 적은 Run 이 넓은 화면 한가운데 작게 떠 접수한 말("화면 크기에 맞게 꽉 차도록")을
// 어긴다. 2 를 넘기면 노드 제목이 24px 가 되어 대시보드가 아니라 표지가 된다.
const RUN_FIT_MIN = 1;
const RUN_FIT_MAX = 1.5;

function runGraphAvail(wrap) {
  const cs = getComputedStyle(wrap);
  return wrap.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
}

function runGraphLayout(n, avail) {
  const cell = RUN_NODE_W + RUN_NODE_GAP_X;
  const room = avail > 0 ? avail : RUN_MIN_W;
  const cols = Math.max(1, Math.min(n, Math.floor((room - RUN_GRAPH_PAD_X) / cell)));
  const need = cols * cell + RUN_GRAPH_PAD_X;
  const w = room >= RUN_MIN_W ? Math.max(RUN_MIN_W, need) : need;
  const slot = (w - RUN_GRAPH_PAD_X) / cols;
  const at = Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols);
    return {
      x: Math.round(w / 2 + (i % cols - (inRow - 1) / 2) * slot),
      y: RUN_ROW_Y + row * (RUN_NODE_H + RUN_ROW_GAP_Y),
      col: i % cols,
    };
  });
  const h = n ? at[n - 1].y + RUN_NODE_H + RUN_GRAPH_PAD_BOTTOM : RUN_COORD_Y + RUN_NODE_H + RUN_GRAPH_PAD_COORD;
  return { w, h, coord: { x: Math.round(w / 2), y: RUN_COORD_Y, coord: true }, at };
}

function runEdgePath(kind, a, b) {
  if (a.coord || b.coord) {
    const off = a.coord ? -RUN_EDGE_OFFSET_X : RUN_EDGE_OFFSET_X;
    return a.coord
      ? `M${a.x + off},${a.y + RUN_NODE_H} L${b.x + off},${b.y}`
      : `M${a.x + off},${a.y} L${b.x + off},${b.y + RUN_NODE_H}`;
  }
  const mid = (a.x + b.x) / 2;
  if (a.y !== b.y) {
    const down = b.y > a.y, turn = down ? RUN_ROW_GAP_Y / 2 : -RUN_ROW_GAP_Y / 2;
    const y1 = down ? a.y + RUN_NODE_H : a.y, y2 = down ? b.y : b.y + RUN_NODE_H;
    return `M${a.x},${y1} C${a.x},${y1 + turn} ${b.x},${y2 - turn} ${b.x},${y2}`;
  }
  if (kind === 'succ') return `M${a.x},${a.y} Q${mid},${a.y - RUN_ARC_UP} ${b.x},${b.y}`;
  const base = a.y + RUN_NODE_H;
  const dip = Math.min(RUN_ARC_DOWN + Math.abs(a.col - b.col) * RUN_ARC_STEP, 2 * (RUN_ROW_GAP_Y - RUN_ARC_CLEAR));
  return `M${a.x},${base} Q${mid},${base + dip} ${b.x},${base}`;
}

/**
 * FR-FIT-1~4: svg 를 감싼 칸의 폭에 맞춘다.
 *
 * 배율은 [RUN_FIT_MIN, RUN_FIT_MAX] 로 잘린다. 줄은 `runGraphLayout` 이 폭에 맞춰
 * 꺾으므로 줄일 일이 없고, 넓으면 키우되 표지가 되지 않을 만큼만 키운다.
 *
 * 폭을 재는 대상은 wrap 이며, 그 값이 0 이면(아직 붙지 않은 DOM) 아무것도
 * 하지 않는다 — 0 으로 나눈 배율은 그래프를 사라지게 한다.
 */
function runFitSvg(wrap, svg) {
  if (!wrap || !svg) return;
  const w = Number(svg.dataset.w || 0), h = Number(svg.dataset.h || 0);
  if (!w || !h) return;
  const avail = runGraphAvail(wrap);
  if (avail <= 0) return;
  const scale = Math.min(RUN_FIT_MAX, Math.max(RUN_FIT_MIN, avail / w));
  svg.setAttribute('width', Math.round(w * scale));
  svg.setAttribute('height', Math.round(h * scale));
}
