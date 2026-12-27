const TODO_FIELDS = ['title', 'memo', 'state', 'reason', 'wait', 'after'];
const TODO_STATES = ['todo', 'doing', 'blocked', 'done'];
const TODO_GROUPS = ['ask', 'lost', 'doing', 'wait', 'next', 'done'];
const TODO_WAIT_LABELS = { user: () => t('todo.wait_user'), other: () => t('todo.wait_other') };
const TODO_GROUP_LABELS = {
  ask: () => t('todo.group_ask'),
  lost: () => t('todo.group_lost'),
  doing: () => t('todo.state_doing'),
  wait: () => t('todo.group_wait'),
  next: () => t('todo.group_next'),
  done: () => t('todo.state_done'),
};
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

function todoJoin(parts) {
  return parts.filter(Boolean).join('\n');
}

function todoSplit(text) {
  const all = text.replace(/\r\n?/g, '\n').trim();
  const [first, ...rest] = all.split('\n');
  const title = first.trim(), chars = [...title];
  if (chars.length > TODO_TITLE_MAX) return { title: chars.slice(0, TODO_TITLE_MAX - 1).join('') + '…', memo: all };
  return { title, memo: rest.join('\n').trim() };
}

function todoPlain(items) {
  return items.map(i => {
    const sub = todoJoin([i.memo, i.state === 'blocked' && i.reason && t('todo.reason') + ': ' + i.reason]);
    return '- [' + (i.state === 'done' ? 'x' : ' ') + '] ' + i.title + (sub && '\n' + sub.replace(/^/gm, '  '));
  }).join('\n');
}

function todoDraft(item) {
  const from = { ...item, wait: item.wait || 'user' };
  const pick = () => Object.fromEntries(TODO_FIELDS.map(k => [k, k === 'after' ? [...from.after] : from[k]]));
  return { id: item.id, rev: item.rev, base: pick(), now: pick() };
}

function todoPatch(draft) {
  const changed = TODO_FIELDS.filter(k => JSON.stringify(draft.now[k]) !== JSON.stringify(draft.base[k]));
  return Object.fromEntries(changed.map(k => [k, draft.now[k]]));
}

function todoGroupOf(item, self) {
  if (item.state === 'blocked') return item.assignee && item.assignee !== self ? 'lost' : item.wait === 'other' ? 'wait' : 'ask';
  return item.state === 'todo' ? 'next' : item.state;
}

function todoGrouped(items, self) {
  return TODO_GROUPS.map(key => ({ key, items: items.filter(i => todoGroupOf(i, self) === key) })).filter(g => g.items.length);
}

function todoDrop(items, group, id, target, above) {
  const was = group.findIndex(i => i.id === id);
  const rest = group.filter(i => i.id !== id);
  const near = rest.findIndex(i => i.id === target);
  if (was < 0 || near < 0) return undefined;
  const at = above ? near : near + 1;
  if (at === was) return undefined;
  if (at < rest.length) return rest[at].id;
  const all = items.filter(i => i.id !== id);
  const next = all[all.findIndex(i => i.id === target) + 1];
  return next ? next.id : null;
}

function todoStep(items, group, id, dir) {
  const at = group.findIndex(i => i.id === id);
  const to = group[at + dir];
  return at < 0 || !to ? undefined : todoDrop(items, group, id, to.id, dir < 0);
}

function todoReady(items, item) {
  return items.every(i => !item.after.includes(i.id) || i.state === 'done');
}

function todoDone(items) {
  return items.filter(i => i.state === 'done').length;
}

function todoSpan(ms) {
  const m = Math.floor(ms / TODO_MINUTE_MS), h = Math.floor(m / 60);
  if (m < 1) return '';
  if (h < 1) return t('todo.span_min', { m });
  return h < 24 ? t('todo.span_hour', { h, m: m % 60 }) : t('todo.span_day', { d: Math.floor(h / 24), h: h % 24 });
}

function todoTime(item, now) {
  if (item.state === 'done') {
    if (!item.spent) return '';
    const span = todoSpan(item.spent);
    return span ? t('todo.time_done', { span }) : t('todo.time_done_short');
  }
  if (!item.since || item.state === 'todo') return '';
  const span = todoSpan(now - item.since);
  if (!span) return t('todo.time_now');
  return item.state === 'doing' ? t('todo.time_doing', { span }) : t('todo.time_blocked', { span });
}

function todoTimeEl(item) {
  const el = domEl('span', 'todo-time', todoTime(item, Date.now()));
  Object.assign(el.dataset, { state: item.state, since: item.since || 0, spent: item.spent || 0 });
  return el;
}

function todoTimeTick(root) {
  const now = Date.now();
  for (const el of root.querySelectorAll('.todo-time')) {
    const d = el.dataset;
    const text = todoTime({ state: d.state, since: Number(d.since), spent: Number(d.spent) }, now);
    if (el.textContent !== text) el.textContent = text;
  }
}

function todoBar() {
  const bar = domEl('div', 'todo-bar');
  bar.setAttribute('role', 'progressbar');
  bar.append(domEl('i', 'todo-bar-done'), domEl('i', 'todo-bar-doing'));
  return bar;
}

function todoBarSet(bar, done, doing, n) {
  bar.hidden = !n;
  if (!n) return;
  bar.setAttribute('aria-valuemax', String(n));
  bar.setAttribute('aria-valuenow', String(done));
  bar.setAttribute('aria-label', t('todo.count', { done, n }));
  bar.title = t('todo.bar', { done, doing });
  bar.setAttribute('aria-valuetext', bar.title);
  bar.firstChild.style.width = (done / n) * 100 + '%';
  bar.lastChild.style.width = (doing / n) * 100 + '%';
}

function todoAsks(all) {
  const out = all.flatMap(a => a.asks.map(item => ({ tool: a.toolId, item })));
  return out.sort((a, b) => (a.item.since || Infinity) - (b.item.since || Infinity) || 0);
}

function todoAgents(all) {
  const over = a => a.done === a.total;
  return [...all.filter(a => !over(a)), ...all.filter(over)];
}
