const TODO_KEEP_FOCUS = ['.todo-state', '.todo-title', '.todo-more'];

class TodoView extends View {
  constructor(app, toolId) {
    super();
    this.app = app;
    this.toolId = toolId;
    this.lifeKind = 'TodoView';
    this.data = undefined;
    this.err = '';
    this.draft = null;
    this.el = this.build();
    this.awake(a => a.sub('todo:' + toolId, m => this._onTopic(m)));
    this.render();
  }

  build() {
    const root = domEl('div', 'todo-view ui-scroll');
    const top = root.appendChild(domEl('div', 'todo-top'));
    const head = top.appendChild(domEl('div', 'todo-head'));
    this.owner = head.appendChild(UIKit.button({ label: ' ', kind: 'ghost', size: 'sm', cls: 'todo-owner', onClick: () => this._go(this.toolId) }));
    this.count = head.appendChild(domEl('span', 'todo-count'));
    const auto = head.appendChild(domEl('label', 'todo-auto'));
    auto.title = t('todo.auto_hint');
    auto.appendChild(domEl('span', '', t('todo.auto')));
    this.auto = auto.appendChild(domEl('input', 'ui-switch todo-auto-on'));
    this.auto.type = 'checkbox';
    this.listen(this.auto, 'change', () => this._send(TODOS_AUTO_API, { on: this.auto.checked }));
    this.wait = top.appendChild(domEl('div', 'todo-wait'));
    this.wait.setAttribute('role', 'status');
    this.fail = top.appendChild(domEl('div', 'todo-err'));
    this.fail.setAttribute('role', 'alert');
    this.note = root.appendChild(domEl('div', 'todo-note'));
    this.list = root.appendChild(domEl('div', 'todo-list'));
    this.list.setAttribute('role', 'list');
    this.addForm = root.appendChild(domEl('form', 'todo-add'));
    this.addTitle = this.addForm.appendChild(todoText('', TODO_TITLE_MAX));
    this.addTitle.classList.add('todo-add-title');
    this.addTitle.placeholder = t('todo.add_hint');
    this.addTitle.setAttribute('aria-label', t('todo.add_hint'));
    const add = this.addForm.appendChild(UIKit.button({ label: t('todo.add'), size: 'sm', cls: 'todo-add-go' }));
    add.type = 'submit';
    this.listen(this.addForm, 'submit', e => { e.preventDefault(); this._add() });
    return root;
  }

  _onTopic(m) {
    if (!m || m.kind !== 'full') return;
    this.data = m.data;
    this.render();
  }

  async _send(path, body) {
    const r = await apiPost(path, { id: this.toolId, ...body });
    if (this.disposed) return r.ok;
    const now = r.ok ? r.data : r.data && r.data.todo;
    if (now && Array.isArray(now.items)) this.data = now;
    this.err = r.ok ? '' : todoErr(r) || apiErrText(r, t('todo.fail'));
    this.render();
    return r.ok;
  }

  _change(body) {
    return this._send(TODOS_CHANGE_API, body);
  }

  async _add() {
    const title = this.addTitle.value.trim();
    if (!title || this.adding) return;
    this.adding = true;
    const ok = await this._change({ op: 'add', title });
    this.adding = false;
    if (ok && this.addTitle.value.trim() === title) this.addTitle.value = '';
  }

  _items() {
    return this.data ? this.data.items : [];
  }

  _item(id) {
    return this._items().find(i => i.id === id);
  }

  _name(toolId) {
    const loc = this.app.tool.life.findToolLocation(toolId);
    return loc ? this.app.tool.life._toolName(toolId) : '';
  }

  _go(toolId) {
    this.app.attn.jumpToTool(toolId);
  }

  render() {
    const d = this.data;
    const note = d === undefined ? t('core.screen_loading') : d === null ? t('todo.gone') : d.items.length || this.draft ? '' : t('todo.empty');
    this.note.textContent = note;
    this.note.hidden = !note;
    for (const el of [this.list, this.addForm, this.auto.parentNode, this.count]) el.hidden = !d;
    const name = this._name(this.toolId);
    this.owner.querySelector('.ui-btn-label').textContent = name || t('todo.no_tab');
    this.owner.disabled = !name;
    const wait = d && Object.hasOwn(TODO_WAITS, d.waiting) ? TODO_WAITS[d.waiting]() : '';
    this.wait.textContent = wait;
    this.wait.hidden = !wait;
    this.fail.textContent = this.err;
    this.fail.hidden = !this.err;
    if (!d) return;
    this.count.textContent = t('todo.count', { done: todoDone(d.items), n: d.items.length });
    this.auto.checked = d.auto;
    this._renderList();
  }

  _renderList() {
    const refocus = this._focusKeep();
    const items = this._items();
    const rows = items.map(item => ({ item, form: !!this.draft && this.draft.id === item.id }));
    if (this.draft && !this._item(this.draft.id)) rows.push({ item: { id: this.draft.id, result: '' }, form: true });
    reconcileList(this.list, rows, {
      key: r => (r.form ? 'form:' : 'row:') + r.item.id,
      sig: r => (r.form ? '' : JSON.stringify([r.item, this._people(r.item), this._waitsFor(r.item)])),
      build: r => (r.form ? this._formEl(r.item) : this._rowEl(r.item)),
    });
    refocus();
  }

  _focusKeep() {
    const cur = document.activeElement;
    const row = cur && this.list.contains(cur) ? cur.closest('.todo-row') : null;
    const sel = row && TODO_KEEP_FOCUS.find(s => cur.matches(s));
    if (!sel) return () => {};
    return () => {
      if (!cur.isConnected) this._focus(row.dataset.item, sel);
    };
  }

