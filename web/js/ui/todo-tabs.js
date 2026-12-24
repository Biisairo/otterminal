class TodoTabs extends Controller {
  constructor(app) {
    super(app);
    this.views = new Map();
    this.all = null;
    this.panel = null;
  }

  open(toolId) {
    const app = this.app;
    const loc = app.tool.life.findToolLocation(toolId);
    const win = loc ? loc.win : app.git.plainWindows()[0];
    const pane = loc ? loc.pane : win && firstPane(win.layout);
    if (!pane) return;
    this.add(win, pane, { todoOf: toolId });
    this.leaveSheet();
  }

  openAll() {
    const app = this.app, plain = app.git.plainWindows(), now = app.tool.life.aw();
    const win = plain.find(w => now && w.id === now.id) || app.git.gitBackTarget();
    const pane = win && (findPane(win.layout, win.id === app.ws.activeWindow ? app.focused : win.focusedPane) || firstPane(win.layout));
    if (!pane) return;
    this.add(win, pane, { todoOf: TODO_ALL });
    this.leaveSheet();
  }

  leaveSheet() {
    const app = this.app;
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
      const name = clampEntityName(opts.name || (opts.todoOf === TODO_ALL ? t('core.todo_all_tab') : t('core.todo_tab', { name: app.tool.life._toolName(opts.todoOf) })));
      const tab = { id: newEntityId(), name, type: TAB_TYPE_TODO, todoOf: opts.todoOf };
      pane.tabs.push(tab);
      found = { win, pane, tab };
    }
    app.slot.ops._slotOnSwitch(found.win.id);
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
    const v = tab.todoOf === TODO_ALL ? new TodoAllView(this.app) : new TodoView(this.app, tab.todoOf);
    this.views.set(key, v);
    return v;
  }

  _allRestore(src) {
    if (!src) return Promise.resolve();
    return Promise.resolve(src).then(r => {
      if (!r.ok || !r.data || !Array.isArray(r.data.todos)) return;
      this.all = r.data.todos;
      for (const v of [this.panel, ...this.views.values()]) if (v && v.toolId === TODO_ALL) v.render();
      this.app.agents.agentsRender();
    });
  }

  askCount() {
    return (this.all || []).reduce((n, a) => n + a.asks.length, 0);
  }

  panelEl() {
    if (!Screens.ready('todo')) {
      Screens.load('todo').then(() => this.app.agents.agentsRender(), () => {});
      return domEl('div', 'ui-empty ag-sec-empty', t('core.screen_loading'));
    }
    if (!this.panel) this.panel = new TodoAllView(this.app, true);
    this.panel.wake();
    return this.panel.el;
  }

  panelSync(shown) {
    const v = this.panel;
    if (!v || v.live === shown) return;
    if (shown) v.wake(); else v.sleep();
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
