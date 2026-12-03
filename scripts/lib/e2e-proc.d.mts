import type { ChildProcess } from 'node:child_process';

export function orphanPids(psText: string, lo: number, hi: number): number[];
export function killOrphans(lo: number, hi: number): number[];
export function stopChild(child: ChildProcess, graceMs: number): Promise<'gone' | 'term' | 'kill'>;