  _focus(id, sel) {
    const el = this.list.querySelector('[data-item="' + CSS.escape(id) + '"] ' + sel);
    if (el) el.focus();
  }

  _people(item) {
    const out = [];
    if (item.assignee && item.assignee !== this.toolId) out.push({ tool: item.assignee, name: this._name(item.assignee), text: n => t('todo.assignee', { name: n }) });
    if (item.origin) out.push({ tool: item.origin.tool, name: this._name(item.origin.tool), text: n => t('todo.origin', { name: n }) });
    return out;
  }

  _waitsFor(item) {
    return this._items().filter(i => item.after.includes(i.id) && i.state !== 'done').map(i => i.title);
  }

  _rowEl(item) {
    const row = domEl('div', 'todo-row state-' + item.state);
    row.dataset.item = item.id;
    row.setAttribute('role', 'listitem');
    row.appendChild(UIKit.button({ icon: TODO_STATE_ICONS[item.state], label: TODO_STATE_LABELS[item.state](), kind: 'ghost', size: 'sm', cls: 'todo-state',
      title: t('todo.state_change'), onClick: e => this._stateMenu(item, e.currentTarget) }));
    const main = row.appendChild(domEl('div', 'todo-main'));
    const title = main.appendChild(domEl('button', 'todo-title', item.title));
    title.type = 'button';
    title.addEventListener('click', () => this._edit(item));
    if (item.reason) main.appendChild(domEl('div', 'todo-reason', item.reason));
    if (item.result) main.appendChild(domEl('div', 'todo-result', item.result));
    if (item.memo) main.appendChild(domEl('div', 'todo-memo', item.memo));
    const waits = this._waitsFor(item);
    if (waits.length) main.appendChild(domEl('div', 'todo-sub', t('todo.waits_for', { names: waits.join(', ') })));
    for (const p of this._people(item)) {
      if (p.name) main.appendChild(UIKit.button({ label: p.text(p.name), kind: 'ghost', size: 'sm', cls: 'todo-who', onClick: () => this._go(p.tool) }));
      else main.appendChild(domEl('div', 'todo-sub', p.text(t('todo.no_tab'))));
    }
    row.appendChild(UIKit.button({ icon: 'ellipsis', title: t('sidebar.menu_more'), kind: 'ghost', size: 'sm', cls: 'todo-more',
      onClick: e => this._moreMenu(item, e.currentTarget) }));
    return row;
  }

  _menu(items, el) {
    const b = el.getBoundingClientRect();
    UIKit.menu(items, { at: { x: b.left, y: b.bottom }, cls: 'row-menu' });
  }

  _stateMenu(item, el) {
    const ready = todoReady(this._items(), item);
    this._menu(TODO_STATES.map(s => ({
      id: s, label: TODO_STATE_LABELS[s](), icon: TODO_STATE_ICONS[s], cur: s === item.state,
      disabled: !ready && (s === 'doing' || s === 'done') ? t('todo.err_not_ready') : false,
      onClick: () => this._setState(item, s),
    })), el);
  }

  _setState(item, state) {
    if (state === item.state) return;
    if (state !== 'blocked') { this._change({ op: 'edit', item: item.id, rev: item.rev, patch: { state } }); return }
    if (!this._edit(item)) return;
    const el = this.list.querySelector('.todo-f-state');
    el.value = state;
    el.dispatchEvent(new Event('change'));
  }

  _moreMenu(item, el) {
    const items = this._items();
    const up = todoBefore(items, item.id, -1), down = todoBefore(items, item.id, 1);
    const move = before => this._change({ op: 'move', item: item.id, before });
    this._menu([
      { id: 'edit', label: t('todo.edit'), icon: 'pencil', onClick: () => this._edit(item) },
      { id: 'up', label: t('todo.up'), icon: 'arrow-up', disabled: up === undefined, onClick: () => move(up) },
      { id: 'down', label: t('todo.down'), icon: 'arrow-down', disabled: down === undefined, onClick: () => move(down) },
      { sep: true },
      { id: 'remove', label: t('todo.remove'), icon: 'trash-2', danger: true, onClick: () => this._remove(item) },
    ], el);
  }

  async _remove(item) {
    const yes = await UIKit.ask({
      msg: item.state === 'doing' ? t('todo.q_remove_doing', { title: item.title }) : t('todo.q_remove', { title: item.title }),
      escValue: false,
      actions: [{ label: t('core.cancel'), value: false }, { label: t('todo.remove'), kind: 'danger', value: true }],
    });
    if (yes) await this._change({ op: 'remove', item: item.id, rev: item.rev });
  }

  _edit(item) {
    if (this.draft && Object.keys(todoPatch(this.draft)).length) {
      this.err = t('todo.err_editing');
      this.render();
      return false;
    }
    this.err = '';
    this.draft = todoDraft(item);
    this.render();
    const el = this.list.querySelector('.todo-f-title');
    if (el) el.focus();
    return true;
  }

  _formEl(item) {
    return todoForm(this.draft, item, this._items(), () => this._save(), () => this._close());
  }

  _close() {
    const id = this.draft.id;
    this.draft = null;
    this.err = '';
    this.render();
    this._focus(id, '.todo-title');
  }

  async _save() {
    const draft = this.draft;
    const patch = todoPatch(draft);
    if (!Object.keys(patch).length) { this._close(); return }
    if (draft.saving) return;
    draft.saving = true;
    const ok = await this._change({ op: 'edit', item: draft.id, rev: draft.rev, patch });
    draft.saving = false;
    if (this.draft !== draft) return;
    if (ok) { this._close(); return }
    const now = this._item(draft.id);
    if (now) draft.rev = now.rev;
  }
}
