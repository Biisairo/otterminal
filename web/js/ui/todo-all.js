class TodoAllView extends View {
  constructor(app, panel) {
    super();
    this.app = app;
    this.panel = !!panel;
    this.toolId = TODO_ALL;
    this.lifeKind = 'TodoAllView';
    this.one = null;
    this.live = false;
    this.el = this.build();
    this.awake(a => a.every(TODO_TICK_MS, () => todoTimeTick(this.body)));
    this.render();
  }

  build() {
    const root = domEl('div', 'todo-all ui-scroll');
    root.classList.toggle('in-panel', this.panel);
    const bar = root.appendChild(domEl('div', 'todo-all-bar'));
    this.backBtn = bar.appendChild(UIKit.button({ icon: 'arrow-left', label: t('todo.all_back'), kind: 'ghost', size: 'sm', cls: 'todo-all-back', onClick: () => this.back() }));
    this.pop = bar.appendChild(UIKit.button({ label: t('todo.pop'), title: t('todo.pop_hint'), kind: 'ghost', size: 'sm', cls: 'todo-all-pop', onClick: () => this._pop() }));
    this.note = root.appendChild(domEl('div', 'todo-note'));
    this.body = root.appendChild(domEl('div', 'todo-all-body'));
    this.hold = root.appendChild(domEl('div', 'todo-all-one'));
    return root;
  }

  wake() {
    this.live = true;
    super.wake();
    if (this.one) this.one.wake();
  }

  sleep() {
    this.live = false;
    super.sleep();
    if (this.one) this.one.sleep();
  }

  dispose() {
    if (this.one) this.one.dispose();
    this.one = null;
    super.dispose();
  }

  enter(toolId) {
    if (this.one) this.one.dispose();
    this.one = new TodoView(this.app, toolId, id => { if (this.disposed) this.app.todos.open(id); else this.enter(id) });
    this.hold.appendChild(this.one.el);
    if (this.live) this.one.wake();
    this.render();
    this.backBtn.focus();
  }

  back() {
    const id = this.one && this.one.toolId;
    if (this.one) this.one.dispose();
    this.one = null;
    this.render();
    const card = id && this.body.querySelector('[data-tool="' + CSS.escape(id) + '"] .todo-card-open');
    if (card) card.focus();
  }

  _pop() {
    if (this.one) this.app.todos.open(this.one.toolId);
    else this.app.todos.openAll();
  }

  _name(toolId) {
    return this.app.tool.life.liveToolName(toolId) || t('todo.no_tab');
  }

  render() {
    const all = this.app.todos.all, one = !!this.one;
    this.backBtn.hidden = !one;
    this.pop.hidden = !one && !this.panel;
    this.pop.parentNode.hidden = !one && !this.panel;
    this.body.hidden = one;
    this.hold.hidden = !one;
    const note = one ? '' : !all ? t('core.screen_loading') : all.length ? '' : t('todo.all_empty');
    this.note.textContent = note;
    this.note.hidden = !note;
    if (one || !all) return;
    const asks = todoAsks(all), rows = [];
    if (asks.length) rows.push({ head: 'ask', n: asks.length }, ...asks.map(ask => ({ ask })));
    if (all.length) rows.push({ head: 'agents', n: all.length }, ...todoAgents(all).map(agent => ({ agent })));
    const focus = this._focusKeep();
    reconcileList(this.body, rows, {
      key: r => (r.head ? 'head:' + r.head : r.ask ? 'ask:' + r.ask.item.id : 'agent:' + r.agent.toolId),
      sig: r => JSON.stringify([r, r.head ? '' : this._name(r.ask ? r.ask.tool : r.agent.toolId)]),
      build: r => (r.head ? this._headEl(r) : r.ask ? this._askEl(r.ask) : this._cardEl(r.agent)),
    });
    todoTimeTick(this.body);
    focus();
  }

  _focusKeep() {
    const cur = document.activeElement;
    const row = cur && this.body.contains(cur) ? cur.closest('[data-focus]') : null;
    return () => {
      if (!row || cur.isConnected) return;
      const el = this.body.querySelector('[data-focus="' + CSS.escape(row.dataset.focus) + '"]');
      if (el) (el.matches('button') ? el : el.querySelector('button')).focus();
    };
  }

  _headEl(r) {
    const head = domEl('div', 'todo-group group-' + r.head);
    head.append(domEl('span', 'todo-group-name', r.head === 'ask' ? TODO_GROUP_LABELS.ask() : t('todo.all_agents')), domEl('span', 'todo-group-n', String(r.n)));
    return head;
  }

  _askEl({ tool, item }) {
    const b = domEl('button', 'todo-ask state-blocked');
    b.type = 'button';
    b.title = t('todo.ask_go');
    b.dataset.focus = 'ask:' + item.id;
    b.append(domEl('span', 'todo-ask-title', item.title), domEl('span', 'todo-reason', item.reason));
    const sub = b.appendChild(domEl('span', 'todo-ask-sub'));
    sub.append(domEl('span', 'todo-ask-who', this._name(tool)), todoTimeEl({ state: 'blocked', since: item.since }));
    b.addEventListener('click', () => { this.app.todos.leaveSheet(); this.app.attn.jumpToTool(tool) });
    return b;
  }

  _cardEl(a) {
    const card = domEl('div', 'todo-card state-doing' + (a.done === a.total ? ' over' : ''));
    card.dataset.tool = a.toolId;
    card.dataset.focus = 'agent:' + a.toolId;
    const open = card.appendChild(domEl('button', 'todo-card-open'));
    open.type = 'button';
    open.append(domEl('span', 'todo-card-name', this._name(a.toolId)), domEl('span', 'todo-count', t('todo.count', { done: a.done, n: a.total })));
    const bar = card.appendChild(todoBar());
    todoBarSet(bar, a.done, a.doing.length, a.total);
    if (a.doing.length) {
      const [first] = a.doing, more = a.doing.length - 1;
      const now = card.appendChild(domEl('div', 'todo-card-now'));
      now.append(domEl('span', 'todo-card-title', more ? t('todo.and_more', { title: first.title, n: more }) : first.title), todoTimeEl({ state: 'doing', since: first.since }));
    }
    if (a.stopped) card.appendChild(domEl('div', 'todo-card-stopped', t('todo.stopped', { n: a.stopped })));
    card.addEventListener('click', () => this.enter(a.toolId));
    return card;
  }
}
