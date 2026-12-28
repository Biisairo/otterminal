import { test, expect, plainWindows, waitForInit, waitSettled } from './fixtures';
import { nodeScriptCmd } from './osenv';

// 에이전트 명령(/otterminal:migration)이 실제로 밟는 접합면을 라이브 서버에서
// 검증한다. 스킬 문서는 명령·인자만 적혀 있어 정적 대조로는 "그 이름이 존재한다"
// 까지만 알 수 있다 — 여기서 실제 왕복이 통하는지, 응답에서 스킬이 기대하는 필드가
// 나오는지를 확인한다.
//
// 접합면은 MCP 에서 otterctl + HTTP 로 교체됐다 (SKILL_INJECTION_SRS). otterctl 은 아래
// 엔드포인트를 부르는 얇은 CLI 이므로, 여기서 같은 엔드포인트를 직접 호출하는 것이
// 스킬이 밟는 경로와 동일하다. 브라우저 페이지를 함께 띄우는 이유는 그것이
// 채널의 명령 구독자(`hello.client`)이기 때문이다 — 스킬의 delivered>0 전제를 만족시킨다.

// otterctl list-workspace 가 /api/state 를 읽어 만드는 행에서 스킬이 캡처하는 값들.
/**
 * 도구의 런타임 값이 자리잡은 `/api/state` (QUALITY_FIX_SRS FR-QFX-6).
 *
 * 셸이 뜬 직후의 도구는 `fgName:""` 이고, 데몬의 전경 틱(2초, `fgRefreshInterval`)이 cwd 를 알게 된 뒤
 * cwd 이름(홈이면 `~`, UX_AUDIT_FIX_SRS FR-UXF-65)을 채운다. 「전」 을 그 앞에 찍으면 창과 무관한
 * 이 변화가 「사용자 공간이 바뀌었다」 로 읽힌다 — 이 시험이 「환경 실패」 로 남아 있던 원인이다.
 * 틱보다 긴 간격으로 두 번 읽어 같을 때의 값을 쓴다(D-QFX-7: 필드를 빼고 견주지 않는다).
 */
const STATE_SETTLE_GAP_MS = 2500;
async function settledState(request: any): Promise<any> {
  const read = async () => (await request.get('/api/state')).json();
  let prev = await read();
  await expect.poll(async () => {
    await new Promise((r) => setTimeout(r, STATE_SETTLE_GAP_MS));
    const next = await read();
    const same = JSON.stringify(next) === JSON.stringify(prev);
    prev = next;
    return same;
  }, { timeout: 20_000, intervals: [0] }).toBe(true);
  return prev;
}

// windowFocusMap 은 창별 "지금 보고 있는 탭"이다. `-n`(keepFocus)이 실제로
// 보장하는 것이 이것이며, /api/focus 의 owners(어느 클라이언트가 그 창의 포커스를
// 소유하나)와는 다른 개념이다 — 새 창이 owners 항목을 갖는 것은 정상이고 등록도
// 비동기라 경합한다.
async function windowFocusMap(request: any): Promise<Record<string, string>> {
  const state = await (await request.get('/api/state')).json();
  const wins = state?.workspace?.windows ?? [];
  // 관측 대상이 없으면 "전후가 같다"가 공허하게 참이 된다. 실재를 못박는다.
  expect(wins.length, '워크스페이스에 창이 없다 — 단정이 공허해진다').toBeGreaterThan(0);
  const out: Record<string, string> = {};
  const walk = (node: any): string => node?.activeTab ?? (node?.children ?? []).map(walk).join(',');
  for (const w of wins) out[w.id] = walk(w.layout);
  return out;
}

async function firstTab(request: any): Promise<{ uuid: string; toolId: string }> {
  const state = await (await request.get('/api/state')).json();
  const walk = (n: any): any => {
    if (!n) return null;
    for (const t of n.tabs || []) if (t.id && t.toolId) return t;
    for (const c of n.children || []) { const r = walk(c); if (r) return r; }
    return null;
  };
  for (const w of state.workspace?.windows || []) {
    const t = walk(w.layout);
    if (t) return { uuid: t.id, toolId: t.toolId };
  }
  throw new Error('참조된 탭이 없다');
}

