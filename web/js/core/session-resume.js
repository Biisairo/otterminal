const SESSION_API = '/api/tools/session';
const SESSION_RESUME_API = '/api/tools/session/resume';
const SESSION_RESUME_ITEM = 'resume-session';
const SESSION_RESUMING = new Set();

function sessionResumeOff(r) {
  if (!r.ok || !r.data) return t('activity.menu_resume_fail');
  return r.data.resumable ? false : t('activity.menu_resume_none');
}

async function sessionRun(body) {
  const key = body.id || '';
  if (SESSION_RESUMING.has(key)) return;
  SESSION_RESUMING.add(key);
  const r = await apiPost(SESSION_RESUME_API, body);
  SESSION_RESUMING.delete(key);
  if (!r.ok || !r.data) { Toast.show(apiErrText(r, t('runs.resume_fail')), 'err', TOAST_ERR_MS); return }
  if (!r.data.results.length) { Toast.show(t('runs.resume_none'), '', TOAST_MS); return }
  await Screens.load('run');
  const s = runRecoverSummary(r.data.results);
  if (s.needsForce) { runRecoverAsk(() => sessionRun({ id: body.id, force: true })); return }
  runRecoverTell(s);
}

async function sessionMenuAdd(menu, toolId) {
  const rowOf = id => [...menu.el.querySelectorAll('.ui-menu-item')].find(d => d.dataset.id === id);
  const prev = Menu._cur === menu && rowOf('todo');
  if (!prev) return;
  const item = { id: SESSION_RESUME_ITEM, label: t('activity.menu_resume'), onClick: () => sessionRun({ id: toolId }),
    disabled: toolId ? t('activity.menu_resume_wait') : TAB_MENU_NO_TOOL };
  prev.after(menu._item(item));
  menu.render();
  if (!toolId) return;
  const r = await apiGet(SESSION_API, { query: { id: toolId } });
  if (Menu._cur !== menu) return;
  rowOf(SESSION_RESUME_ITEM).replaceWith(menu._item({ ...item, disabled: sessionResumeOff(r) }));
}
