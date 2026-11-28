/**
 * 브라우저 쪽 지표 (성능 이슈 5.1, FR-ACT-1 (a)·(b)).
 *
 * - Chrome 프로세스 CPU: `ps -axo pid=,ppid=,time=,command=` 에서 이 스크립트가 띄운 브라우저 프로세스를 뿌리로
 *   자손을 모아 `--type=` 으로 종류를 가른다. 사용자가 따로 띄운 Chrome 은 뿌리가 달라 섞이지 않는다.
 * - 합성기 프레임: 트레이스의 `Display::DrawAndSwap` 완결 사건(ph X) 하나가 화면에 내보낸 프레임 하나다.
 *   CSS `steps()` 애니메이션도 매 BeginFrame 마다 이 사건을 낸다(5.1 실험) — 그래서 BeginFrame 이 아니라 이것을 센다.
 */
import { parsePsTime } from './proc-metrics.mjs';

export const FRAME_EVENT = 'Display::DrawAndSwap';
export const FRAME_TRACE_CATEGORIES = ['viz'];
const PS_ROW_RE = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/;
const KIND_BY_TYPE = { 'gpu-process': 'gpu', renderer: 'renderer', utility: 'utility' };
const KINDS = ['browser', 'gpu', 'renderer', 'utility', 'other'];

/** `ps -axo pid=,ppid=,time=,command=` 출력 → [{pid, ppid, cpuS, command}]. */
export function parsePsTree(out) {
  const rows = [];
  for (const l of out.split('\n')) {
    const m = PS_ROW_RE.exec(l);
    if (!m) continue;
    rows.push({ pid: +m[1], ppid: +m[2], cpuS: parsePsTime(m[3]), command: m[4] });
  }
  return rows;
}

/** Chrome 프로세스의 종류. `--type=` 이 없는 Chrome 본체는 브라우저 프로세스다. */
export function chromeKind(command) {
  const m = /--type=(\S+)/.exec(command);
  if (m) return KIND_BY_TYPE[m[1]] || 'other';
  return /crashpad/i.test(command) ? 'other' : 'browser';
}

/** 뿌리 pid 와 그 자손의 CPU 초를 종류별로 더한다. */
export function chromeTreeCpu(rows, rootPid) {
  const byKind = Object.fromEntries(KINDS.map((k) => [k, 0]));
  const kids = new Map();
  for (const r of rows) {
    if (!kids.has(r.ppid)) kids.set(r.ppid, []);
    kids.get(r.ppid).push(r);
  }
  const root = rows.find((r) => r.pid === rootPid);
  const pids = [];
  let total = 0;
  for (const stack = root ? [root] : []; stack.length; ) {
    const r = stack.pop();
    pids.push(r.pid);
    byKind[chromeKind(r.command)] += r.cpuS;
    total += r.cpuS;
    stack.push(...(kids.get(r.pid) || []));
  }
  return { pids, byKind, total };
}

/** 트레이스 사건 중 화면에 내보낸 프레임 수. */
export function framesFromTrace(events) {
  let n = 0;
  for (const e of events) if (e.name === FRAME_EVENT && e.ph === 'X') n++;
  return n;
}
