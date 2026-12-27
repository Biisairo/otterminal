/**
 * Otterminal — 문구 카탈로그 조각 `palette`·`en` (PERF_OPTIMIZATION_SRS D-46). `[palette]` 묶음에서만 쓰는 키다.
 *
 * `Screens.load('palette')` 가 묶음 JS 앞에 싣는다. 키 규약·목소리·조사 마커는 `en.js` 머리말과 같다.
 * 키의 소속과 ko·en 일치는 `scripts/check-i18n.mjs` 가 지킨다.
 */
I18N.register('en', {
  'palette.help': '> commands · @ agents · # chat rooms · : line · % contents (in:*.ts)',
  'palette.win': 'Window',
  'palette.win_repo': 'Repo',
  'palette.win_chat': 'Chat',
  'palette.more': 'More results — narrow your search',
  'palette.more_n': '{n} more — narrow your search',
  'palette.more_prefix': '{n} more — narrow your search or start with {prefix} for this section only',
  'palette.count': '{n} results',
  'palette.searching': 'Searching…',
  'palette.grep_hint': 'Type what to find (e.g. %TODO in:*.ts)',
  'palette.no_agent': 'No agents',
  'palette.no_chat': 'You are not in any chat room',
  'palette.no_editor': 'No editor is open',
  'palette.line_hint': 'Type a line number (e.g. 12 or 12:4)',
  'palette.line_go': 'Go to line {n}',
  'palette.no_root': 'No folder to search here',
  'palette.resume_all': 'Resume all interrupted sessions',
  'palette.sec_cmd': 'Commands',
  'palette.sec_tab': 'Windows & tabs',
  'palette.sec_agent': 'Agents',
  'palette.sec_file': 'Files',
  'palette.sec_setting': 'Settings',
  'palette.sec_chat': 'Chat rooms',
  'palette.sec_line': 'Go to line',
  'palette.sec_grep': 'Contents',
});
