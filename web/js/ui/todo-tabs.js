class TodoTabs extends Controller {
  constructor(app) {
    super(app);
    this.views = new Map();
  }

  open(toolId) {
    const app = this.app;
    const loc = app.tool.life.findToolLocation(toolId);
    const win = loc ? loc.win : app.git.plainWindows()[0];
    const pane = loc ? loc.pane : win && firstPane(win.layout);
    if (!pane) return;
    this.add(win, pane, { todoOf: toolId });
    if (app.mobile.nav.actSheetLeave) app.mobile.nav.actSheetLeave();
    const panel = document.getElementById('agents-panel');
    if (panel && app.agents.agentsPanelOpen() && getComputedStyle(panel).position === 'fixed') app.agents.setAgentsPanelOpen(false);
  }

  menuItem(toolId, off) {
    return { id: 'todo', label: t('activity.menu_todo'), disabled: off, onClick: () => this.open(toolId) };
  }

  add(win, pane, opts) {
    const app = this.app;
    if (!opts.todoOf) { console.warn('[addTab] todo tab requires todoOf'); return }
    let found = findTabWhere(app.ws.windows, tab => tab.type === TAB_TYPE_TODO && tab.todoOf === opts.todoOf);
    if (!found) {
      const name = clampEntityName(opts.name || t('core.todo_tab', { name: app.tool.life._toolName(opts.todoOf) }));
      const tab = { id: newEntityId(), name, type: TAB_TYPE_TODO, todoOf: opts.todoOf };
      pane.tabs.push(tab);
      found = { win, pane, tab };
    }
    app.layout.tabAdd._revealTab(found);
    app.render();
    app.wsSave.save();
    return { uuid: found.tab.id };
  }

  viewOf(tab, slot) {
    if (!Screens.ready('todo')) return null;
    this._prune();
    const key = this.app.slot.slotKey(tab.id, slot || 0);
    const old = this.views.get(key);
    if (old && old.toolId === tab.todoOf) return old;
    if (old) this.drop(key);
    const v = new TodoView(this.app, tab.todoOf);
    this.views.set(key, v);
    return v;
  }

  drop(key) {
    const v = this.views.get(key);
    if (!v) return;
    this.views.delete(key);
    this.app.renderer.life.unmount(v);
    v.dispose();
  }

  _prune() {
    if (!this.views.size) return;
    const live = new Set();
    for (const w of this.app.ws.windows)
      for (const p of panesOf(w && w.layout)) for (const tab of p.tabs || []) if (tab.type === TAB_TYPE_TODO) live.add(tab.id);
    for (const key of [...this.views.keys()]) if (!live.has(this.app.slot.slotBase(key))) this.drop(key);
  }
}

Screens.register('todo', { css: true, i18n: true, tab: at => at.type === TAB_TYPE_TODO });
