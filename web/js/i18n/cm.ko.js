/**
 * Otterminal — 문구 카탈로그 조각 `cm`·`ko` (PERF_OPTIMIZATION_SRS D-46). `[cm]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('cm')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `ko.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('ko', {
  // ── editor ──
  'editor.save_offline': '{what} — 서버와 연결이 끊겨 있습니다. 고친 내용은 이 탭에 남아 있습니다. 다시 연결되면 저장하세요',
  'editor.save_why_denied': '파일이나 폴더에 쓸 권한이 없습니다. 권한을 확인한 뒤 다시 저장하세요',
  'editor.save_why_name': '이름이 너무 깁니다. 더 짧은 이름으로 저장하세요',
  'editor.save_why_space': '디스크에 남은 공간이 없습니다. 공간을 비운 뒤 다시 저장하세요',
  'editor.save_why_folder': '파일이 있던 폴더가 없습니다. 폴더를 되살린 뒤 다시 저장하세요',
  'editor.save_why_io': '디스크에 쓰지 못했습니다. 디스크 상태를 확인한 뒤 다시 저장하세요',
  'editor.readonly_msg': '읽기 전용 파일입니다. 그래도 저장하면 내용이 바뀌고 권한은 그대로 남습니다.',
  'editor.readonly_go': '그래도 저장',
  'editor.goto_placeholder': '줄[:열] (1–{n})',
  'editor.goto_bad': '줄 번호를 숫자로 적으세요. 예: 12 또는 12:5',
  'editor.eol_unified': '줄 끝이 섞여 있어 모두 {eol} {으로로} 맞춰 저장했습니다',
  'editor.lsp_def_none': '정의를 찾지 못했습니다',
  'editor.lsp_fail_busy': '{name} {을를} 이미 받고 있습니다. 끝날 때까지 기다리세요',
  'editor.lsp_fail_download': '{name} {을를} 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 시도하세요',
  'editor.lsp_fail_build': '{name} {으로로} 설치하지 못했습니다. {name} {이가} 제대로 동작하는지 확인한 뒤 다시 시도하세요',
  'editor.lsp_fail_timeout': '{name} 받기가 너무 오래 걸려 중단했습니다. 다시 시도하세요',
  'editor.lsp_fail_incomplete': '받았지만 실행 파일 {name} {이가} 없습니다. 플러그인 선언을 확인하세요',
  'editor.lsp_fail_folder': '받을 폴더를 만들지 못했습니다. 권한과 디스크 공간을 확인하세요',
  'editor.lsp_fail_declaration': '{name} 플러그인 선언으로는 받을 수 없습니다. 탐색기의 플러그인에서 선언을 확인하세요',
  'editor.lsp_fail_other': '언어 서버를 받지 못했습니다',
  'editor.lsp_need_runtime': '{name} {이가} 필요합니다',
  'editor.lsp_need_target': '이 플랫폼({name})용 배포본이 없습니다',
  'editor.lsp_need_tool': '이 PC 에 {name} {이가} 없어 받을 수 없습니다. {name} {을를} 먼저 설치하세요',
  'editor.lsp_not_fetched': '아직 받지 않았습니다',
  'editor.lsp_path_gone': '이 경로에 파일이 없습니다',
  'editor.lsp_path_load_fail': '저장된 경로를 읽지 못했습니다. 연결을 확인한 뒤 다시 시도하세요',
  'editor.lsp_path_noexec': '실행할 수 있는 파일이 아닙니다',
  'editor.lsp_path_save_fail': '경로를 저장하지 못했습니다',
  'editor.lsp_path_unused': '{why}. 이 경로를 쓰지 않습니다',
  'editor.lsp_path_used': '이 경로를 씁니다',
});
