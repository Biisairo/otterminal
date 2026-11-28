import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

// ATTENTION_PULSE_SRS — 주의 표식은 2초 주기로 숨쉰다.
//
// 여기서 재는 것은 **표식이 붙은 자리의 처신**이다. 무엇이 알람인지(=`.attn` 이
// 언제 붙는지)는 attention.spec.ts·activity.spec.ts 의 몫이고 이 스펙의 비목표다.
// 그래서 클래스는 이 파일이 직접 붙인다.
//
// PERF 5.3 (FR-ACT-3 · D-65·D-66): 맥박은 `attn-pulse.js` 가 맥박이 도는 동안만 두는 규칙 하나(`#attn-pulse-style`)의
// opacity 이고, 초당 8회 바뀐다. 이전에는 CSS 무한 애니메이션이었다 — Chrome 이 화면 주사율로 프레임을 만들어 바꿨다.
// 처신 시험은 앱의 알림으로 규칙을 세운 뒤 그 규칙의 opacity 를 직접 써서 위상을 고정하고(쓰고 읽기를 한 태스크에서 해
// 타이머가 끼어들지 않는다), 타이머의 동작은 따로 잰다.
const PULSE_STYLE_ID = 'attn-pulse-style';
// FR-ACT-3 / NFR-ACT-2: 맥박 때문에 생기는 갱신의 상한(초당).
const PULSE_MAX_PER_S = 10;
const PULSE_WATCH_MS = 2000;

// §2.1 의 일곱 자리. 각 항목은 [이름, 표식을 붙일 selector, 읽을 속성, 겹(pseudo)].
//
// UX_BATCH11_SRS FR-APC-1·2: 표식은 전부 **겹**에 살고 맥박은 그 겹의 `opacity` 하나다 —
// 요소 자신의 `box-shadow`·`background` 를 움직이면 맥박이 도는 동안 매 프레임 다시 그린다.
// 분할 칸만 `::after` 다 — 링을 자식이 덮지 못하게 띄운 결과다(FR-ATP-8).
const TARGETS: Array<[string, string, string, string?]> = [
  ['분할 칸', '#area .pn', 'opacity', '::after'],
  ['탭', '#area .pn .pn-tab', 'opacity', '::before'],
  ['사이드바 창 항목', '#windows .sbl-item', 'opacity', '::before'],
  ['사이드바 항목의 점', '#windows .sbl-item .sbl-dot', 'opacity', '::before'],
  ['에이전트 카드', '#agents-panel .ag-card', 'opacity', '::before'],
  ['상단바 배지', '#attn-badge', 'opacity', '::before'],
  ['사이드바 탭 배지', '.sb-tab[data-panel="windows"] .sb-tab-badge', 'opacity', '::before'],
];

// 알람이 없는 상태에서도 일곱 자리를 세운다 — 표식의 처신만 보기 때문이다.
async function markAll(page: Page) {
  await markAllNoPulse(page);
  await raiseAttn(page);
}

async function markAllNoPulse(page: Page) {
  await page.evaluate(() => {
    document.querySelector('#area .pn')!.classList.add('attn');
    document.querySelector('#area .pn .pn-tab')!.classList.add('attn');
    document.querySelector('#windows .sbl-item')!.classList.add('attn');
    // 에이전트 패널이 비어 있거나 닫혀 있을 수 있다. 닫힌 패널(display:none)
    // 안에서는 CSS 애니메이션이 아예 돌지 않으므로 열고 카드 하나를 세운다.
    const panel = document.getElementById('agents-panel')!;
    panel.classList.add('open');
    if (!panel.querySelector('.ag-card')) {
      const c = document.createElement('div');
      c.className = 'ag-card';
      c.textContent = 'probe';
      panel.appendChild(c);
    }
    panel.querySelector('.ag-card')!.classList.add('attn');
    // 배지 둘은 알람이 있을 때만 보인다 — 표식의 처신을 보려면 세워야 한다.
    const badge = document.getElementById('attn-badge') as HTMLElement;
    badge.style.display = '';
    const chip = document.querySelector('.sb-tab[data-panel="windows"] .sb-tab-badge') as HTMLElement;
    if (chip) { chip.hidden = false; chip.textContent = '1'; }
  });
}

