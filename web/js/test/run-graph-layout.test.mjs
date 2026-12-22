import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './harness.mjs';

const ctx = load(['ui/run-graph-fit.js'], {
  globals: { getComputedStyle: () => ({ paddingLeft: '0', paddingRight: '0' }) },
  expose: ['runGraphLayout', 'runEdgePath', 'runFitSvg', 'RUN_NODE_W', 'RUN_NODE_H', 'RUN_FIT_MIN', 'RUN_COORD_Y'],
});
const { runGraphLayout, runEdgePath, runFitSvg, RUN_NODE_W: W, RUN_NODE_H: H } = ctx;
const WIDTHS = [240, 375, 412, 700, 820, 1280, 2000];
const overlap = (a, b) => Math.abs(a.x - b.x) < W && Math.abs(a.y - b.y) < H;

test('V-URT-6 (FR-URT-23): 글자가 11px 아래로 내려가지 않게 배율의 하한은 1 이다', () => {
  assert.equal(ctx.RUN_FIT_MIN, 1);
});

for (const n of [1, 8, 16, 40]) {
  test(`V-URT-6 (FR-URT-23): 멤버 ${n}명은 어떤 폭에서도 겹치지 않고 가로로 넘치지 않는다`, () => {
    for (const avail of WIDTHS) {
      const l = runGraphLayout(n, avail);
      assert.equal(l.at.length, n);
      assert.ok(l.w <= avail, `${n}명 ${avail}px: 폭 ${l.w}`);
      for (const p of l.at) {
        assert.ok(p.x - W / 2 >= 0 && p.x + W / 2 <= l.w && p.y + H <= l.h, JSON.stringify(p));
        assert.ok(p.y >= ctx.RUN_COORD_Y + H);
      }
      l.at.forEach((p, i) => l.at.slice(i + 1).forEach((q) => assert.ok(!overlap(p, q))));
    }
  });
}

test('FR-URT-23: 넓으면 한 줄, 좁으면 여러 줄이고 순서는 왼쪽 위부터다', () => {
  assert.equal(new Set(runGraphLayout(8, 1280).at.map((p) => p.y)).size, 1);
  const l = runGraphLayout(8, 700);
  assert.ok(new Set(l.at.map((p) => p.y)).size > 1);
  for (let i = 1; i < 8; i++) {
    const a = l.at[i - 1], b = l.at[i];
    assert.ok(b.y > a.y || (b.y === a.y && b.x > a.x));
  }
});

test('멤버가 없거나 폭을 아직 모르면 기본 폭으로 배치한다', () => {
  assert.equal(runGraphLayout(0, 1280).at.length, 0);
  assert.equal(runGraphLayout(0, 1280).w, 720);
  assert.equal(runGraphLayout(3, 0).w, 720);
});

test('FR-URT-23: 줄이 다른 두 멤버의 선은 마주 보는 변을 잇는다', () => {
  const l = runGraphLayout(8, 412);
  const up = l.at[0], down = l.at[7];
  assert.match(runEdgePath('msg', up, down), new RegExp(`^M${up.x},${up.y + H} .* ${down.x},${down.y}$`));
  assert.match(runEdgePath('msg', down, up), new RegExp(`^M${down.x},${down.y} .* ${up.x},${up.y + H}$`));
  assert.match(runEdgePath('succ', up, down), new RegExp(`^M${up.x},${up.y + H} `));
});

test('같은 줄의 메시지는 아래 호, 승계는 위 호다', () => {
  const [a, b] = runGraphLayout(8, 1280).at;
  assert.ok(runEdgePath('msg', a, b).startsWith(`M${a.x},${a.y + H} Q`));
  assert.ok(runEdgePath('succ', a, b).startsWith(`M${a.x},${a.y} Q`));
});

test('같은 줄에서 아무리 멀어도 호는 다음 줄에 닿지 않는다', () => {
  const l = runGraphLayout(40, 2000);
  const row = l.at.filter((p) => p.y === l.at[0].y), next = l.at.find((p) => p.y > l.at[0].y);
  const dip = Number(runEdgePath('msg', row[0], row.at(-1)).match(/Q[\d.]+,([\d.]+)/)[1]);
  const peak = (row[0].y + H + dip) / 2;
  assert.ok(peak < next.y, `${peak} < ${next.y}`);
});

test('runFitSvg: 폭에 맞추되 하한과 상한 안이다', () => {
  const svg = (w, h) => ({ dataset: { w, h }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v } });
  const fit = (avail, w) => { const s = svg(w, 100); runFitSvg({ clientWidth: avail }, s); return s.attrs.width };
  assert.equal(fit(400, 200), 300);
  assert.equal(fit(150, 200), 200);
  assert.equal(fit(0, 200), undefined);
});
