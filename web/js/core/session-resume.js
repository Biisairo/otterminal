const SESSION_API = '/api/tools/session';
const SESSION_RESUME_API = '/api/tools/session/resume';
const SESSION_RESUME_ITEM = 'resume-session';
const SESSION_RESUMING = new Set();
const RESUME_REASONS = {
  'ended': 'resume.r_ended',
  'no-tool': 'resume.r_no_tool',
  'no-agent': 'resume.r_no_agent',
  'no-resume': 'resume.r_no_resume',
  'no-session': 'resume.r_no_session',
  'bad-session': 'resume.r_bad_session',
  'unknown': 'resume.r_unknown',
  'running-here': 'resume.r_running_here',
  'running-elsewhere': 'resume.r_running_elsewhere',
  'busy': 'resume.r_busy',
  'recovering': 'resume.r_recovering',
  'failed': 'resume.r_failed',
};

function resumeSummary(results) {
  const list = results || [];
  const count = o => list.filter(r => r.outcome === o).length;
  const reasons = list.filter(r => r.outcome === 'skipped' && r.reason).map(r => r.reason);
  if (count('failed')) reasons.push('failed');
  return {
    resumed: count('resumed'), skipped: count('skipped'), failed: count('failed'),
    needsForce: list.some(r => r.needsForce), reasons: [...new Set(reasons)],
  };
}

function resumeTell(s) {
  const why = s.reasons.map(k => t(RESUME_REASONS[k] || 'resume.r_other')).join(' · ');
  Toast.show(t('resume.done', { ok: s.resumed, skip: s.skipped, fail: s.failed }) + (why ? ' — ' + why : ''),
    s.resumed ? 'ok' : 'err', TOAST_MS);
}

function resumeAsk(go) {
  const q = Toast.show(t('resume.q_force'), '', TOAST_ERR_MS, { actions: [{ label: t('resume.force'),
    title: TIP_RESUME_FORCE, onClick: () => { q.close(); return go() } }] });
}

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
  if (!r.ok || !r.data) { Toast.show(apiErrText(r, t('resume.fail')), 'err', TOAST_ERR_MS); return }
  if (!r.data.results.length) { Toast.show(t('resume.none'), '', TOAST_MS); return }
  const s = resumeSummary(r.data.results);
  if (s.needsForce) { resumeAsk(() => sessionRun({ id: body.id, force: true })); return }
  resumeTell(s);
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
