import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

import { APIRequestContext, Page } from '@playwright/test';

import { test, expect, JSON_HDR, waitForInit, waitShellReady } from './fixtures';
import { isWin, otterctl } from './osenv';

type Note = { agent: string; what: string; text?: string; args?: string[]; codexHome?: string };

const SCRIPT = resolve('e2e/fake-agent.mjs');
const NPM_CODEX = 'node_modules/@openai/codex/bin';
const SYSTEM_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const RC_FILES = ['.zshrc', '.bash_profile'];
const AGENTS = [
  { agent: 'codex', tool: 'Bash', injected: /^hooks\.Stop=\[/ },
  { agent: 'omp', tool: 'bash', injected: /^-e$/ },
  { agent: 'pi', tool: 'bash', injected: /^-e$/ },
];
const POSIX_SHELLS = [
  { shell: 'zsh', start: 'ZDOTDIR="$OTTERMINAL_HOME/bin/zdotdir" zsh -l' },
  { shell: 'bash', start: 'bash --rcfile "$OTTERMINAL_HOME/bin/bash-hook.sh"' },
];
const SHELLS = isWin
  ? [{ shell: 'PowerShell', start: '' }]
  : POSIX_SHELLS.filter(({ shell }) => ['/bin', '/usr/bin'].some((d) => existsSync(join(d, shell))));

function install(home: string) {
  const bin = join(home, 'fake-bin');
  const dir = join(home, 'fake-agent');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const { agent } of AGENTS) {
    writeFileSync(join(bin, agent), `#!/bin/sh\nexec '${process.execPath}' '${SCRIPT}' '${dir}' ${agent} "$@"\n`, { mode: 0o755 });
    writeFileSync(join(bin, agent + '.cmd'), `@"${process.execPath}" "${SCRIPT}" "${dir}" ${agent} %*\r\n`);
  }
  mkdirSync(join(bin, NPM_CODEX), { recursive: true });
  const load = `process.argv.splice(2, 0, ${JSON.stringify(dir)}, 'codex');\nimport(require('url').pathToFileURL(${JSON.stringify(SCRIPT)}).href);\n`;
  writeFileSync(join(bin, NPM_CODEX, 'codex.js'), load);
  for (const rc of RC_FILES) writeFileSync(join(home, 'tool-home', rc), `export PATH="${bin}:${SYSTEM_PATH}"\n`);
  const log = join(dir, 'log.jsonl');
  const notes = (): Note[] => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  return {
    notes,
    texts: (what: string) => notes().filter((n) => n.what === what).map((n) => n.text ?? ''),
    order: () => notes().filter((n) => n.what === 'user' || n.what === 'end').map((n) => `${n.what} ${n.text}`),
  };
}

test.afterEach(({ otterServer }) => {
  for (const rc of RC_FILES) rmSync(join(otterServer.home, 'tool-home', rc), { force: true });
});

const firstTool = (page: Page): Promise<string> => page.evaluate(() => (window as any).app.ws.windows[0].layout.tabs[0].toolId);
const cardOf = (page: Page, tool: string) => page.locator(`#agents-panel .ag-card[data-toolid="${tool}"]`);
const indexOf = (lines: string[], head: string, text: string) => lines.findIndex((l) => l.startsWith(head) && l.includes(text));

async function type(page: Page, text: string) {
  await page.locator('#area .pn.focused .xterm-helper-textarea').first().focus();
  await page.keyboard.type(text);
}

async function open(page: Page) {
  await waitForInit(page);
  await waitShellReady(page);
  await page.evaluate(() => (window as any).app.agents.setAgentsPanelOpen(true));
  return firstTool(page);
}

async function post(request: APIRequestContext, path: string, data: Record<string, unknown>) {
  const r = await request.post(path, { headers: JSON_HDR, data });
  expect(r.ok(), await r.text()).toBe(true);
  return r.json();
}

const addAsUser = (page: Page, id: string, titles: string[]) =>
  page.evaluate(async ([tool, headers, list]) => {
    for (const title of list) await fetch('/api/todos/change', { method: 'POST', headers, body: JSON.stringify({ id: tool, op: 'add', title }) });
  }, [id, JSON_HDR, titles] as const);

