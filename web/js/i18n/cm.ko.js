/**
 * Otterminal — 문구 카탈로그 조각 `cm`·`ko` (PERF_OPTIMIZATION_SRS D-46). `[cm]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('cm')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `ko.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('ko', {
  // ── editor ──
  'editor.save_offline': '{what} — 서버와 연결이 끊겨 있습니다. 고친 내용은 이 탭에 남아 있습니다. 다시 연결되면 저장하세요',
  'editor.goto_placeholder': '줄[:열] (1–{n})',
  'editor.lsp_need_runtime': '{name} {이가} 필요합니다',
  'editor.lsp_need_target': '이 플랫폼({name})용 배포본이 없습니다',
  'editor.lsp_need_tool': '이 PC 에 {name} {이가} 없어 받을 수 없습니다. {name} {을를} 먼저 설치하세요',
  'editor.lsp_not_fetched': '아직 받지 않았습니다',
  'editor.lsp_path_gone': '이 경로에 파일이 없습니다',
  'editor.lsp_path_noexec': '실행할 수 있는 파일이 아닙니다',
  'editor.lsp_path_save_fail': '경로를 저장하지 못했습니다',
  'editor.lsp_path_unused': '{why}. 이 경로를 쓰지 않습니다',
  'editor.lsp_path_used': '이 경로를 씁니다',
});
