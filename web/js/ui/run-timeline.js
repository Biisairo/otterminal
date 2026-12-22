const RUN_EVENT_LABEL = {
  run_start: t('runs.ev_start'), member_add: t('runs.ev_join'), report: t('runs.ev_report'),
  succeed: t('runs.ev_succeed'), close: t('runs.ev_close'),
};
const RUN_OUTCOME_LABEL = { succeeded: t('runs.outcome_ok'), failed: t('runs.outcome_fail') };

function runEventLabel(kind) { return runLabelOf(RUN_EVENT_LABEL, kind) }
function runOutcomeLabel(outcome) { return runLabelOf(RUN_OUTCOME_LABEL, outcome) }

Object.assign(RunsPanel.prototype, {
  // FR-RVZ-10: 타임라인. 서버가 준 순서를 그대로 쓴다 — 사건의 순서는 서버의 사실이다.
  _runPaintTimeline(root, d) {
    const el = root.querySelector('.run-timeline');
    const items = d.timeline || [];
    reconcileList(el, items, {
      key: it => (it.at || 0) + ':' + (it.kind || '') + ':' + (it.memberId || ''),
      sig: it => (it.kind || '') + ':' + (it.text || ''),
      build: it => {
        const row = domEl('div', 'run-tl-row');
        row.appendChild(domEl('div', 'run-tl-at', this._runClock(it.at)));
        row.appendChild(domEl('div', 'run-tl-kind k-' + (it.kind || ''), runEventLabel(it.kind)));
        row.appendChild(domEl('div', 'run-tl-text', it.kind === 'report' ? runOutcomeLabel(it.text) : (it.text || '')));
        return row;
      },
    });
  },

  _runClock(ts) {
    if (!ts) return '';
    const d = new Date(ts * MS_PER_SEC);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  },
});
