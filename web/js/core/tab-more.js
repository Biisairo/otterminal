async function tabMoreCwd(app, toolId) {
  if (!toolId) return '';
  const known = app.toolAny(toolId)?._cwd;
  if (known) return known;
  const r = await apiGet('/api/cwd', { query: { tool: toolId } });
  return (r.ok && r.data && r.data.cwd) || '';
}

function tabMoreSpan(cls, text) {
  const s = document.createElement('span');
  s.className = cls;
  const inner = document.createElement('bdi');
  inner.textContent = text;
  s.appendChild(inner);
  return s;
}

async function tabMoreFill(app, menu, toolIds) {
  if (Menu._cur !== menu) return;
  const rows = [...menu.el.querySelectorAll('.ui-menu-item')];
  rows.forEach((row, i) => row.lastElementChild.before(tabMoreSpan('tab-more-n', String(i + 1))));
  menu.render();
  const cwds = await Promise.all(toolIds.map(id => tabMoreCwd(app, id)));
  if (Menu._cur !== menu) return;
  rows.forEach((row, i) => {
    if (!cwds[i]) return;
    row.title = cwds[i];
    row.appendChild(tabMoreSpan('tab-more-path', app.editor.edPathTilde(cwds[i])));
  });
  menu.render();
}
