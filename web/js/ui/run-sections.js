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
});
