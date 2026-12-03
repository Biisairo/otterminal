import { homedir } from 'os';
import { realpathSync } from 'fs';

import { E2E_HOME } from '../playwright.config';
import { test, expect } from './fixtures';

test.describe('e2e 하네스 — 편집기 홈 (E2E_STABILIZE FR-EST-3b)', () => {
  test('TC-EST-3b: 서버의 편집기 홈이 개발 기계의 실제 홈이 아니라 워커 홈 아래다', async ({ request }) => {
    const res = await request.get('/api/editors');
    expect(res.ok()).toBe(true);
    const { home } = await res.json();
    const real = realpathSync(home);
    expect(real).not.toBe(realpathSync(homedir()));
    expect(real.startsWith(realpathSync(E2E_HOME))).toBe(true);
  });
});
