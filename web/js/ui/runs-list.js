const RUN_STATE_LABEL = {
  open: t('runs.st_open'), closed: t('runs.st_closed'), aborted: t('runs.st_aborted'),
  starting: t('runs.st_starting'), ready: AGENT_STATE_LABEL.idle,
  working: t('runs.st_working'), waiting: t('runs.st_waiting'), 'waiting-children': t('runs.st_waiting_children'),
  done: t('runs.st_done'), failed: t('runs.st_failed'), lost: t('runs.st_lost'),
  released: t('runs.st_released'), succeeded: t('runs.st_succeeded'),
};

function runLabelOf(table, v) { return Object.hasOwn(table, v || '') ? table[v] : (v || '') }
function runStateLabel(state) { return runLabelOf(RUN_STATE_LABEL, state) }
function runMemberStateLabel(m) { return [runStateLabel(m.state), m.interrupted ? t('activity.interrupted') : ''].filter(Boolean).join(' · ') }

const RUNS_ENDED_ID = 'ended';
const RUN_ROW_COUNTS = [
  { state: 'waiting', key: 'runs.n_waiting', human: true },
  { state: 'failed', key: 'runs.n_failed', human: true },
  { state: 'lost', key: 'runs.n_lost', human: true },
  { state: 'working', key: 'runs.n_working', human: false },
];
const RUNS_FOCUS_KEEP = ['.runs-no', '.runs-yes', '.runs-more', '.runs-ended-fold', '.runs-ended-del'];

function runsSplit(list) {
  const recent = (a, b) => runLastActivity(b) - runLastActivity(a);
  const all = list || [];
  return {
    open: all.filter(rv => rv.state === 'open').sort(recent),
    ended: all.filter(rv => rv.state !== 'open').sort(recent),
  };
}

function runRowCounts(members) {
  return RUN_ROW_COUNTS.map(c => ({ ...c, n: (members || []).filter(m => m.state === c.state).length }))
    .filter(c => c.n).map(c => ({ ...c, text: t(c.key, { n: c.n }) }));
}

function runNeedsHuman(rv) {
  return rv.state === 'open' && runRowCounts(rv.members).some(c => c.human);
}

function runTabName(rv) {
  const line = [...(rv.objective || '').trim().split('\n')[0].trim()];
  if (!line.length) return rv.short ? 'Run ' + rv.short : 'Run';
  return line.length > RUN_TAB_NAME_MAX ? line.slice(0, RUN_TAB_NAME_MAX - 1).join('') + '…' : line.join('');
}

