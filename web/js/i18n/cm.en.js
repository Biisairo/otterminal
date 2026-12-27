/**
 * Otterminal — 문구 카탈로그 조각 `cm`·`en` (PERF_OPTIMIZATION_SRS D-46). `[cm]` 묶음에서만 쓰는 키다.
 *
 * `ko` 조각과 키 집합이 같다(`scripts/check-i18n.mjs`).
 */
I18N.register('en', {
  // ── editor ──
  'editor.save_offline': '{what} — the server is disconnected. Your edits stay in this tab. Save again once it reconnects',
  'editor.save_why_denied': 'You do not have permission to write to the file or its folder. Check the permissions, then save again',
  'editor.save_why_name': 'The name is too long. Save it under a shorter name',
  'editor.save_why_space': 'The disk is full. Free some space, then save again',
  'editor.save_why_folder': 'The folder that held the file is gone. Restore the folder, then save again',
  'editor.save_why_io': 'Could not write to the disk. Check the disk, then save again',
  'editor.readonly_msg': 'This file is read-only. Saving anyway changes its contents and keeps its permissions.',
  'editor.readonly_go': 'Save anyway',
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
