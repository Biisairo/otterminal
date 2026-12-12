import { Page } from '@playwright/test';

import { test, expect, waitForInit } from './fixtures';

// 브라우저 쪽 전역 렉시컬 바인딩 (classic script 의 최상위 `const`).
declare const OpenUrl: { handle: (url: string) => void };

// ACCESSIBILITY_BASELINE_SRS §5.1 — TC-A11Y-8·9 (FR-A11Y-18 / M7 `UX-3`).
//
// **재는 것은 "속성이 있다" 가 아니다.** `role="dialog"` 를 붙이는 것은 한 줄이고,
// 그것만으로는 키보드 사용자가 모달을 벗어나지 않는다는 보장이 생기지 않는다.
// 그래서 세 가지를 **동작으로** 단정한다: ① 열면 포커스가 안으로 들어간다
// ② `Tab` 이 밖으로 나가지 않는다 ③ 닫으면 **연 컨트롤로** 돌아간다.
//
// 중첩은 실제 경로로 잡는다 (`03` 이 미확인으로 남긴 항목): 설정 모달의 Access
// 탭에서 자기 주소를 자르는 목록을 저장하면 `.acl-confirm`(`UIKit.modal`)이 설정
// 모달 **위에** 뜬다 — 이 저장소에서 확인된 유일한 결정적 중첩이다
// (`settings-access.js` 의 `init`).

/** 설정 모달을 연다. 연 컨트롤이 `#settings-btn` 인 것이 복귀의 기준이다. */
async function openSettings(page: Page) {
  await page.click('#settings-btn');
  await expect(page.locator('#area #modal')).toBeVisible();
}

/**
 * 지금 포커스를 가진 요소의 신원. 깊은 비교가 아니라 **자리**를 본다.
 *
 * 포커스는 **다음 프레임**에 올 수 있다 — `UIKit.modal` 의 `focusDefault` 가
 * 그렇게 적혀 있다(붙기 전에는 `focus()` 가 아무 일도 하지 않으므로 프레임을
 * 넘긴다). 그러므로 한 번 읽고 단정하지 않고 **폴링한다**.
 */
test.describe('접근성 — 모달의 시맨틱과 포커스 (FR-A11Y-18 / UX-3)', () => {
  test('TC-A11Y-8b: 탭 줄이 tablist 이고 선택이 상태로 드러난다', async ({ page }) => {
    await waitForInit(page);
    await openSettings(page);

    await expect(page.locator('.modal-tabs')).toHaveAttribute('role', 'tablist');
    const tabs = page.locator('.modal-tabs .mtab');
    const n = await tabs.count();
    expect(n).toBeGreaterThan(5);

    // 전부 `tab` 이고, **선택된 것이 정확히 하나**다. 색만으로 선택을 말하면
    // 스크린리더에는 아무 것도 전달되지 않는다.
    const roles = await tabs.evaluateAll((els) => els.map((e) => ({
      role: e.getAttribute('role'),
      sel: e.getAttribute('aria-selected'),
      controls: e.getAttribute('aria-controls'),
      active: e.classList.contains('active'),
    })));
    for (const r of roles) expect(r.role, JSON.stringify(r)).toBe('tab');
    expect(roles.filter((r) => r.sel === 'true')).toHaveLength(1);
    // `aria-selected` 가 `.active` 와 **같은 것을 말해야** 한다 — 갈라지면 화면과
    // 접근성 트리가 다른 탭을 가리킨다.
    for (const r of roles) expect(r.sel === 'true', JSON.stringify(r)).toBe(r.active);
    // 가리키는 패널이 실재해야 한다.
    for (const r of roles) {
      expect(r.controls, JSON.stringify(r)).toBeTruthy();
      await expect(page.locator('#' + r.controls)).toHaveCount(1);
    }
  });

});

// DESIGN_TOKENS_SRS §3.9 — TC-TOK-21 (FR-TOK-40~42 / M7 `UX-16` 나머지 절반).
//
// **골격이 한 벌인가**를 일곱을 전부 열어 잰다. 이름(`ui-modal`)만 보면 클래스를
// 붙이고 옛 규칙을 그대로 둔 채 통과할 수 있으므로 **계산값**도 본다 — 백드롭이
// 토큰의 값이고, 상자의 반경·배경이 키트의 값(D-TOK-10: `--bg` · 8px)이다.
// 옛 규칙이 남아 키트를 다시 덮으면 여기서 드러난다.

/** 열린 오버레이·상자의 클래스와 계산값. `overlay` 는 오버레이 선택자, `box` 는 상자. */
const skeleton = (page: Page, overlay: string, box: string) => page.evaluate(([ov, bx]) => {
  const o = document.querySelector(ov) as HTMLElement | null;
  const b = document.querySelector(bx) as HTMLElement | null;
  if (!o || !b) return null;
  const root = getComputedStyle(document.documentElement);
  const cs = getComputedStyle(o), cb = getComputedStyle(b);
  // 토큰의 값을 같은 방법(계산값)으로 읽는다 — 문자열 비교가 표기에 매이지 않게
  // 임시 요소에 칠해서 읽는다.
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--backdrop);color:var(--bg)';
  document.body.appendChild(probe);
  const pcs = getComputedStyle(probe);
  const backdrop = pcs.backgroundColor, bg = pcs.color;
  probe.remove();
  return {
    ovIsKit: o.classList.contains('ui-modal'),
    ovBg: cs.backgroundColor, backdrop,
    ovBlur: cs.backdropFilter || (cs as any).webkitBackdropFilter || '',
    boxIsKit: b.classList.contains('ui-modal-box'),
    boxRadius: cb.borderTopLeftRadius, boxBg: cb.backgroundColor, bg,
    rootHasBackdrop: !!root.getPropertyValue('--backdrop').trim(),
  };
}, [overlay, box]);