// 맥박의 위상을 고정하고 계산값을 읽는다. 0·2000 ms 는 1, 1000 ms 는 0 이다(attn-pulse.js 의 곡선).
async function sampleAt(page: Page, sel: string, prop: string, t: number, pseudo?: string) {
  return page.evaluate(([s, p, ms, ps, id]) => {
    const rule = (document.getElementById(id as string) as HTMLStyleElement).sheet!.cssRules[0] as CSSStyleRule;
    rule.style.opacity = String(Math.round((1 + Math.cos((2 * Math.PI * ((ms as number) % 2000)) / 2000)) / 2 * 1000) / 1000);
    return (getComputedStyle(document.querySelector(s as string)!, (ps as string) || null) as any)[p as string] as string;
  }, [sel, prop, t, pseudo || '', PULSE_STYLE_ID] as const);
}

// 앱의 알림을 세운다(첫 탭의 도구). 맥박 묶음이 실리고 규칙이 선다.
async function raiseAttn(page: Page, wait = true) {
  const id = await page.evaluate(() => {
    const a = (window as any).app;
    const tid = (document.querySelector('#area .pn-tab[data-toolid]') as HTMLElement).dataset.toolid!;
    a.testing.attn.set(tid, { reason: 'e2e' });
    a.testing.attnRefresh();
    return tid;
  });
  if (wait) await expect.poll(() => page.evaluate((i) => !!document.getElementById(i), PULSE_STYLE_ID), { message: '맥박 규칙이 서지 않는다' }).toBe(true);
  return id;
}