test.describe('스킬이 부르는 접합면 (라이브)', () => {
  test.beforeEach(async ({ page }) => {
    await waitForInit(page);
  });

  // otterctl who-am-i / list-workspace 가 파싱하는 필드가 서버 응답에 있는지.
  // 스킬은 이 중 uuid 를 모든 단계의 식별자로 보관한다.
  test('/api/state 가 스킬이 캡처하는 식별자를 낸다', async ({ request }) => {
    const state = await (await request.get('/api/state')).json();
    expect(state.workspace, 'workspace 트리가 없다').toBeTruthy();
    expect(Array.isArray(state.tools), 'tools 배열이 없다').toBe(true);

    const { uuid, toolId } = await firstTab(request);
    expect(uuid).toBeTruthy();
    expect(toolId).toBeTruthy();
    // 스킬의 계약은 "이 값이 좌표 라벨이 아니다" 다 — 라벨은 다른 창이 닫히면
    // reflow 되지만 이 id 는 탭에 고정된다. 형식은 uuid 로 바뀌었지만
    // (WORKSPACE_IDENTITY_SRS FR-WID-1) 마이그레이션된 구 id 도 유효하므로
    // (FR-WID-2) 여기서 형식을 단정하지는 않는다.
    expect(uuid).not.toMatch(/^W\d+\.P\d+\.T\d+$/);
    expect(uuid).not.toBe(toolId);

    // v1 어휘가 남아 있으면 스킬의 파싱 지시가 어긋난다.
    const raw = JSON.stringify(state);
    expect(raw).not.toMatch(/"region"|"paneId"|"session_uuid"/);
  });

  test('/api/whoami 가 uuid·라벨을 돌려준다', async ({ request }) => {
    const { toolId } = await firstTab(request);
    const r = await request.get(`/api/whoami?toolId=${toolId}`);
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(body.toolId).toBe(toolId);
    expect(body.uuid, 'who-am-i 에 uuid 가 없다 — 스킬의 BOSS 캡처가 깨진다').toBeTruthy();
    expect(body.label).toMatch(/^W\d+\.P\d+\.T\d+$/);
  });

  // 명령 문서의 호출 형태 그대로. 명령은 응답의 newTabs[0].uuid 를
  // SEED 로 캡처하므로 그 필드가 실제로 오는지가 계약이다.
  test('split-h --at <uuid> -n 이 분할 칸을 늘리고 newTabs 를 돌려준다', async ({ page, request }) => {
    const before = await page.locator('#area .pn').count();
    const { uuid } = await firstTab(request);

    const r = await request.post('/api/commands', {
      data: { action: 'splitH', args: { location: uuid, keepFocus: true } },
    });
    expect(r.status(), `splitH 가 ${r.status()} 로 거부됐다`).toBe(200);
    const body = await r.json();
    expect(body.delivered, '구독 중인 브라우저가 없다').toBeGreaterThan(0);
    if (!body.timedOut) {
      expect(Array.isArray(body.newTabs), 'newTabs 가 배열이 아니다').toBe(true);
      expect(body.newTabs.length, '생성 명령인데 newTabs 가 비었다').toBeGreaterThan(0);
      expect(body.newTabs[0].uuid, 'newTabs[0].uuid 가 없다 — 스킬의 SEED 캡처가 깨진다').toBeTruthy();
      expect(body.newTabs[0].toolId).toBeTruthy();
    }
    await expect(page.locator('#area .pn')).toHaveCount(before + 1, { timeout: 10000 });
  });

  // 스킬의 "식별자는 항상 UUID" 원칙의 서버측 근거.
  test('좌표 location 은 거부된다', async ({ request }) => {
    const r = await request.post('/api/commands', {
      data: { action: 'focus', args: { location: 'W1.P1.T1' } },
    });
    expect(r.status(), '좌표 location 이 통과했다').toBe(400);
    // 안내는 실재하는 조회 수단을 가리켜야 한다.
    expect(await r.text()).toContain('list-workspace');
  });

  test('rename-tab / rename-window 가 통한다', async ({ request }) => {
    const { uuid } = await firstTab(request);

    for (const [action, name] of [['renameTab', 'sk-tab'], ['renameWindow', 'sk-window']]) {
      const r = await request.post('/api/commands', {
        data: { action, args: { location: uuid, name } },
      });
      expect(r.status(), `${action} 이 ${r.status()} 로 거부됐다`).toBe(200);
    }

    await expect.poll(async () => {
      const state = await (await request.get('/api/state')).json();
      return (state.workspace?.windows || []).map((w: any) => w.name);
    }, { timeout: 10000 }).toContain('sk-window');
    // TAB_NAME_DELIVERY_SRS FR-TND-1: 브라우저는 좌표가 아니라 uuid 를 받는다.
    const tabsOf = (n: any): any[] => (n ? [...(n.tabs || []), ...(n.children || []).flatMap(tabsOf)] : []);
    await expect.poll(async () => {
      const state = await (await request.get('/api/state')).json();
      const tab = (state.workspace?.windows || []).flatMap((w: any) => tabsOf(w.layout)).find((t: any) => t.id === uuid);
      return tab?.name;
    }, { timeout: 10000 }).toBe('sk-tab');
  });
});