test.describe('모달 골격 — 다섯이 한 벌이다 (FR-TOK-40~42 / UX-16 · FR-ACT-2 개정)', () => {
  /** 다섯 골격: 이름 · 여는 법 · 오버레이 · 상자 · 닫는 법. */
  const SKELETONS: { name: string; overlay: string; box: string;
    open: (page: Page) => Promise<void>; close: (page: Page) => Promise<void> }[] = [
    { name: '확인창', overlay: '.confirm-overlay', box: '.confirm-overlay .confirm-box',
      open: async (p) => { await p.evaluate(() => { void (window as any).app.testing.confirmClose('골격 검사') }) },
      close: async (p) => { await p.click('.confirm-overlay .confirm-cancel') } },
    // UIUX_OVERHAUL_SRS FR-ACT-2: 백그라운드와 Runs 가 이 목록을 떠났다 —
    // 모달이 아니라 활동 패널의 구역이다 (`DESIGN_TOKENS_SRS` TC-TOK-21 개정).
    { name: 'git 확인창', overlay: '#git-confirm', box: '#git-confirm .gc-box',
      open: async (p) => { await p.evaluate(async () => {
        await (window as any).app.testing.loadScreen('git');
        (window as any).GitConfirm.open({ action: 'discard', title: '골격 검사', targets: ['a.txt'], run: async () => ({ ok: true }) });
      }) },
      close: async (p) => { await p.click('#git-confirm .gc-cancel') } },
    { name: 'git 다이얼로그', overlay: '.git-dialog', box: '.git-dialog .git-dialog-box',
      open: async (p) => { await p.evaluate(async () => {
        await (window as any).app.testing.loadScreen('git');
        (window as any).GitDialog.open({ action: 'probe', title: '골격 검사', body: '본문', runLabel: '실행', run: () => ({ ok: true }) });
      }) },
      close: async (p) => { await p.click('.git-dialog .git-dialog-cancel') } },
    { name: '키트', overlay: '.ui-modal.tok-probe', box: '.ui-modal.tok-probe .ui-modal-box',
      open: async (p) => { await p.evaluate(() => {
        // `UIKit` 은 클래식 스크립트의 최상위 `const` 라 `window` 에 없다 — 전역 렉시컬 스코프에서 읽는다.
        const K = new Function('return UIKit')();
        const m = K.modal({ title: '골격 검사', cls: 'tok-probe', actions: [{ label: '닫기', kind: 'primary' }] });
        document.body.appendChild(m.el);
      }) },
      close: async (p) => { await p.keyboard.press('Escape') } },
  ];

  test('TC-TOK-21: 열린 오버레이는 전부 .ui-modal 이고 상자는 키트의 값으로 그려진다', async ({ page }) => {
    await waitForInit(page, { clearLocalStorage: true });
    const bad: string[] = [];
    for (const k of SKELETONS) {
      await k.open(page);
      await expect(page.locator(k.box), `${k.name} 이 열리지 않았다`).toBeVisible({ timeout: 10000 });
      const s = await skeleton(page, k.overlay, k.box);
      expect(s, `${k.name}: 오버레이·상자를 찾지 못했다`).not.toBeNull();
      if (!s!.rootHasBackdrop) bad.push(`${k.name}: --backdrop 토큰이 없다`);
      if (!s!.ovIsKit) bad.push(`${k.name}: 오버레이에 ui-modal 이 없다`);
      if (s!.ovBg !== s!.backdrop) bad.push(`${k.name}: 백드롭 ${s!.ovBg} ≠ --backdrop ${s!.backdrop}`);
      if (!/blur\(2px\)/.test(s!.ovBlur)) bad.push(`${k.name}: backdrop-filter 가 blur(2px) 가 아니다 (${s!.ovBlur || '없음'})`);
      if (!s!.boxIsKit) bad.push(`${k.name}: 상자에 ui-modal-box 가 없다`);
      if (s!.boxRadius !== '8px') bad.push(`${k.name}: 상자 반경 ${s!.boxRadius} ≠ 8px`);
      if (s!.boxBg !== s!.bg) bad.push(`${k.name}: 상자 배경 ${s!.boxBg} ≠ --bg ${s!.bg}`);
      await k.close(page);
      await expect(page.locator(k.box), `${k.name} 이 닫히지 않았다`).toBeHidden({ timeout: 5000 });
    }
    expect(bad).toEqual([]);
  });
});

