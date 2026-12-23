/**
 * Otterminal — 문구 카탈로그 조각 `uiact`·`ko` (PERF_OPTIMIZATION_SRS D-46). `[uiact]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('uiact')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `ko.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('ko', {
  // ── attn ──
  'attn.clear_all': '모두 제거',
  'attn.reason_idle': '작업 멈춤',
  'attn.title': '주의 알림 {n}',
  'runs.resume_fail': '이어 열기 실패',
  'runs.resume_none': '끊긴 세션이 없습니다',
  'activity.menu_resume': '이전 세션 이어 열기',
  'activity.menu_resume_wait': '이어 열 세션이 있는지 확인하는 중입니다',
  'activity.menu_resume_none': '이 탭에는 이어 열 에이전트 세션이 없습니다',
  'activity.menu_resume_fail': '이어 열 세션을 확인하지 못했습니다',
});