// 에이전트 접합면 3종 (SKILL_INJECTION_SRS 묶음 B). otterctl read-screen /
// send-input / msg 가 부르는 경로다. Go 테스트는 fake 어댑터로 검증하므로
// 실제 PTY 왕복은 여기서만 확인된다.
test.describe('에이전트 접합면의 PTY 왕복 (라이브)', () => {
  test.beforeEach(async ({ page }) => {
    await waitForInit(page);
  });

  test('send-input → read-screen 왕복', async ({ request }) => {
    const { uuid } = await firstTab(request);
    const marker = 'SKILL_CONTRACT_' + Date.now();

    const r = await request.post('/api/tools/input', {
      data: { id: uuid, text: `echo ${marker}`, execute: true },
    });
    expect(r.status(), `send-input 이 ${r.status()} 로 실패했다`).toBe(200);

    await expect.poll(async () => {
      const out = await (await request.get(
        `/api/tools/output?id=${uuid}&bytes=8192&strip=1`)).json();
      return out.text || '';
    }, { timeout: 10000 }).toContain(marker);
  });

  test('read-screen 은 화면 글자(ANSI 없음)를, read-output 은 ANSI 째 바이트를 준다', async ({ request }) => {
    const { uuid } = await firstTab(request);
    // 색을 내는 출력을 만든다.
    await request.post('/api/tools/input', {
      data: { id: uuid, text: `printf '\\033[31mRED_MARK\\033[0m\\n'`, execute: true },
    });

    await expect.poll(async () => {
      const out = await (await request.get(
        `/api/tools/output?id=${uuid}&bytes=8192&strip=1`)).json();
      return out.text || '';
    }, { timeout: 10000 }).toContain('RED_MARK');

    const stripped = await (await request.get(
      `/api/tools/output?id=${uuid}&bytes=8192&strip=1`)).json();
    const raw = await (await request.get(
      `/api/tools/output?id=${uuid}&bytes=8192`)).json();
    // eslint-disable-next-line no-control-regex
    expect(stripped.text, 'strip=1 인데 ESC 가 남아 있다').not.toMatch(/\x1b\[/);
    // eslint-disable-next-line no-control-regex
    expect(raw.text, 'raw 응답에 ESC 가 없다').toMatch(/\x1b\[/);
  });

  // 엔벨로프는 서버가 조립한다 (FR-API-3). 수신 도구 화면에 그 형태로 도달하는지가
  // 팀 협업 전체의 전제다.
  test('msg 가 엔벨로프로 감싸 수신 도구에 도달한다', async ({ request }) => {
    const { uuid, toolId } = await firstTab(request);
    const marker = 'ENVELOPE_BODY_' + Date.now();
    await request.post('/api/tools/input', { data: { id: uuid, text: nodeScriptCmd('process.stdin.pipe(process.stdout)'), execute: true } });
    await expect.poll(async () => (await (await request.get(`/api/tools/${toolId}/busy`)).json()).busy, { timeout: 15000 }).toBe(true);

    const r = await request.post('/api/tools/message', {
      data: { to: uuid, from: uuid, message: marker },
    });
    expect(r.status(), `msg 가 ${r.status()} 로 실패했다`).toBe(200);
    const body = await r.json();
    // FR-IDU-9: 헤더·응답의 from/to 는 도구 uuid 뿐이다 — 좌표 라벨은 실리지 않는다.
    expect(body.from).not.toMatch(/^W\d+\.P\d+\.T\d+$/);
    expect(body.to).not.toMatch(/^W\d+\.P\d+\.T\d+$/);
    expect(body.to).toBe(body.toolId);
    expect(body.from).toBe(body.toolId);

    const screen = async () => {
      const out = await (await request.get(
        `/api/tools/output?id=${uuid}&bytes=16384&strip=1`)).json();
      return (out.text || '') as string;
    };

    await expect.poll(screen, { timeout: 10000 }).toContain('OTTERMINAL-AGENT-MSG');
    // **본문도 기다린다.** 종전에는 여기서 한 번만 읽었는데, 머리글과 본문은 같은
    // 순간에 도착하지 않는다 — PTY 를 지나 화면에 그려지기까지의 틈이 있고,
    // 느린 러너에서는 그 틈에 걸린다 (2026-09-18 Windows 실측: 머리글은 왔고
    // 본문만 없었다).
    await expect.poll(screen, { timeout: 10000 }).toContain(marker);
  });

  test('없는 식별자는 404 로 거부된다', async ({ request }) => {
    for (const [path, data] of [
      ['/api/tools/input', { id: 'no-such-uuid', text: 'x' }],
      ['/api/tools/message', { to: 'no-such-uuid', message: 'x' }],
    ] as [string, any][]) {
      const r = await request.post(path, { data });
      expect(r.status(), `${path} 가 없는 식별자를 통과시켰다`).toBe(404);
    }
    const g = await request.get('/api/tools/output?id=no-such-uuid');
    expect(g.status()).toBe(404);
  });

  // ORCHESTRATION_V2_SRS FR-IDU-4: 접합면은 좌표 라벨을 **400** 으로 거부한다.
  //
  // 404("그런 것이 없다")와 갈라야 하는 이유는 진단이 곧 수정 지시여야 하기
  // 때문이다 — 살아 있는 탭을 라벨로 부른 것은 "없는 대상"이 아니라 "잘못된
  // 부름"이고, 에이전트는 그 차이를 알아야 uuid 로 고쳐 부른다.
  //
  // 위의 404 케이스와 짝이다: 같은 종단에 없는 uuid 를 주면 404, 살아 있는 탭의
  // 라벨을 주면 400 이다.
  test('접합면은 좌표 라벨을 400 으로 거부한다 (FR-IDU-4)', async ({ page, request }) => {
    // 라벨이 **실재해야** 이 계약을 검증한다 — 없는 라벨은 그냥 404 라서
    // "잘못된 부름" 과 "없는 대상" 이 갈리는지를 보여주지 못한다.
    // waitForInit 이 창·분할 칸·탭 하나를 보장하므로 W1.P1.T1 이 존재한다.
    await waitForInit(page);
    const label = 'W1.P1.T1';

    for (const [path, data] of [
      ['/api/tools/input', { id: label, text: 'x' }],
      ['/api/tools/message', { to: label, message: 'x' }],
    ] as [string, any][]) {
      const r = await request.post(path, { data });
      expect(r.status(), `${path} 가 좌표 라벨을 통과시켰다`).toBe(400);
      // 진단은 대안을 가리켜야 한다 (FR-IDU-2).
      expect(await r.text()).toContain('uuid');
    }

    const g = await request.get(`/api/tools/output?id=${label}`);
    expect(g.status(), 'GET 경로가 좌표 라벨을 통과시켰다').toBe(400);

    // 레이아웃 경로는 이 변경의 대상이 아니다 (FR-IDU-5) — 예전부터 400 이고
    // 그대로다. 두 경로가 같은 코드를 갈라 쓰지 않는다는 회귀 방어다.
    const cmd = await request.post('/api/commands', {
      data: { action: 'focus', args: { location: label } },
    });
    expect(cmd.status()).toBe(400);
  });

  // 묶음 S — 상태·대기 계약 (RUN_ORCHESTRATION_SRS FR-STA-1/2/5).
  // 재작성될 Barrier 가 화면 스크래핑 대신 밟을 경로다. Go 단위 테스트는 가짜
  // toolaccess 로 도는 반면 여기서는 실제 도구·실제 해석기를 통과한다.
  test('activity/get 이 살아있는 도구의 상태를 낸다', async ({ request }) => {
    const { uuid, toolId } = await firstTab(request);
    const r = await request.get(`/api/tools/activity/get?id=${uuid}`);
    expect(r.status()).toBe(200);
    const body = await r.json();
    expect(body.toolId).toBe(toolId);
    expect(body.live, '살아있는 도구가 live=false 다').toBe(true);
    expect(typeof body.state).toBe('string');

    const miss = await request.get('/api/tools/activity/get?id=no-such-uuid');
    expect(miss.status()).toBe(404);
  });

  test('wait 이 훅 상태 전이를 따라간다 — working 은 대기, idle 은 ready', async ({ request }) => {
    const { uuid, toolId } = await firstTab(request);

    await request.post('/api/tools/activity/set', {
      data: { toolId, state: 'working', tool: 'Bash', detail: 'sleep 600' },
    });
    const busy = await (
      await request.get(`/api/tools/activity/wait?id=${uuid}&for=ready&timeoutMs=300`)
    ).json();
    expect(busy.status, 'working 인데 ready 로 풀렸다').toBe('timeout');
    expect(busy.state).toBe('working');

    await request.post('/api/tools/activity/set', { data: { toolId, state: 'idle' } });
    const ready = await (
      await request.get(`/api/tools/activity/wait?id=${uuid}&for=ready&timeoutMs=5000`)
    ).json();
    expect(ready.status).toBe('ready');
    expect(ready.reason, 'ready 근거가 훅이어야 한다').toBe('hook');
  });

  // FR-STA-5: 권한 확인 대기(waiting)는 준비완료가 아니다. 현재 스킬의 화면
  // fingerprint 는 이 구분을 못 해 권한 대기를 준비완료로 오인한다.
  test('waiting 은 ready 가 아니라 blocked 다', async ({ request }) => {
    const { uuid, toolId } = await firstTab(request);
    await request.post('/api/tools/activity/set', { data: { toolId, state: 'waiting' } });

    const started = Date.now();
    const body = await (
      await request.get(`/api/tools/activity/wait?id=${uuid}&for=ready&timeoutMs=60000`)
    ).json();
    expect(body.status).toBe('blocked');
    expect(Date.now() - started, 'blocked 는 즉시 반환해야 한다').toBeLessThan(5000);

    // 뒷 스펙이 이 도구를 쓰므로 상태를 되돌린다.
    await request.post('/api/tools/activity/set', { data: { toolId, state: 'idle' } });
  });

  test('keepFocus 로 만든 창은 사용자 공간을 건드리지 않고, 닫으면 흔적이 없다', async ({ page, request }) => {
    const clientActive = () => page.evaluate(() => (window as any).app.ws.activeWindow);
    const activeBefore = await clientActive();
    expect(activeBefore, '클라이언트 활성 창을 못 읽었다 — 단정이 공허해진다').toBeTruthy();
    const wsBefore = await settledState(request);
    const focusBefore = await windowFocusMap(request);

    const win = await (
      await request.post('/api/commands', {
        data: { action: 'newWindow', args: { name: 'e2e-own-window', keepFocus: true } },
      })
    ).json();
    expect(win.ok, `newWindow 실패: ${JSON.stringify(win)}`).toBeTruthy();
    const winId: string = win.newWindows?.[0];
    const seed: string = win.newTabs?.[0]?.uuid;
    expect(winId, '창 uuid 가 응답에 없다').toBeTruthy();
    expect(seed, '시드 탭 uuid 가 응답에 없다').toBeTruthy();
    await waitSettled(page);

    const focusWithNew = await windowFocusMap(request);
    expect(Object.keys(focusWithNew), '새 창이 워크스페이스에 나타나지 않았다').toContain(winId);
    delete focusWithNew[winId];
    expect(focusWithNew, '새 창이 사용자 창의 활성 탭을 옮겼다').toEqual(focusBefore);
    await expect.poll(clientActive, { timeout: 5_000 }).toBe(activeBefore);

    const closed = await request.post('/api/commands', {
      data: { action: 'closeTab', args: { location: seed, force: true, keepFocus: true } },
    });
    expect(closed.status(), await closed.text()).toBe(200);
    await expect
      .poll(async () => JSON.stringify(await (await request.get('/api/state')).json()).includes(winId), { timeout: 10_000 })
      .toBe(false);

    expect(await (await request.get('/api/state')).json()).toEqual(wsBefore);
    expect(await windowFocusMap(request)).toEqual(focusBefore);
    expect(await clientActive()).toBe(activeBefore);
  });

  // MCP 는 제거됐다 (SKILL_INJECTION_SRS 묶음 F). 라우트가 되살아나면 이중
  // 접합면이 생기므로 여기서 막는다.
  test('MCP 엔드포인트는 더 이상 없다', async ({ request }) => {
    for (const path of ['/mcp/sse', '/mcp/message']) {
      const r = await request.get(path);
      expect(r.status(), `${path} 가 살아 있다`).toBe(404);
    }
  });
});

// detach CLI 는 /api/commands 를 직접 쓴다. 화이트리스트 누락으로 400 이 되면
// CLI 전체가 죽지만, Go 기준선 detach_test.go 는 httptest 스텁에 POST 하므로 그 결함을
// 볼 수 없다. 라이브 서버에서 왕복을 확인한다.
test.describe('detach CLI 의 HTTP 계약 (라이브)', () => {
  test('detachTab → 백그라운드 목록 → restoreTool 왕복', async ({ page, request }) => {
    await waitForInit(page);
    // 참조된 도구를 고른다 — 고아 도구는 브라우저가 위치를 못 찾는다.
    const state = await (await request.get('/api/state')).json();
    const toolId = await page.evaluate(() => {
      const app = (window as any).app;
      const w = app.ws.windows.find((x: any) => x.id === app.ws.activeWindow);
      const walk = (n: any): string | null => {
        if (!n) return null;
        for (const t of n.tabs || []) if (t.toolId) return t.toolId;
        for (const c of n.children || []) { const r = walk(c); if (r) return r; }
        return null;
      };
      return walk(w?.layout);
    });
    expect(toolId, `참조된 도구가 없다 (state.tools=${(state.tools || []).length})`).toBeTruthy();

    const r = await request.post('/api/commands', { data: { action: 'detachTab', args: { toolId } } });
    expect(r.status(), `detachTab 이 ${r.status()} 로 거부됐다`).toBe(200);
    expect((await r.json()).delivered).toBeGreaterThan(0);

    await expect.poll(async () => {
      const bg = await (await request.get('/api/tools/background')).json();
      return (bg.background || []).some((b: any) => b.toolId === toolId);
    }, { timeout: 10000 }).toBe(true);

    // 복귀 대상을 명시한다. location 생략 경로의 폴백은 FR-BGR-7 이 담당하고
    // background-restore-at.spec.ts 의 TC-BGR-8/9 가 직접 덮는다. 여기서 검증할
    // 계약은 스킬·오케스트레이터가 쓰는 방식 — 대상을 명시하는 쪽이다
    // (USER_CHECKLIST_FIXES 묶음 D — detach --restore <toolId> --at <uuid>).
    //
    // /api/tools/background 가 참이 되는 시점은 브라우저가 워크스페이스를 아직
    // 저장하기 전이다. 유일한 탭을 detach 했으면 창이 사라지고 새 창이 만들어지는
    // 중이므로, 그 전에 /api/state 를 읽으면 곧 없어질 탭 uuid 를 집어 restoreTool
    // 이 서버의 IsKnownTabID 게이트에서 400 이 된다. 분리한 도구가 트리에서 사라진
    // 스냅샷에서 골라야 결정적이다.
    let survivor: { uuid: string; toolId: string } | null = null;
    await expect.poll(async () => {
      const st = await (await request.get('/api/state')).json();
      const tabs: any[] = [];
      const walk = (n: any) => {
        if (!n) return;
        for (const t of n.tabs || []) if (t.id && t.toolId) tabs.push(t);
        for (const c of n.children || []) walk(c);
      };
      for (const w of st.workspace?.windows || []) walk(w.layout);
      if (!tabs.length || tabs.some((t) => t.toolId === toolId)) return false;
      survivor = { uuid: tabs[0].id, toolId: tabs[0].toolId };
      return true;
    }, { timeout: 10000 }).toBe(true);
    const r2 = await request.post('/api/commands', {
      data: { action: 'restoreTool', args: { toolId, location: survivor!.uuid } },
    });
    expect(r2.status()).toBe(200);
    expect((await r2.json()).delivered, '구독 중인 브라우저가 없다').toBeGreaterThan(0);
    await expect.poll(async () => {
      const bg = await (await request.get('/api/tools/background')).json();
      return (bg.background || []).length;
    }, { timeout: 10000 }).toBe(0);
  });

  // FR-BG-6f: 마지막 탭을 detach 로 닫아 Window 가 사라지는 경로에서도 도구는
  // 백그라운드에 등록되어야 한다. closeTab 은 s.layout 이 비면 delWindow 후
  // 조기 반환하는데, 그 지점이 _setToolBackground 호출보다 앞이었다 — 도구가
  // 종료되지도, 백그라운드 목록에 오르지도 않아 어디서도 닿을 수 없게 됐다.
  test('FR-BG-6f: 유일한 탭을 detach 해 창이 사라져도 백그라운드에 등록된다', async ({ page, request }) => {
    await waitForInit(page);
    // EDITOR_TAB_SRS FR-EDT-13: root 에디터 창이 항상 하나 더 있으므로
    // `ws.windows` 전체가 아니라 일반 창 하나만으로 "창1·분할칸1·탭1" 을 잰다.
    const plain = await plainWindows(page);
    const single = plain.length === 1 ? await page.evaluate((winId) => {
      const app = (window as any).app;
      const w = app.ws.windows.find((x: any) => x.id === winId);
      const l = w && w.layout;
      if (!l || l.type !== 'pane' || (l.tabs || []).length !== 1) return null;
      return l.tabs[0].toolId as string;
    }, plain[0].id) : null;
    expect(single, '초기 상태가 창1·분할칸1·탭1 이 아니다').toBeTruthy();

    const r = await request.post('/api/commands', { data: { action: 'detachTab', args: { toolId: single } } });
    expect(r.status()).toBe(200);

    await expect.poll(async () => {
      const bg = await (await request.get('/api/tools/background')).json();
      return (bg.background || []).some((b: any) => b.toolId === single);
    }, { timeout: 10000 }).toBe(true);

    // 도구는 살아 있어야 한다 (종료되지 않았다).
    const st = await (await request.get('/api/state')).json();
    expect((st.tools || []).some((t: any) => t.id === single),
      'detach 한 도구가 종료됐다').toBe(true);
  });
});