// ACCESSIBILITY_BASELINE_SRS §5.1 — TC-A11Y-15 (FR-A11Y-30 / D-A11Y-13).
//
// **재는 것은 "화살표가 듣는다" 만이 아니다.** 길을 더하면서 **이미 있던 길을
// 빼앗지 않았는가** 를 함께 단정한다 — `roving` 을 그대로 걸면 `tabindex` 가 한
// 자리로 모여 `Tab` 으로 버튼 사이를 오가던 길이 사라진다 (D-A11Y-13).
test.describe('접근성 — 버튼 줄의 화살표 이동 (FR-A11Y-30)', () => {
  /** 액션 버튼 둘을 가진 대화상자. `OpenUrl` 이 이 저장소에서 가장 짧은 경로다. */
  async function openDialog(page: Page) {
    // classic script 의 최상위 `const` 는 `window` 에 붙지 않는다 — 이름으로
    // 직접 부른다 (`slot-title-boundary.spec.ts` 가 `THEMES` 를 쓰는 것과 같다).
    await page.evaluate(() => (window as any).app.testing.loadScreen('remote'));
    await page.evaluate(() => OpenUrl.handle('https://example.com/'));
    await expect(page.locator('.ui-modal-foot .ui-btn').first()).toBeVisible({ timeout: 10000 });
  }

  /** 지금 포커스를 가진 버튼이 액션 줄에서 몇 번째인가. 밖이면 -1. */
  const focusedIdx = (page: Page) => page.evaluate(() => {
    const btns = [...document.querySelectorAll('.ui-modal-foot .ui-btn')];
    return btns.indexOf(document.activeElement as Element);
  });

  test('TC-A11Y-15a: 좌우 화살표가 버튼 사이를 옮기고 끝에서 멈춘다', async ({ page }) => {
    await waitForInit(page);
    await openDialog(page);

    const n = await page.locator('.ui-modal-foot .ui-btn').count();
    expect(n).toBeGreaterThanOrEqual(2);

    // 포커스는 다음 프레임에 온다 (`focusDefault`) — 폴링한다.
    await expect.poll(() => focusedIdx(page), { timeout: 10000 }).toBeGreaterThanOrEqual(0);

    await page.keyboard.press('Home');
    await expect.poll(() => focusedIdx(page)).toBe(0);

    // 첫 버튼에서 왼쪽은 무동작이다 — 끝에서 감싸지 않는다 (`roving` 의 규약).
    await page.keyboard.press('ArrowLeft');
    await expect.poll(() => focusedIdx(page)).toBe(0);

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => focusedIdx(page)).toBe(1);

    await page.keyboard.press('End');
    await expect.poll(() => focusedIdx(page)).toBe(n - 1);

    await page.keyboard.press('ArrowRight');
    await expect.poll(() => focusedIdx(page)).toBe(n - 1);
  });

  // 같은 요구가 드는 자리는 둘이다 (FR-A11Y-30). `gc-actions` 는 `ui-modal-foot`
  // 과 다른 골격이라 한쪽만 걸어도 다른 쪽은 조용히 남는다.
  test('TC-A11Y-15c: git 확인창의 실행·취소도 좌우로 옮겨진다', async ({ page }) => {
    await waitForInit(page);
    await page.evaluate(async () => {
      await (window as any).app.testing.loadScreen('git');
      (window as any).GitConfirm.open({
        action: 'discard', title: '화살표 검사', targets: ['a.txt'], run: async () => ({ ok: true }),
      });
    });
    const btns = page.locator('#git-confirm .gc-actions .ui-btn');
    await expect(btns.first()).toBeVisible({ timeout: 10000 });

    const idx = () => page.evaluate(() => {
      const b = [...document.querySelectorAll('#git-confirm .gc-actions .ui-btn')];
      return b.indexOf(document.activeElement as Element);
    });

    await btns.first().focus();
    await expect.poll(idx).toBe(0);
    await page.keyboard.press('ArrowRight');
    await expect.poll(idx).toBe(1);
    await page.keyboard.press('ArrowLeft');
    await expect.poll(idx).toBe(0);

    // `Tab` 의 길은 그대로다 — FR-PDA-2 가 그 위에 서 있다.
    const tabIdx = await page.evaluate(() =>
      [...document.querySelectorAll('#git-confirm .gc-actions .ui-btn')].map((b) => (b as HTMLElement).tabIndex));
    for (const i of tabIdx) expect(i).not.toBe(-1);

    await page.click('#git-confirm .gc-cancel');
  });

  test('TC-A11Y-15b: Tab 이 여전히 버튼마다 선다 — 길을 빼앗지 않았다', async ({ page }) => {
    await waitForInit(page);
    await openDialog(page);

    // roving tabindex 라면 여기서 하나만 0 이고 나머지가 -1 이 된다 (D-A11Y-13).
    const tabIdx = await page.evaluate(() =>
      [...document.querySelectorAll('.ui-modal-foot .ui-btn')].map((b) => (b as HTMLElement).tabIndex));
    expect(tabIdx.length).toBeGreaterThanOrEqual(2);
    for (const i of tabIdx) expect(i).not.toBe(-1);
  });
});
