const TODO_KEEP_FOCUS = ['.todo-check', '.todo-title', '.todo-more'];
const TODO_KEPT = new Map();

class TodoView extends View {
  constructor(app, toolId, reopen) {
    super();
    this.app = app;
    this.toolId = toolId;
    this.lifeKind = 'TodoView';
    this.data = undefined;
    this.err = '';
    this.reopen = reopen || (id => app.todos.open(id));
    this.draft = TODO_KEPT.get(toolId) || null;
    TODO_KEPT.delete(toolId);
    this.fresh = true;
    this.addMemo = '';
    this.doneOpen = false;
    this.drag = null;
    this.el = this.build();
    this.awake(a => a.sub('todo:' + toolId, m => this._onTopic(m), { keep: true }));
    this.awake(a => a.every(TODO_TICK_MS, () => todoTimeTick(this.el)));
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
    this.bar = top.appendChild(todoBar());
    this.wait = top.appendChild(domEl('div', 'todo-wait'));
    this.wait.setAttribute('role', 'status');
    this.fail = top.appendChild(domEl('div', 'todo-err'));
    this.fail.setAttribute('role', 'alert');
    this.note = root.appendChild(domEl('div', 'todo-note'));
    this.left = root.appendChild(UIKit.button({ label: t('todo.left_copy'), size: 'sm', cls: 'todo-left', onClick: () => this._copyLeft() }));
    this.list = root.appendChild(domEl('div', 'todo-list'));
    this.list.setAttribute('role', 'list');
    this._bindDrag();
    this.addForm = root.appendChild(domEl('form', 'todo-add'));
    this.addTitle = this.addForm.appendChild(todoText(''));
    this.addTitle.classList.add('todo-add-title');
    this.addTitle.placeholder = t('todo.add_hint');
    this.addTitle.setAttribute('aria-label', t('todo.add_hint'));
    const add = this.addForm.appendChild(UIKit.button({ label: t('todo.add'), size: 'sm', cls: 'todo-add-go' }));
    add.type = 'submit';
    this.addRest = this.addForm.appendChild(domEl('div', 'todo-add-rest todo-rest ui-scroll-sm'));
    this.addRest.setAttribute('role', 'status');
    this.listen(this.addTitle, 'input', () => this._addHint());
    todoOnPaste(this.addTitle, rest => { this.addMemo = todoJoin([rest, this.addMemo]); this._addHint() });
    this._addHint();
    this.listen(this.addForm, 'submit', e => { e.preventDefault(); this._add() });
    this.doneList = root.appendChild(domEl('div', 'todo-list todo-done-list'));
    this.doneList.setAttribute('role', 'list');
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

  _addCut() {
    const cut = todoSplit(this.addTitle.value);
    return { title: cut.title, memo: todoJoin([cut.memo, this.addMemo]) };
  }

  _addHint() {
    if (!this.addTitle.value) this.addMemo = '';
    const { memo } = this._addCut();
    this.addRest.textContent = memo && t('todo.rest', { n: TODO_TITLE_MAX }) + '\n' + memo;
    this.addRest.hidden = !memo;
  }

  async _add() {
    const cut = this._addCut(), typed = this.addTitle.value;
    if (!cut.title || this.adding) return;
    this.adding = true;
    const ok = await this._change({ op: 'add', ...cut });
    this.adding = false;
    if (!ok || this.addTitle.value !== typed) return;
    this.addTitle.value = '';
    this._addHint();
  }

  async _copyLeft() {
    if (await ClipboardWriter.write(todoPlain(this.data.left))) Toast.show(t('todo.left_copied'), 'ok');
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
    const left = !!d && !this.draft && !!d.left;
    const note = d === undefined ? t('core.screen_loading') : d === null ? t('todo.gone') : d.items.length || this.draft ? '' : left ? t('todo.left', { n: d.left.length }) : t('todo.empty');
    this.left.hidden = !left;
    this.note.textContent = note;
    this.note.hidden = !note;
    for (const el of [this.list, this.doneList, this.bar, this.addForm, this.auto.parentNode, this.count]) el.hidden = !d;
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
    todoBarSet(this.bar, todoDone(d.items), d.items.filter(i => i.state === 'doing').length, d.items.length);
    this.auto.checked = d.auto;
    this._renderList();
    if (this.fresh) this._firstFocus();
  }

  _firstFocus() {
    this.fresh = false;
    const pane = this.el.closest('.pn');
    if (this.app.isMobile || !pane || pane.dataset.paneid !== this.app.focused || !this.el.offsetParent || DialogStack.stack.length || Menu._cur) return;
    (this.el.querySelector('.todo-f-title') || this.addTitle).focus({ preventScroll: true });
  }

  _groups() {
    const d = this.draft;
    return todoGrouped(this._items().map(i => (d && d.id === i.id ? { ...i, state: d.base.state, wait: d.base.wait } : i)), this.toolId);
  }

  _renderList() {
    if (this.drag) { this.drag.late = true; return }
    const refocus = this._focusKeep();
    const open = [], done = [];
    for (const g of this._groups()) {
      const out = g.key === 'done' ? done : open;
      out.push({ head: g.key, n: g.items.length });
      const rows = g.items.map(i => ({ item: this._item(i.id), form: !!this.draft && this.draft.id === i.id }));
      if (g.key !== 'done' || this.doneOpen) out.push(...rows);
      else out.push(...rows.filter(r => r.form));
    }
    if (this.draft && !this._item(this.draft.id)) open.push({ item: { id: this.draft.id, result: '' }, form: true });
    const opts = {
      key: r => (r.head ? 'head:' + r.head : (r.form ? 'form:' : 'row:') + r.item.id),
      sig: r => (r.head ? JSON.stringify([r.n, this.doneOpen]) : r.form ? '' : JSON.stringify([r.item, this._people(r.item), this._waitsFor(r.item)])),
      build: r => (r.head ? this._headEl(r.head, r.n) : r.form ? this._formEl(r.item) : this._rowEl(r.item)),
    };
    reconcileList(this.list, open, opts);
    reconcileList(this.doneList, done, opts);
    todoTimeTick(this.el);
    refocus();
  }

  _headEl(key, n) {
    const head = domEl('div', 'todo-group group-' + key);
    head.setAttribute('role', 'listitem');
    if (key === 'done') {
      const b = head.appendChild(UIKit.button({ icon: this.doneOpen ? 'chevron-down' : 'chevron-right', label: TODO_GROUP_LABELS.done(), kind: 'ghost', size: 'sm',
        cls: 'todo-done-fold', onClick: () => { this.doneOpen = !this.doneOpen; this.render(); this._foldFocus() } }));
      b.setAttribute('aria-expanded', String(this.doneOpen));
    } else head.appendChild(domEl('span', 'todo-group-name', TODO_GROUP_LABELS[key]()));
    head.appendChild(domEl('span', 'todo-group-n', String(n)));
    return head;
  }

  _foldFocus() {
    const b = this.doneList.querySelector('.todo-done-fold');
    if (b) b.focus();
  }

  _groupItems(id) {
    const g = this._groups().find(x => x.items.some(i => i.id === id));
    return g ? g.items : [];
  }

  _dropAt(e) {
    const row = e.target.closest('.todo-row');
    if (!this.drag || !row || !this.drag.ids.includes(row.dataset.item)) return null;
    const box = row.getBoundingClientRect();
    return { row, above: e.clientY < box.top + box.height / 2 };
  }

  _dropMark(at) {
    for (const el of this.list.querySelectorAll('.drag-above,.drag-below')) el.classList.remove('drag-above', 'drag-below');
    if (at) at.row.classList.add(at.above ? 'drag-above' : 'drag-below');
  }

  _bindDrag() {
    this.listen(this.list, 'dragstart', e => {
      const row = e.target.closest('.todo-row');
      if (!row) return;
      this.drag = { id: row.dataset.item, ids: this._groupItems(row.dataset.item).map(i => i.id), late: false };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', row.querySelector('.todo-title').textContent);
    });
    this.listen(this.list, 'dragover', e => {
      const at = this._dropAt(e);
      if (at) e.preventDefault();
      this._dropMark(at);
    });
    this.listen(this.list, 'drop', e => {
      const at = this._dropAt(e);
      if (!at) return;
      e.preventDefault();
      e.stopPropagation();
      const id = this.drag.id;
      const before = todoDrop(this._items(), this._groupItems(id), id, at.row.dataset.item, at.above);
      if (before !== undefined) this._change({ op: 'move', item: id, before });
    });
    this.listen(this.list, 'dragend', () => {
      const late = this.drag && this.drag.late;
      this.drag = null;
      this._dropMark(null);
      if (late) this.render();
    });
  }

  _focusKeep() {
    const cur = document.activeElement;
    const row = cur && this.el.contains(cur) ? cur.closest('.todo-row') : null;
    const sel = row && TODO_KEEP_FOCUS.find(s => cur.matches(s));
    if (!sel) return () => {};
    return () => {
      if (!cur.isConnected && !this._focus(row.dataset.item, sel)) this._foldFocus();
    };
  }

  _focus(id, sel) {
    const el = this.el.querySelector('[data-item="' + CSS.escape(id) + '"] ' + sel);
    if (el) el.focus();
    return !!el;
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
    const waits = this._waitsFor(item);
    const done = item.state === 'done';
    if (waits.length) row.classList.add('waits');
    row.draggable = !done && !this.app.isMobile;
    row.appendChild(domEl('span', 'todo-grip')).setAttribute('aria-hidden', 'true');
    row.appendChild(this._checkEl(item, waits));
    const main = row.appendChild(domEl('div', 'todo-main'));
    const title = main.appendChild(domEl('button', 'todo-title', item.title));
    title.type = 'button';
    title.addEventListener('click', () => this._edit(item));
    if (item.reason) main.appendChild(domEl('div', 'todo-reason', item.reason));
    if (item.result) main.appendChild(domEl('div', 'todo-result', item.result));
    if (item.memo) main.appendChild(domEl('div', 'todo-memo', item.memo));
    if (waits.length) main.appendChild(domEl('div', 'todo-sub', t('todo.waits_for', { names: waits.join(', ') })));
    for (const p of this._people(item)) {
      if (p.name) main.appendChild(UIKit.button({ label: p.text(p.name), kind: 'ghost', size: 'sm', cls: 'todo-who', onClick: () => this._go(p.tool) }));
      else main.appendChild(domEl('div', 'todo-sub', p.text(t('todo.no_tab'))));
    }
    row.appendChild(todoTimeEl(item));
    row.appendChild(UIKit.button({ icon: 'ellipsis', title: t('sidebar.menu_more'), kind: 'ghost', size: 'sm', cls: 'todo-more',
      onClick: e => this._moreMenu(item, e.currentTarget) }));
    return row;
  }

  _menu(items, el) {
    const b = el.getBoundingClientRect();
    UIKit.menu(items, { at: { x: b.left, y: b.bottom }, cls: 'row-menu' });
  }

  _checkEl(item, waits) {
    const done = item.state === 'done';
    const label = done ? t('todo.reopen') : waits.length ? t('todo.err_not_ready') : t('todo.complete');
    const b = UIKit.button({ icon: done ? TODO_STATE_ICONS.done : undefined, title: label, kind: 'ghost', size: 'sm', cls: 'todo-check',
      onClick: () => { if (done || !waits.length) this._setState(item, done ? 'todo' : 'done') } });
    if (!done) b.appendChild(domEl('span', 'todo-ring'));
    if (!done && waits.length) b.setAttribute('aria-disabled', 'true');
    b.setAttribute('aria-label', label + ': ' + item.title);
    return b;
  }

  _setState(item, state) {
    if (state === item.state) return;
    if (state !== 'blocked') { this._change({ op: 'edit', item: item.id, rev: item.rev, patch: { state } }); return }
    if (!this._edit(item)) return;
    const el = this.el.querySelector('.todo-f-state');
    el.value = state;
    el.dispatchEvent(new Event('change'));
  }

  _moreMenu(item, el) {
    const items = this._items(), group = this._groupItems(item.id);
    const up = todoStep(items, group, item.id, -1), down = todoStep(items, group, item.id, 1);
    const ready = todoReady(items, item);
    const states = TODO_STATES.filter(s => s !== item.state).map(s => ({
      id: s, label: t('todo.set_state', { state: TODO_STATE_LABELS[s]() }), icon: TODO_STATE_ICONS[s],
      disabled: !ready && (s === 'doing' || s === 'done') ? t('todo.err_not_ready') : false,
      onClick: () => this._setState(item, s),
    }));
    const move = before => this._change({ op: 'move', item: item.id, before });
    this._menu([
      { id: 'edit', label: t('todo.edit'), icon: 'pencil', onClick: () => this._edit(item) },
      { id: 'up', label: t('todo.up'), icon: 'arrow-up', disabled: up === undefined, onClick: () => move(up) },
      { id: 'down', label: t('todo.down'), icon: 'arrow-down', disabled: down === undefined, onClick: () => move(down) },
      { sep: true },
      ...states,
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
    const el = this.el.querySelector('.todo-f-title');
    if (el) el.focus();
    return true;
  }

  _formEl(item) {
    return todoForm(this.draft, item, this._items(), () => this._save(), () => this._cancel());
  }

  _cancel() {
    const draft = this.draft;
    this._close();
    this._offerBack(draft);
  }

  dispose() {
    const draft = this.disposed ? null : this.draft;
    super.dispose();
    if (draft && !draft.saving) this._offerBack(draft);
  }

  _offerBack(draft) {
    if (!Object.keys(todoPatch(draft)).length) return;
    const toast = Toast.show(t('todo.dropped', { title: draft.base.title }), '', WINDOW_CLOSE_UNDO_MS, { id: 'todo-undo',
      actions: [{ label: WINDOW_CLOSE_UNDO_LABEL, onClick: () => { toast.close(); this._takeBack(draft) } }] });
  }

  _takeBack(draft) {
    const { todos } = this.app, tabs = [...todos.views.values()];
    const at = this.disposed ? tabs.find(v => v._item && (v.toolId === this.toolId || v._item(draft.id))) : this;
    if (!at) {
      TODO_KEPT.set(this.toolId, draft);
      this.reopen(this.toolId);
      return;
    }
    if (tabs.includes(at)) todos.open(at.toolId);
    at._resume(draft);
  }

  _resume(draft) {
    if (this.draft && Object.keys(todoPatch(this.draft)).length) {
      this.err = t('todo.err_editing');
      this.render();
      this._offerBack(draft);
      return;
    }
    this.draft = draft;
    this.err = '';
    this.render();
    const el = this.el.querySelector('.todo-f-title');
    if (el) el.focus();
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
