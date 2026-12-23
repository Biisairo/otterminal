const RUN_TREE_VIEW_MAP = 'map';
const RUN_TREE_VIEW_LIST = 'list';

function runTreeRows(nodes, folded) {
  const { kids, roots } = runTreeKids(nodes);
  const seen = new Set(), out = [];
  const walk = (i, depth, shown) => {
    if (seen.has(i)) return;
    seen.add(i);
    const n = nodes[i], shut = folded.has(n.id);
    if (shown) out.push({ n, depth, kids: kids[i].length > 0, folded: shut });
    for (const k of kids[i]) walk(k, depth + 1, shown && !shut);
  };
  for (const r of roots) walk(r, 0, true);
  nodes.forEach((_, i) => walk(i, 0, true));
  return out;
}

Object.assign(RunsPanel.prototype, {
  _runTreeView() {
    const v = PrefStore.local.get(STORE_KEYS.runTreeView);
    if (v === RUN_TREE_VIEW_MAP || v === RUN_TREE_VIEW_LIST) return v;
    return this.app.isMobile ? RUN_TREE_VIEW_LIST : RUN_TREE_VIEW_MAP;
  },

  _runTreeRepaint() {
    for (const v of this._runViewMap().values()) this._runPaint(v);
  },

  _runTreeViewEl(root, view) {
    const box = domEl('div', 'ui-segment run-tree-view');
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', t('runs.tree_view'));
    for (const [id, label] of [[RUN_TREE_VIEW_MAP, t('runs.tree_view_map')], [RUN_TREE_VIEW_LIST, t('runs.tree_view_list')]]) {
      const b = box.appendChild(UIKit.button({ label, size: 'sm', cls: id === view ? 'active' : '', dataset: { view: id }, onClick: () => {
        PrefStore.local.set(STORE_KEYS.runTreeView, id);
        this._runTreeRepaint();
        root.querySelector('.run-tree-view [data-view="' + id + '"]').focus();
      } }));
      b.setAttribute('aria-pressed', String(id === view));
    }
    return box;
  },

  _runTreeListEl(nodes, folded) {
    const list = domEl('div', 'run-tree-list');
    for (const r of runTreeRows(nodes, folded)) list.appendChild(this._runTreeRowEl(r, folded));
    return list;
  },

  _runTreeRowEl({ n, depth, kids, folded: shut }, folded) {
    const kind = n.issueNode ? 'issue' : runNodeKind(n.state);
    const row = domEl('div', 'run-tree-row ' + kind + (n.issueNode || n.coord ? '' : ' state-' + (n.state || 'starting')));
    row.dataset.member = n.id;
    row.dataset.depth = String(depth);
    row.style.setProperty('--run-tree-depth', String(depth));
    if (kids) {
      const fold = row.appendChild(UIKit.button({ icon: shut ? 'chevron-right' : 'chevron-down', iconSize: 'sm', kind: 'ghost', size: 'sm', cls: 'run-tree-fold',
        title: shut ? t('runs.tree_unfold') : t('runs.tree_fold'), onClick: () => {
          if (shut) folded.delete(n.id); else folded.add(n.id);
          this._runTreeRepaint();
        } }));
      fold.setAttribute('aria-expanded', String(!shut));
    } else row.appendChild(domEl('span', 'run-tree-fold-gap'));
    const go = row.appendChild(domEl('div', 'run-tree-row-go'));
    const num = n.num || runTreeIssueNumber(n.issue);
    if (num) go.appendChild(domEl('span', 'run-tree-row-num', num));
    go.appendChild(domEl('span', 'run-tree-row-title', n.title || n.role || ''));
    const state = n.issueNode ? n.istate : runStateLabel(n.state);
    if (state) go.appendChild(domEl('span', 'run-tree-row-state', state));
    go.appendChild(domEl('span', 'run-tree-row-ctx', kind === 'active' && n.contextRatio ? Math.round(n.contextRatio * 100) + '%' : ''));
    const press = n.issueNode ? () => this._runTreeIssueOpen(n) : kind === 'active' ? () => this._runJumpToMember(n) : null;
    go.title = [num, n.title, n.coord ? n.agent : n.role, press && (n.issueNode ? t('runs.tree_issue_open') : t('runs.tree_jump'))].filter(Boolean).join(' · ');
    if (press) runPressable(go, press);
    return row;
  },
});
