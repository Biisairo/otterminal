/**
 * Otterminal — 문구 카탈로그 조각 `cm`·`en` (PERF_OPTIMIZATION_SRS D-46). `[cm]` 묶음에서만 쓰는 키다.
 *
 * `ko` 조각과 키 집합이 같다(`scripts/check-i18n.mjs`).
 */
I18N.register('en', {
  // ── editor ──
  'editor.save_offline': '{what} — the server is disconnected. Your edits stay in this tab. Save again once it reconnects',
  'editor.goto_placeholder': 'Line[:column] (1–{n})',
  'editor.lsp_need_runtime': '{name} is required',
  'editor.lsp_need_target': 'No build is available for this platform ({name})',
  'editor.lsp_need_tool': '{name} is not installed on this PC, so this cannot be downloaded. Install {name} first',
  'editor.lsp_not_fetched': 'not downloaded yet',
  'editor.lsp_path_gone': 'There is no file at this path',
  'editor.lsp_path_noexec': 'This is not an executable file',
  'editor.lsp_path_save_fail': 'Could not save the path',
  'editor.lsp_path_unused': '{why}. This path is not used',
  'editor.lsp_path_used': 'This path is in use',
});
