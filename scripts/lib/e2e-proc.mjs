import { spawnSync } from 'node:child_process';

const SERVER_NAMES = new Set(['otterminal-e2e', 'otterminal-e2e.exe']);
const START_ARG = 'start';
const PORT_FLAG = '--port';

function baseName(token) {
  const parts = token.split(/[\\/]/);
  return parts[parts.length - 1];
}

export function orphanPids(psText, lo, hi) {
  const out = [];
  for (const line of psText.split('\n')) {
    const tokens = line.trim().split(/\s+/);
    const pid = Number(tokens[0]);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    const args = tokens.slice(1);
    if (!args.some((t) => SERVER_NAMES.has(baseName(t)))) continue;
    if (!args.includes(START_ARG)) continue;
    const at = args.indexOf(PORT_FLAG);
    const port = at < 0 ? NaN : Number(args[at + 1]);
    if (port >= lo && port < hi) out.push(pid);
  }
  return out;
}

export function killOrphans(lo, hi) {
  if (process.platform === 'win32') return [];
  const ps = spawnSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' });
  if (ps.status !== 0) return [];
  const pids = orphanPids(ps.stdout, lo, hi).filter((p) => p !== process.pid);
  for (const pid of pids) {
    try { process.kill(pid, 'SIGKILL') } catch { }
  }
  return pids;
}

export function stopChild(child, graceMs) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve('gone');
  return new Promise((resolve) => {
    let how = 'term';
    const timer = setTimeout(() => {
      how = 'kill';
      try { child.kill('SIGKILL') } catch { }
    }, graceMs);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve(how);
    });
    try { child.kill('SIGTERM') } catch { }
  });
}
