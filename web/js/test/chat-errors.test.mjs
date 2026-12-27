import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { load } from './harness.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const codesIn = (p, prefix) => [...read(p).matchAll(/pub const CODE_\w+: &str = "(\w+)"/g)].map((m) => m[1]).filter((c) => c.startsWith(prefix));
const REASON_IN_BODY = ['edge_config_invalid'];

function catalog(locale) {
  const ctx = load(['core/i18n.js', 'core/api.js', `i18n/${locale}.js`, `i18n/chat.${locale}.js`], { expose: ['I18N'], globals: { MS_PER_SEC: 1000 } });
  ctx.I18N.locale = locale;
  return ctx;
}
const fail = (code, message, status = 400) => ({ ok: false, status, data: { code, message }, text: '', headers: { get: () => code } });

for (const locale of ['ko', 'en']) {
  test(`FR-UQF-189·190 채팅·간선의 오류 코드마다 ${locale} 문구가 있다`, () => {
    const { I18N } = catalog(locale);
    const codes = [...codesIn('rust/crates/webserver/apierr/src/codes.rs', 'chat_'), ...codesIn('rust/crates/shared/edge/src/codes.rs', 'edge_')];
    assert.ok(codes.length > 30, String(codes.length));
    const missing = codes.filter((c) => !REASON_IN_BODY.includes(c) && typeof I18N._cat[locale]['err.' + c] !== 'string');
    assert.deepEqual(missing, []);
  });

  test(`FR-UQF-180·189·190 ${locale} 문구에 데몬의 원문이 섞이지 않는다`, () => {
    const { apiErrText } = catalog(locale);
    for (const [code, raw] of [['chat_bad_request', 'open'], ['chat_too_large', 'too_large: text'], ['chat_rate_limited', 'rate_limited: 6354739eb39211fe'],
      ['edge_port_closed', 'node port is not listening'], ['edge_addr_required', 'addr required'],
      ['edge_unreachable', 'Post "https://127.0.0.1:1/edge/v1/pair": dial tcp: connection refused']]) {
      const s = apiErrText(fail(code, raw), 'x');
      assert.ok(s && !s.includes(raw) && !s.includes(code), `${code}: ${s}`);
    }
  });
}

test('FR-UQF-190 노드 설정 값의 거절은 서버가 적은 사유를 보인다', () => {
  assert.equal(catalog('ko').apiErrText(fail('edge_config_invalid', '포트는 1~65535 입니다'), 'x'), '포트는 1~65535 입니다');
});
