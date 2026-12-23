const RUN_HUMAN_STATES = new Set(RUN_ROW_COUNTS.filter(c => c.human).map(c => c.state));
const RUN_FOCUS_ON = ['.run-att-row', '.run-card', '.run-rep-more', '.run-card-detach', '.run-recover', '.run-tree-fold', '.run-tree-row-go'];

function runHumanMembers(d) {
  return d.state === 'open' ? (d.members || []).filter(m => RUN_HUMAN_STATES.has(m.state)) : [];
}

function runReports(d) {
  return (d.members || []).filter(m => m.reportedAt).sort((a, b) => b.reportedAt - a.reportedAt);
}

function runPressable(el, go) {
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.addEventListener('click', go);
  el.addEventListener('keydown', e => {
    if (e.target !== el || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    go();
  });
}

Object.assign(RunsPanel.prototype, {
  _runEndAsk(v, kind) {
    v.ask = kind;
    this._runsErrs.delete(v.runId);
    this._runPaint(v);
    const to = v.root.querySelector(kind ? '.run-end .runs-no' : '.run-sum-more');
    if (to) to.focus();
  },

  _runPaintEnd(v) {
    const el = v.root.querySelector('.run-end');
    const d = v.data, id = v.runId;
    const listed = (this._runsList || []).find(rv => rv.id === id);
    const rv = { state: d.state, unreported: listed ? listed.unreported : 0 };
    const pending = this._runsPendingOf(id), err = this._runsErrOf(id), ask = pending ? null : v.ask;
    paintIfChanged(el, JSON.stringify([pending, err, ask, rv]), () => {
      el.textContent = '';
      if (pending) el.appendChild(domEl('div', 'runs-deleting', pending === 'close' ? t('runs.closing') : t('runs.deleting')));
      if (err) el.appendChild(domEl('div', 'runs-err-inline', err));
      if (!ask) return;
      const closing = ask === 'close';
      el.appendChild(this._runsConfirmBox(ask, this._runsQuestion(rv, closing), () => {
        v.ask = null;
        if (closing) this._runsClose(id); else this._runsDelete(id);
      }, () => this._runEndAsk(v, null)));
    });
  },

  _runFocusKeep(root) {
    const cur = document.activeElement;
    const box = cur && root.contains(cur) ? cur.closest('[data-member]') : null;
    const sel = box && RUN_FOCUS_ON.find(s => cur.matches(s));
    if (!sel) return () => {};
    const zone = cur.closest('.run-att') ? '.run-att ' : '';
    const member = '[data-member="' + CSS.escape(box.dataset.member) + '"]';
    return () => {
      if (cur.isConnected && document.activeElement === cur) return;
      const el = cur.isConnected ? cur : root.querySelector(zone + sel + member) || root.querySelector(zone + member + ' ' + sel);
      if (el) el.focus();
    };
  },

  _runPaintNote(v) {
    const el = v.root.querySelector('.run-miss');
    const gone = v.err === 'gone', failed = !!v.err && !gone;
    const note = gone ? RUN_GONE_TEXT : failed ? v.err : v.data ? '' : t('core.screen_loading');
    paintIfChanged(el, rptKey(failed, note), () => {
      el.textContent = '';
      if (note) el.appendChild(domEl('div', 'run-miss-text', note));
      if (failed) el.appendChild(UIKit.button({ label: t('runs.retry'), size: 'sm', cls: 'run-retry', onClick: () => this._runRetry(v) }));
    });
    el.classList.toggle('vis', !!note);
    el.classList.toggle('err', failed);
    return !note;
  },

  _runRetry(v) {
    v.err = null;
    this._runPaint(v);
    this._runFetch(v);
  },

  _runHumanWhy(m) {
    if (m.state === 'lost') return t('runs.why_lost');
    if (m.state === 'failed') return m.summary || t('runs.why_failed');
    return this.app.attn._attnDetail(m.toolId) || t('runs.why_waiting');
  },

  _runPaintHuman(root, d) {
    const items = runHumanMembers(d).map(m => ({ t: 'row', id: m.id, m, why: this._runHumanWhy(m), err: this._runCardErrs.get(m.id) || '',
      go: m.state !== 'lost' || !!this.app.tool.life.findToolLocation(m.toolId) }));
    if (items.length) items.unshift({ t: 'head', id: '' });
    reconcileList(root.querySelector('.run-att'), items, {
      key: it => it.t + ':' + it.id,
      sig: it => (it.t === 'head' ? '' : JSON.stringify([it.m.role, it.m.state, it.why, it.err, it.go, !!it.m.recoverable])),
      build: it => (it.t === 'head' ? domEl('div', 'run-sec-h', t('runs.sec_human')) : this._runHumanEl(it, d.runId)),
    });
  },

  _runHumanEl({ m, why, err, go }, runId) {
    const row = domEl('div', 'run-att-row state-' + m.state);
    row.dataset.member = m.id;
    row.appendChild(domEl('div', 'run-att-role', m.role || t('runs.no_role')));
    row.appendChild(domEl('div', 'run-att-state', runStateLabel(m.state)));
    row.appendChild(domEl('div', 'run-att-why', why)).title = why;
    if (err) row.appendChild(domEl('div', 'run-card-err', err));
    if (m.recoverable) row.appendChild(this._runRecoverBtn(runId, m));
    if (go) { row.title = t('runs.card_jump_title'); runPressable(row, () => this._runJumpToMember(m)) } else row.classList.add('inactive');
    return row;
  },

  _runPaintReports(v) {
    const items = runReports(v.data).map(m => ({ t: 'row', id: m.id, m }));
    if (items.length) items.unshift({ t: 'head', id: '' });
    reconcileList(v.root.querySelector('.run-reports'), items, {
      key: it => it.t + ':' + it.id,
      sig: it => (it.t === 'head' ? '' : JSON.stringify([it.m.role, it.m.outcome, it.m.reportedAt, it.m.summary])),
      build: it => (it.t === 'head' ? domEl('div', 'run-sec-h', t('runs.sec_reports')) : this._runReportEl(it.m)),
    });
    this._runReportsFit(v.root);
  },

  _runReportEl(m) {
    const row = domEl('div', 'run-rep');
    row.dataset.member = m.id;
    const head = row.appendChild(domEl('div', 'run-rep-head'));
    head.appendChild(domEl('span', 'run-rep-role', m.role || t('runs.no_role')));
    head.appendChild(domEl('span', 'run-rep-outcome o-' + (m.outcome || ''), runOutcomeLabel(m.outcome)));
    head.appendChild(domEl('span', 'run-tl-at', runDayTime(m.reportedAt)));
    if (!m.summary) return row;
    const text = row.appendChild(domEl('div', 'run-rep-text', m.summary));
    const more = UIKit.button({ label: t('runs.report_more'), kind: 'ghost', size: 'sm', cls: 'run-rep-more', onClick: () => {
      const open = text.classList.toggle('open');
      more.setAttribute('aria-expanded', String(open));
      more.querySelector('.ui-btn-label').textContent = open ? t('runs.report_less') : t('runs.report_more');
    } });
    more.setAttribute('aria-expanded', 'false');
    more.hidden = true;
    row.appendChild(more);
    return row;
  },

  _runReportsFit(root) {
    for (const text of root.querySelectorAll('.run-rep-text:not(.open)')) {
      if (text.clientHeight) text.nextElementSibling.hidden = text.scrollHeight <= text.clientHeight + 1;
    }
  },
});