test.describe('주의 표식의 맥박', () => {
  // V-ATP-1 (PERF 5.3 개정): 일곱 자리 전부의 겹이 맥박 규칙을 따른다. CSS 애니메이션은 남지 않는다.
  test('일곱 자리 전부가 맥박 규칙을 따르고 CSS 애니메이션이 없다', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);

    for (const [name, sel, , pseudo] of TARGETS) {
      expect(await sampleAt(page, sel, 'opacity', 1000, pseudo), `${name}: 골에서 사라지지 않는다`).toBe('0');
      expect(await sampleAt(page, sel, 'opacity', 0, pseudo), `${name}: 마루에서 보이지 않는다`).toBe('1');
      // 겹(요소 + 그 pseudo)에 걸린 애니메이션만 본다 — 칸 안의 다른 요소(작업 중 표시 등)는 이 시험의 대상이 아니다.
      const got = await page.evaluate(([s, ps]) => {
        const el = document.querySelector(s as string)!;
        const mine = el.getAnimations({ subtree: true }).filter((a) => {
          const fx = a.effect as KeyframeEffect;
          return fx.target === el && (fx.pseudoElement || '') === ps;
        });
        return {
          anims: mine.map((a) => (a as CSSAnimation).animationName || 'web-animation'),
          willChange: getComputedStyle(el, (ps as string) || null).willChange,
        };
      }, [sel, pseudo || ''] as const);
      expect(got.anims, `${name}: 겹에 CSS 애니메이션이 남았다 — 화면 주사율로 프레임을 만든다`).toEqual([]);
      expect(got.willChange, `${name}: 겹이 합성 레이어가 아니다 — opacity 를 바꿀 때마다 다시 칠한다`).toBe('opacity');
    }
  });

  // V-ATP-2 · V-ATP-5
  test('표식이 사라졌다 돌아오고, 그 사이 크기는 그대로다', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);

    for (const [name, sel, prop, pseudo] of TARGETS) {
      const peak = await sampleAt(page, sel, prop, 0, pseudo);
      const trough = await sampleAt(page, sel, prop, 1000, pseudo);
      expect(trough, `${name}: 1초 뒤에도 표식이 그대로다`).not.toBe(peak);
      // 2초 뒤에는 처음 모습으로 돌아온다 (FR-ATP-1·7).
      expect(await sampleAt(page, sel, prop, 2000, pseudo), `${name}: 돌아오지 않는다`).toBe(peak);

      // FR-ATP-4: 색만 잃고 자리는 지킨다.
      const box = async (t: number) => {
        await sampleAt(page, sel, prop, t, pseudo);
        return page.evaluate((s) => {
          const r = document.querySelector(s as string)!.getBoundingClientRect();
          return [Math.round(r.width), Math.round(r.height)];
        }, sel);
      };
      expect(await box(1000), `${name}: 표식이 사라진 순간 크기가 변했다`).toEqual(await box(0));
    }
  });

  // V-ATP-3: 글자는 어느 시점에도 읽을 수 있다 (D-2).
  test('맥박이 글자색을 건드리지 않는다', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);
    for (const sel of ['#area .pn .pn-tab', '#attn-badge',
      '.sb-tab[data-panel="windows"] .sb-tab-badge']) {
      const at0 = await sampleAt(page, sel, 'color', 0);
      const at1 = await sampleAt(page, sel, 'color', 1000);
      expect(at1, `${sel}: 글자색이 흔들린다`).toBe(at0);
      // 사라지는 색이 아니다 — 투명이면 읽을 수 없다.
      expect(at1).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    }
  });

  // ATTENTION_FIRING_SRS V-ATV-3: 활성이면서 알람인 탭. 알람이 활성 표시를
  // 빼앗으면 맥박의 반주기 동안 어느 탭이 열려 있는지 알 수 없게 된다.
  test('활성 탭의 알람은 활성 배경을 지우지 않는다 (V-ATV-3)', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);
    await page.evaluate(() => document.querySelector('#area .pn .pn-tab')!.classList.add('active'));

    const sel = '#area .pn .pn-tab';
    // 밑줄은 숨쉰다.
    const peak = await sampleAt(page, sel, 'opacity', 0, '::before');
    const trough = await sampleAt(page, sel, 'opacity', 1000, '::before');
    expect(trough, '밑줄이 맥박하지 않는다').not.toBe(peak);
    expect(await sampleAt(page, sel, 'boxShadow', 0, '::before'), '겹이 밑줄을 그리지 않는다').toContain('inset');
    // 배경은 어느 위상에서도 활성 색 그대로다.
    const bg0 = await sampleAt(page, sel, 'backgroundColor', 0);
    const bg1 = await sampleAt(page, sel, 'backgroundColor', 1000);
    expect(bg1, '활성 배경이 맥박에 실려 사라진다').toBe(bg0);
    expect(bg1).not.toMatch(/rgba\(0, 0, 0, 0\)/);
  });

  // V-ATP-6: 링이 면마다 다른 두께로 보이던 결함의 재발 방지 (FR-ATP-8).
  //
  // 원인은 링이 **두 곳**에서 나온 것이었다 — 2px 테두리와 안쪽 2px 그림자.
  // 안쪽 그림자는 요소의 배경 층에 그려져 자식(탭 줄·터미널)이 덮으므로, 덮이는
  // 정도가 면마다 달랐다(실측 위 2px·왼쪽 3px·아래 4px). 링의 출처가 하나이고
  // 그것이 자식 위에 떠 있는지를 본다.
  test('분할 칸의 링은 자식 위에 뜬 겹 하나에서만 나온다', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);
    const got = await page.evaluate(() => {
      const pn = document.querySelector('#area .pn')!;
      const own = getComputedStyle(pn);
      const ring = getComputedStyle(pn, '::after');
      return {
        ownShadow: own.boxShadow, ownBorder: own.borderTopColor,
        ringShadow: ring.boxShadow, pos: ring.position,
        events: ring.pointerEvents, z: ring.zIndex,
      };
    });
    expect(got.ringShadow, '겹이 링을 그리지 않는다').toContain('inset');
    expect(got.pos).toBe('absolute');
    expect(got.events, '겹이 클릭을 먹는다').toBe('none');
    expect(Number(got.z)).toBeGreaterThan(30);
    // 두 번째 출처가 없어야 한다.
    expect(got.ownShadow, '요소 자신이 또 링을 그린다').not.toContain('inset');
  });

  // V-ATP-4 (PERF 5.3 개정): 알람이 걷히면 맥박 타이머가 멎고 규칙이 사라진다 — 합성 레이어도 놓는다.
  test('알람이 걷히면 맥박도 없다', async ({ page }) => {
    await waitForInit(page);
    const id = await raiseAttn(page);
    await page.evaluate((t) => { const a = (window as any).app; a.testing.attnClear(t); a.testing.attnRefresh(); }, id);
    expect(await page.evaluate((i) => !!document.getElementById(i), PULSE_STYLE_ID), '알람이 걷혔는데 맥박 규칙이 남았다').toBe(false);
  });

  // PERF 5.3 (FR-ACT-3 · NFR-ACT-2): 맥박은 2초 주기로 사라졌다 돌아오고, 갱신은 초당 10회 이하다.
  test('맥박은 2초 주기로 돌고 초당 10회 이하로 갱신한다', async ({ page }) => {
    await waitForInit(page);
    await raiseAttn(page);
    // 규칙의 값은 사건을 내지 않는다 — 프레임마다 읽어 바뀐 횟수를 센다(타이머보다 프레임이 잦다).
    const got = await page.evaluate(([id, ms]) => new Promise<number[]>((res) => {
      const rule = (document.getElementById(id as string) as HTMLStyleElement).sheet!.cssRules[0] as CSSStyleRule;
      const seen: number[] = [];
      let prev = rule.style.opacity;
      const end = performance.now() + (ms as number);
      const step = () => {
        if (rule.style.opacity !== prev) { prev = rule.style.opacity; seen.push(Number(prev)) }
        if (performance.now() < end) requestAnimationFrame(step); else res(seen);
      };
      requestAnimationFrame(step);
    }), [PULSE_STYLE_ID, PULSE_WATCH_MS] as const);
    expect(got.length, '맥박이 돌지 않는다').toBeGreaterThan(0);
    expect(got.length, '갱신이 너무 잦다').toBeLessThanOrEqual(PULSE_MAX_PER_S * PULSE_WATCH_MS / 1000);
    expect(Math.min(...got), '한 주기 안에 사라지지 않는다').toBeLessThan(0.1);
    expect(Math.max(...got), '한 주기 안에 돌아오지 않는다').toBeGreaterThan(0.9);
  });

  // UX_BATCH11_SRS TC-APC-1 (PERF 5.3 개정): 요소 자신은 움직이지 않는다 — 변수는 겹의 opacity 에만 쓰인다.
  test('맥박은 겹의 opacity 하나만 움직인다 (TC-APC-1)', async ({ page }) => {
    await waitForInit(page);
    await markAll(page);
    for (const [name, sel, , pseudo] of TARGETS) {
      await sampleAt(page, sel, 'opacity', 1000, pseudo);
      const own = await page.evaluate((s) => getComputedStyle(document.querySelector(s as string)!).opacity, sel);
      expect(own, `${name}: 요소 자신이 사라진다`).toBe('1');
    }
  });

  // UX_BATCH11_SRS TC-APC-3 · FR-ATP-5 (PERF 5.3 개정): 움직임을 줄이면 맥박 타이머가 돌지 않고 표식은 늘 보인다.
  test('움직임을 줄이면 맥박이 없고 표식이 보인다 (TC-APC-3)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await waitForInit(page);
    await raiseAttn(page, false);
    await markAllNoPulse(page);
    // **예외 (`TEST-16`)**: 맥박 규칙이 **서지 않음**을 잰다 — 섰다면 묶음을 실은 뒤 곧바로 섰다.
    await page.waitForTimeout(PULSE_WATCH_MS / 4);
    expect(await page.evaluate((i) => !!document.getElementById(i), PULSE_STYLE_ID), '맥박이 돈다').toBe(false);
    for (const [name, sel, , pseudo] of TARGETS) {
      const op = await page.evaluate(([s, ps]) => getComputedStyle(document.querySelector(s as string)!, ps as string).opacity, [sel, pseudo || ''] as const);
      expect(op, `${name}: 표식이 보이지 않는다`).toBe('1');
    }
  });
});
