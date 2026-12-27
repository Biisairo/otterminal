/**
 * Otterminal — 문구 카탈로그 조각 `uiact`·`en` (PERF_OPTIMIZATION_SRS D-46). `[uiact]` 묶음에서만 쓰는 키다.
 *
 * `ko` 조각과 키 집합이 같다(`scripts/check-i18n.mjs`).
 */
I18N.register('en', {
  // ── attn ──
  'attn.clear_all': 'Clear all',
  'attn.reason_idle': 'Stalled',
  'attn.title': 'Attention alerts {n}',
  'core.term_menu_copy': 'Copy',
  'core.term_menu_copy_no': 'Nothing is selected',
  'core.term_menu_find': 'Find',
  'core.term_menu_paste': 'Paste',
  'core.term_menu_paste_denied': 'Clipboard read was denied',
  'core.term_menu_paste_no': 'This browser cannot read the clipboard — use Ctrl/Cmd+V',
  'core.term_menu_select_all': 'Select all',
  'term.link_title': 'Open link',
  'term.link_lead': 'This link comes from terminal output. Check the actual address',
  'term.link_open': 'Open',
  'term.link_unsupported': 'Only http and https addresses can be opened: {url}',
  'resume.fail': 'Resume failed',
  'resume.none': 'No interrupted sessions',
  'resume.done': 'Recover: resumed {ok} · skipped {skip} · failed {fail}',
  'resume.force': 'Continue',
  'resume.q_force': 'Cannot tell whether an agent is running in this shell. Continue if you checked the screen.',
  'resume.r_bad_session': 'malformed session id',
  'resume.r_busy': 'another program is running in the shell',
  'resume.r_no_agent': 'agent unknown',
  'resume.r_no_resume': 'agent has no resume method',
  'resume.r_no_session': 'no session id',
  'resume.r_no_tool': 'no tool',
  'resume.r_failed': 'could not type into the shell',
  'resume.r_other': 'other reason',
  'resume.r_recovering': 'just resumed',
  'resume.r_running_elsewhere': 'already running elsewhere',
  'resume.r_running_here': 'already running',
  'resume.r_unknown': 'cannot tell',
  'activity.menu_resume': 'Resume last session',
  'activity.menu_resume_wait': 'Checking for a session to resume',
  'activity.menu_resume_none': 'This tab has no agent session to resume',
  'activity.menu_resume_fail': 'Could not check for a session to resume',
});
