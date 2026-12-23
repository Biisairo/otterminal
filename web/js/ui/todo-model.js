const TODO_FIELDS = ['title', 'memo', 'state', 'reason', 'after'];
const TODO_STATES = ['todo', 'doing', 'blocked', 'done'];
const TODO_STATE_ICONS = { todo: 'circle-dashed', doing: 'loader-circle', blocked: 'triangle-alert', done: 'circle-check' };
const TODO_STATE_LABELS = {
  todo: () => t('todo.state_todo'),
  doing: () => t('todo.state_doing'),
  blocked: () => t('todo.state_blocked'),
  done: () => t('todo.state_done'),
};
const TODO_WAITS = {
  turn: () => t('todo.wait_turn'),
  stopped: () => t('todo.wait_stopped'),
  unlinked: () => t('todo.wait_unlinked'),
};
const TODO_ERRS = {
  stale_item: () => t('todo.err_stale'),
  unknown_item: () => t('todo.err_unknown'),
  item_not_ready: () => t('todo.err_not_ready'),
  dependency_cycle: () => t('todo.err_cycle'),
  reason_required: () => t('todo.err_reason'),
  bad_title: () => t('todo.err_title'),
};

function todoErr(r) {
  const code = r.headers ? r.headers.get('X-Error-Code') : '';
  return Object.hasOwn(TODO_ERRS, code || '') ? TODO_ERRS[code]() : '';
}

function todoDraft(item) {
  const pick = () => Object.fromEntries(TODO_FIELDS.map(k => [k, k === 'after' ? [...item.after] : item[k]]));
  return { id: item.id, rev: item.rev, base: pick(), now: pick() };
}

function todoPatch(draft) {
  const changed = TODO_FIELDS.filter(k => JSON.stringify(draft.now[k]) !== JSON.stringify(draft.base[k]));
  return Object.fromEntries(changed.map(k => [k, draft.now[k]]));
}

function todoBefore(items, id, dir) {
  const at = items.findIndex(i => i.id === id);
  const to = at + dir;
  if (at < 0 || to < 0 || to >= items.length) return undefined;
  if (dir < 0) return items[to].id;
  return to + 1 < items.length ? items[to + 1].id : null;
}

function todoReady(items, item) {
  return items.every(i => !item.after.includes(i.id) || i.state === 'done');
}

function todoDone(items) {
  return items.filter(i => i.state === 'done').length;
}