for (const { shell, start } of SHELLS) {
  for (const { agent, tool, injected } of AGENTS) {
    test(`V-AGP-1 (FR-AGP-1·20·41·42·45): ${shell} 에서 띄운 ${agent} 의 상태와 메시지가 화면에 맞게 나온다`, async ({ page, request, otterServer }) => {
      const fake = install(otterServer.home);
      const id = await open(page);
      const send = async (message: string) => (await post(request, '/api/tools/message', { to: id, from: '', message })).delivery;
      const state = cardOf(page, id).locator('.ag-state');
      const screen = page.locator('#area .pn.focused .xterm-rows');

      if (start) await type(page, start + '\n');
      await waitShellReady(page);
      await type(page, `${agent} --model "two words"\n`);
      await expect(screen).toContainText(`fake ${agent} ready`, { timeout: 20000 });
      const args = fake.notes().find((n) => n.what === 'start')!.args!;
      expect(args.slice(-2)).toEqual(['--model', 'two words']);
      expect(args.slice(0, -2).some((a) => injected.test(a))).toBe(true);

      const isCodex = agent === 'codex';
      if (isCodex) expect(await send('early-msg')).toBe('held');

      await type(page, 'HOLD one\n');
      await expect(state).toContainText('작업 중', { timeout: 15000 });
      await expect(state).toContainText(tool);
      await expect(cardOf(page, id).locator('.ag-detail')).toHaveText('npm test');
      await type(page, 'go\n');
      if (isCodex) await expect.poll(() => indexOf(fake.order(), 'end', 'early-msg'), { timeout: 20000 }).toBeGreaterThan(0);
      await expect(state).toContainText('완료', { timeout: 15000 });

      await type(page, 'draft-');
      expect(await send('idle-msg')).toBe('queued');
      await expect.poll(() => indexOf(fake.order(), 'end', 'idle-msg'), { timeout: 20000 }).toBeGreaterThan(0);
      await expect(screen).toContainText('idle-msg');
      await type(page, 'kept\n');
      await expect.poll(() => fake.texts('line').at(-1)).toBe('draft-kept');
      await expect.poll(() => indexOf(fake.order(), 'end', 'draft-kept')).toBeGreaterThan(0);
      await expect(state).toContainText('완료');

      await type(page, 'HOLD STEPS\n');
      await expect(state).toContainText('작업 중');
      expect(await send('busy-msg')).toBe('queued');
      await addAsUser(page, id, ['first job', 'second job']);
      await type(page, 'go\n');
      await expect.poll(() => indexOf(fake.order(), 'user', 'busy-msg'), { timeout: 20000 }).toBeGreaterThan(0);
      await expect.poll(() => indexOf(fake.order(), 'end', 'HOLD STEPS')).toBeGreaterThan(0);
      const order = fake.order();
      expect(indexOf(order, 'user', 'busy-msg') < indexOf(order, 'end', 'HOLD STEPS')).toBe(!isCodex);
      expect(fake.texts('user').filter((t) => t.includes('-msg'))).toHaveLength(isCodex ? 3 : 2);
      expect(fake.texts('line').filter((t) => t.includes('-msg'))).toEqual([]);

      const jobs = async () => (await (await request.get('/api/todos?id=' + id)).json()).items.map((i: { result: string }) => i.result);
      await expect.poll(jobs, { timeout: 30000 }).toEqual(['finished by ' + agent, 'finished by ' + agent]);
      expect(fake.texts('user').some((t) => t.includes('시작할 수 있는 항목이 남아 있다'))).toBe(true);

      await expect(state).toContainText('완료', { timeout: 15000 });
      await type(page, 'quit\n');
      await expect(cardOf(page, id)).toHaveCount(0, { timeout: 20000 });
    });
  }
}

for (const { agent } of AGENTS) {
  test(`V-AGP-1 (FR-AGP-72): todo delegate --agent ${agent} 가 새 탭에 그 에이전트를 띄우고 결과가 돌아온다`, async ({ page, request, otterServer }) => {
    const fake = install(otterServer.home);
    const id = await open(page);
    const change = (body: Record<string, unknown>) => post(request, '/api/todos/change', { id, from: id, ...body });
    const [item] = (await change({ op: 'add', title: 'delegated work' })).items;
    const mine = async () => (await (await request.get('/api/todos?id=' + id)).json()).items[0];

    await type(page, otterctl('todo', 'delegate', item.id, '--rev', String(item.rev), '--agent', agent) + '\n');
    await expect(page.locator('#area .pn-tab')).toHaveCount(2, { timeout: 20000 });
    await expect.poll(async () => (await mine()).assignee).toBeTruthy();
    const worker = (await mine()).assignee;
    await expect.poll(async () => (await mine()).result, { timeout: 40000 }).toBe('finished by ' + agent);
    expect((await mine()).state).toBe('done');
    await expect(cardOf(page, worker).locator('.ag-state')).toContainText('완료', { timeout: 15000 });
    expect(fake.notes().filter((n) => n.what === 'start').map((n) => n.agent)).toEqual([agent]);
  });
}