Object.assign(RunsPanel.prototype, {
  _runsPendingOf(id) { return this._runsBusyKind.get(id) || '' },
  _runsErrOf(id) { return this._runsErrs.get(id) || '' },

  _runsBusy(id, kind) {
    if (this._runsConfirm === id) { this._runsConfirm = null; this._runsConfirmKind = null }
    this._runsErrs.delete(id);
    this._runsBusyKind.set(id, kind);
    this._runsRepaint(id);
  },

  _runsRepaint(id) {
    this._runsPanelPaint();
    for (const v of this._runViewMap().values()) if (v.runId === id && v.data && !v.asleep) this._runPaint(v);
  },

  async _runsSettled(id, err) {
    if (err) this._runsErrs.set(id, err);
    else await this._runsRefresh();
    this._runsBusyKind.delete(id);
    this._runsRepaint(id);
  },

  _runsOpen(rv) {
    this.app.layout.tabAdd.addTab(this.app.focused, 'run', { runId: rv.id, short: rv.short, objective: rv.objective });
    if (this.app.mobile.nav.actSheetLeave) this.app.mobile.nav.actSheetLeave();
    const agents = this.app.agents, panel = document.getElementById('agents-panel');
    if (panel && agents.agentsPanelOpen() && getComputedStyle(panel).position === 'fixed') agents.setAgentsPanelOpen(false);
  },

  _runsMoreBtn(cls, open) {
    return UIKit.button({ icon: 'ellipsis', title: t('sidebar.menu_more'), kind: 'ghost', size: 'sm', cls,
      onClick: e => {
        e.stopPropagation();
        const b = e.currentTarget.getBoundingClientRect();
        open({ x: b.left, y: b.bottom });
      } });
  },

  _runsEndItems(rv, ask) {
    return [
      actionOk(rv, RUN_ACTION_CLOSE) && { id: 'close', label: t('runs.close'), title: TIP_RUNS_CLOSE, onClick: () => ask('close') },
      actionOk(rv, RUN_ACTION_DELETE) && { id: 'delete', label: t('runs.delete'), title: TIP_RUNS_DEL, danger: true, onClick: () => ask('delete') },
    ].filter(Boolean);
  },

  _runsMenu(rv, at) {
    const end = this._runsEndItems(rv, kind => this._runsConfirmSet(rv.id, kind));
    UIKit.menu([{ id: 'open', label: t('runs.open'), onClick: () => this._runsOpen(rv) }, ...(end.length ? [{ sep: true }] : []), ...end],
      { at, cls: 'row-menu' });
  },

  _runsFocusKeep() {
    const cur = document.activeElement;
    const row = cur && cur.closest ? cur.closest('#agents-body [data-runid]') : null;
    if (!row) return;
    const id = row.dataset.runid, sel = RUNS_FOCUS_KEEP.find(s => cur.matches(s)) || '';
    queueMicrotask(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      if (cur.isConnected) cur.focus(); else this._runsFocus(id, sel);
    });
  },

  _runsEndedOpen() { return PrefStore.local.bool(STORE_KEYS.runsEndedOpen, false) },

  _runsEndedEl(ended) {
    const open = this._runsEndedOpen(), pending = this._runsPendingOf(RUNS_ENDED_ID);
    const box = domEl('div', 'runs-ended');
    box.dataset.runid = RUNS_ENDED_ID;
    const fold = box.appendChild(UIKit.button({ icon: open ? 'chevron-down' : 'chevron-right', label: t('runs.ended', { n: ended.length }),
      kind: 'ghost', size: 'sm', cls: 'runs-ended-fold',
      onClick: () => { PrefStore.local.setBool(STORE_KEYS.runsEndedOpen, !open); this._runsPanelPaint() } }));
    fold.setAttribute('aria-expanded', String(open));
    const ids = ended.filter(rv => actionOk(rv, RUN_ACTION_DELETE)).map(rv => rv.id);
    if (pending) box.appendChild(domEl('div', 'runs-deleting', t('runs.deleting')));
    else if (ids.length) {
      box.appendChild(UIKit.button({ label: t('runs.delete_all'), kind: 'ghost', size: 'sm', cls: 'runs-ended-del',
        onClick: () => { this._runsEndedIds = ids; this._runsConfirmSet(RUNS_ENDED_ID) } }));
    }
    const err = this._runsErrOf(RUNS_ENDED_ID);
    if (err) box.appendChild(domEl('div', 'runs-err-inline', err));
    if (!pending && this._runsConfirm === RUNS_ENDED_ID) {
      const asked = this._runsEndedIds;
      box.appendChild(this._runsConfirmBox('delete', t('runs.q_delete_ended', { n: asked.length }),
        () => this._runsDeleteEnded(asked), () => this._runsConfirmCancel(RUNS_ENDED_ID)));
    }
    return box;
  },

  async _runsDeleteEnded(ids) {
    this._runsBusy(RUNS_ENDED_ID, 'delete');
    const failed = [];
    for (const id of ids) {
      const r = await apiDel(RUNS_API + '/' + encodeURIComponent(id));
      if (!r.ok && r.status !== 404) failed.push(r);
    }
    if (failed.length) await this._runsRefresh();
    await this._runsSettled(RUNS_ENDED_ID, failed.length
      ? t('runs.delete_some_fail', { n: failed.length }) + ' — ' + apiErrText(failed[0], t('runs.delete_fail')) : '');
  },
});
