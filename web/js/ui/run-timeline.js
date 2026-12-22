const RUN_EVENT_LABEL = {
  run_start: t('runs.ev_start'), member_add: t('runs.ev_join'), report: t('runs.ev_report'),
  succeed: t('runs.ev_succeed'), close: t('runs.ev_close'),
};
const RUN_OUTCOME_LABEL = { succeeded: t('runs.outcome_ok'), failed: t('runs.outcome_fail') };

function runEventLabel(kind) { return runLabelOf(RUN_EVENT_LABEL, kind) }
function runOutcomeLabel(outcome) { return runLabelOf(RUN_OUTCOME_LABEL, outcome) }

const RUN_TL_PAGE = 50;

function runDayKey(ts) { return new Date(ts * MS_PER_SEC).toDateString() }

function runDayLabel(ts) {
  return new Date(ts * MS_PER_SEC).toLocaleDateString(I18N.locale, { month: 'long', day: 'numeric', weekday: 'short' });
}

function runClock(ts) {
  if (!ts) return '';
  const d = new Date(ts * MS_PER_SEC);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function runDayTime(ts) {
  return (runDayKey(ts) === runDayKey(Date.now() / MS_PER_SEC) ? '' : runDayLabel(ts) + ' ') + runClock(ts);
}

function runTimelineRows(timeline, members, limit, now) {
  const all = (timeline || []).slice().reverse();
  const roles = new Map((members || []).map(m => [m.id, m.role || '']));
  const rows = [];
  let day = runDayKey(now);
  for (const e of all.slice(0, limit)) {
    const key = runDayKey(e.at || 0);
    if (key !== day) { rows.push({ day: key, at: e.at }); day = key }
    const joined = e.kind === 'member_add' || e.kind === 'succeed';
    rows.push({
      at: e.at, kind: e.kind || '', memberId: e.memberId || '',
      role: roles.get(e.memberId) || (joined ? e.text || '' : ''),
      note: joined ? '' : e.kind === 'report' ? runOutcomeLabel(e.text) : e.text || '',
    });
  }
  return { rows, more: all.length > limit };
}

Object.assign(RunsPanel.prototype, {
  _runPaintTimeline(v) {
    const d = v.data, limit = v.tlLimit || RUN_TL_PAGE;
    const { rows, more } = runTimelineRows(d.timeline, d.members, limit, Date.now() / MS_PER_SEC);
    if (more) rows.push({ more: true });
    reconcileList(v.root.querySelector('.run-timeline'), rows, {
      key: it => (it.more ? 'more' : it.day ? 'day:' + it.day : it.at + ':' + it.kind + ':' + it.memberId),
      sig: it => rptKey(it.role || '', it.note || ''),
      build: it => {
        if (it.more) {
          return UIKit.button({ label: t('runs.tl_more'), size: 'sm', cls: 'run-tl-more',
            onClick: () => { v.tlLimit = (v.tlLimit || RUN_TL_PAGE) + RUN_TL_PAGE; this._runPaintTimeline(v) } });
        }
        if (it.day) return domEl('div', 'run-tl-day', runDayLabel(it.at));
        const row = domEl('div', 'run-tl-row');
        row.appendChild(domEl('div', 'run-tl-at', runClock(it.at)));
        row.appendChild(domEl('div', 'run-tl-kind k-' + it.kind, runEventLabel(it.kind)));
        row.appendChild(domEl('div', 'run-tl-text', [it.role, it.note].filter(Boolean).join(' · ')));
        return row;
      },
    });
  },
});
