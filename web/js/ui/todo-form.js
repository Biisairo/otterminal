function todoField(label, control) {
  const row = domEl('label', 'todo-field');
  row.appendChild(domEl('span', 'todo-field-label', label));
  row.appendChild(control);
  return row;
}

function todoText(value) {
  const el = domEl('input', 'ui-input');
  el.type = 'text';
  el.value = value;
  return el;
}

function todoOnPaste(input, onRest) {
  input.addEventListener('paste', e => {
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    const { selectionStart: from, selectionEnd: to, value } = input;
    const cut = todoSplit(value.slice(0, from) + text + value.slice(to));
    if (!cut.memo) return;
    e.preventDefault();
    input.value = cut.title;
    onRest(cut.memo);
  });
}

function todoSelect(cls, labels, value) {
  const el = domEl('select', 'ui-select ' + cls);
  for (const [key, label] of Object.entries(labels)) el.appendChild(domEl('option', '', label())).value = key;
  el.value = value;
  return el;
}

function todoAfterBox(draft, items) {
  const box = domEl('fieldset', 'todo-after');
  box.appendChild(domEl('legend', 'todo-field-label', t('todo.after')));
  for (const other of items.filter(i => i.id !== draft.id)) {
    const row = box.appendChild(domEl('label', 'todo-after-row'));
    const check = row.appendChild(domEl('input', 'todo-after-on'));
    check.type = 'checkbox';
    check.checked = draft.now.after.includes(other.id);
    check.addEventListener('change', () => {
      const rest = draft.now.after.filter(id => id !== other.id);
      draft.now.after = check.checked ? [...rest, other.id] : rest;
    });
    row.appendChild(domEl('span', 'todo-after-name', other.title));
  }
  return box;
}

function todoForm(draft, item, items, onSave, onCancel) {
  const form = domEl('form', 'todo-form');
  const now = draft.now;
  const title = todoText(now.title);
  title.classList.add('todo-f-title');
  title.addEventListener('input', () => { now.title = title.value });
  const memo = domEl('textarea', 'ui-input todo-f-memo');
  memo.rows = 4;
  memo.value = now.memo;
  memo.addEventListener('input', () => { now.memo = memo.value });
  const moved = domEl('div', 'todo-rest', t('todo.rest', { n: TODO_TITLE_MAX }));
  moved.setAttribute('role', 'status');
  moved.hidden = true;
  todoOnPaste(title, rest => {
    now.title = title.value;
    now.memo = memo.value = todoJoin([rest, memo.value]);
    moved.hidden = false;
  });
  const state = todoSelect('todo-f-state', TODO_STATE_LABELS, now.state);
  const wait = todoSelect('todo-f-wait', TODO_WAIT_LABELS, now.wait);
  wait.addEventListener('change', () => { now.wait = wait.value });
  const reason = todoText(now.reason);
  reason.classList.add('todo-f-reason');
  reason.addEventListener('input', () => { now.reason = reason.value });
  const why = todoField(t('todo.reason'), reason);
  const waits = todoField(t('todo.wait_for'), wait);
  why.hidden = waits.hidden = now.state !== 'blocked';
  state.addEventListener('change', () => {
    now.state = state.value;
    why.hidden = waits.hidden = now.state !== 'blocked';
    if (!why.hidden) reason.focus();
  });
  form.append(todoField(t('todo.title'), title), moved, todoField(t('todo.memo'), memo), todoField(t('todo.state'), state), why, waits);
  if (items.length > 1) form.appendChild(todoAfterBox(draft, items));
  if (item.result) {
    const box = form.appendChild(domEl('div', 'todo-field'));
    box.append(domEl('span', 'todo-field-label', t('todo.result')), domEl('div', 'todo-f-result', item.result));
  }
  const foot = form.appendChild(domEl('div', 'todo-form-foot'));
  const save = UIKit.button({ label: t('todo.save'), kind: 'primary', size: 'sm', cls: 'todo-save' });
  save.type = 'submit';
  foot.append(save, UIKit.button({ label: t('core.cancel'), size: 'sm', cls: 'todo-cancel', onClick: onCancel }));
  form.addEventListener('submit', e => { e.preventDefault(); onSave() });
  form.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing) return;
    e.preventDefault();
    e.stopPropagation();
    onCancel();
  });
  return form;
}
