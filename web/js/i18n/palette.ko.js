/**
 * Otterminal — 문구 카탈로그 조각 `palette`·`ko` (PERF_OPTIMIZATION_SRS D-46). `[palette]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('palette')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `ko.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('ko', {
  'palette.help': '> 명령 · @ 에이전트 · # 채팅방 · : 줄 · % 내용 (in:*.ts)',
  'palette.win': '창',
  'palette.win_repo': '저장소',
  'palette.win_chat': '채팅',
  'palette.more': '더 있습니다 — 더 좁혀 찾으세요',
  'palette.more_n': '{n}개 더 — 더 좁혀 찾으세요',
  'palette.more_prefix': '{n}개 더 — 더 좁혀 찾거나 {prefix} 기호로 시작해 이 구역만 보세요',
  'palette.count': '결과 {n}개',
  'palette.searching': '찾는 중…',
  'palette.grep_hint': '찾을 말을 입력하세요 (예: %TODO in:*.ts)',
  'palette.no_agent': '에이전트가 없습니다',
  'palette.no_chat': '들어가 있는 채팅방이 없습니다',
  'palette.no_editor': '열린 편집기가 없습니다',
  'palette.line_hint': '줄 번호를 입력하세요 (예: 12 또는 12:4)',
  'palette.line_go': '{n} 줄로 가기',
  'palette.no_root': '찾을 폴더를 알 수 없습니다',
  'palette.resume_all': '끊긴 세션 모두 이어 열기',
  'palette.sec_cmd': '명령',
  'palette.sec_tab': '창·탭',
  'palette.sec_agent': '에이전트',
  'palette.sec_file': '파일',
  'palette.sec_setting': '설정',
  'palette.sec_chat': '채팅방',
  'palette.sec_line': '줄 이동',
  'palette.sec_grep': '내용',
});
