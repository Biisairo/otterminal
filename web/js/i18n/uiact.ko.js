/**
 * Otterminal — 문구 카탈로그 조각 `uiact`·`ko` (PERF_OPTIMIZATION_SRS D-46). `[uiact]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('uiact')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `ko.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('ko', {
  'close.todo_left': '남은 할 일 {n}개',
  'close.more': '외 {n}개',
  'close.loss': '닫으면 실행 중인 {n}개가 끝납니다. 백그라운드로 보내면 계속 돕니다.',
  // ── attn ──
  'attn.clear_all': '모두 제거',
  'attn.reason_idle': '작업 멈춤',
  'attn.title': '주의 알림 {n}',
  'core.name_cut': '이름이 길어 {n}자로 줄였습니다',
  'core.window_closed_elsewhere': '다른 화면이 창을 닫았습니다 — {name}',
  'core.q_close_tabs.other': '탭 {total}개를 닫습니다. 그중 {n}개에서 프로세스가 실행 중입니다.',
  'core.term_menu_copy': '복사',
  'core.term_menu_copy_no': '선택한 글자가 없습니다',
  'core.term_menu_find': '찾기',
  'core.term_menu_paste': '붙여넣기',
  'core.term_menu_paste_denied': '클립보드 읽기가 거절됐습니다',
  'core.term_menu_paste_no': '이 브라우저에서는 클립보드를 읽을 수 없습니다 — Ctrl/Cmd+V 를 쓰세요',
  'core.term_menu_select_all': '모두 선택',
  'resume.fail': '이어 열기 실패',
  'resume.none': '끊긴 세션이 없습니다',
  'resume.done': '복구: 재개 {ok} · 건너뜀 {skip} · 실패 {fail}',
  'resume.force': '계속',
  'resume.q_force': '이 셸에 에이전트가 없는지 확인할 수 없습니다. 화면을 확인했으면 계속하세요.',
  'resume.r_bad_session': '세션 id 형식이 맞지 않음',
  'resume.r_busy': '셸에서 다른 프로그램이 도는 중',
  'resume.r_no_agent': '에이전트를 모름',
  'resume.r_no_resume': '재개 방법이 없는 에이전트',
  'resume.r_no_session': '세션 id 가 없음',
  'resume.r_no_tool': '도구가 없음',
  'resume.r_failed': '셸에 넣지 못함',
  'resume.r_other': '그 밖의 사유',
  'resume.r_recovering': '방금 재개함',
  'resume.r_running_elsewhere': '다른 곳에서 이미 도는 중',
  'resume.r_running_here': '이미 도는 중',
  'resume.r_unknown': '판정할 수 없음',
  'activity.menu_resume': '이전 세션 이어 열기',
  'activity.menu_resume_wait': '이어 열 세션이 있는지 확인하는 중입니다',
  'activity.menu_resume_none': '이 탭에는 이어 열 에이전트 세션이 없습니다',
  'activity.menu_resume_fail': '이어 열 세션을 확인하지 못했습니다',
});
