function todoField(label, control) {
  const row = domEl('label', 'todo-field');
  row.appendChild(domEl('span', 'todo-field-label', label));
  row.appendChild(control);
  return row;
}

function todoText(value, max) {
  const el = domEl('input', 'ui-input');
  el.type = 'text';
  el.value = value;
  if (max) el.maxLength = max;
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
  const title = todoText(now.title, TODO_TITLE_MAX);
  title.classList.add('todo-f-title');
  title.addEventListener('input', () => { now.title = title.value });
  const memo = domEl('textarea', 'ui-input todo-f-memo');
  memo.rows = 4;
  memo.value = now.memo;
  memo.addEventListener('input', () => { now.memo = memo.value });
  const state = domEl('select', 'ui-select todo-f-state');
  for (const s of TODO_STATES) {
    const o = state.appendChild(domEl('option', '', TODO_STATE_LABELS[s]()));
    o.value = s;
  }
  state.value = now.state;
  const reason = todoText(now.reason);
  reason.classList.add('todo-f-reason');
  reason.addEventListener('input', () => { now.reason = reason.value });
  const why = todoField(t('todo.reason'), reason);
  why.hidden = now.state !== 'blocked';
  state.addEventListener('change', () => {
    now.state = state.value;
    why.hidden = now.state !== 'blocked';
    if (!why.hidden) reason.focus();
  });
  form.append(todoField(t('todo.title'), title), todoField(t('todo.memo'), memo), todoField(t('todo.state'), state), why);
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
