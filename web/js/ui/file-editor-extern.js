class FileEditorExtern {
  constructor(ed) {
    this.ed = ed;
    this.modal = null;
    this.merge = null;
  }

  sync() {
    const d = this.ed._doc;
    this.ed.notice.extern(!!(d && d.ext && this.ed._view), () => this.diff());
  }

  async diff() {
    const d = this.ed._doc, path = this.ed.filePath;
    if (!d || !d.buf || this.modal) return;
    const [, r] = await Promise.all([Screens.load('git'), app.editor.doc._edDocRead(path, d.encoding)]);
    if (this.modal || this.ed._doc !== d || !d.buf) return;
    if (!r.ok) { this.ed.note(saveFailText(r, t('editor.extern_fail'))); return }
    const body = document.createElement('div');
    body.className = 'fe-extern-body';
    const heads = document.createElement('div');
    heads.className = 'fe-extern-heads';
    for (const key of ['editor.extern_disk', 'editor.extern_mine']) {
      const h = document.createElement('div');
      h.textContent = t(key);
      heads.appendChild(h);
    }
    const wrap = document.createElement('div');
    wrap.className = 'git-diff-cm side-by-side';
    const pane = document.createElement('div');
    pane.className = 'git-diff-pane';
    wrap.appendChild(pane);
    const box = document.createElement('div');
    box.className = 'fe-extern-view';
    box.appendChild(wrap);
    body.append(heads, box);
    this.modal = UIKit.modal({
      cls: 'fe-extern-diff', boxCls: 'fe-extern-box', title: t('editor.extern_title', { name: this.ed.name }), body,
      onClose: () => this.drop(),
    });
    document.body.appendChild(this.modal.el);
    this.mount(pane, r.text, d.buf.doc, path);
  }

  mount(pane, disk, mine, path) {
    const opts = { diff: true, readOnly: true, wordWrap: true, fontSize: edFontSize() };
    const a = edCmExtensions(opts), b = edCmExtensions(opts);
    const side = (cls) => CM.EditorView.editorAttributes.of({ class: cls });
    const mv = new CM.MergeView({
      a: { doc: disk, extensions: [...a.extensions, gitDiffPhrases(), side('git-diff-side-orig')] },
      b: { doc: mine, extensions: [...b.extensions, gitDiffPhrases(), side('git-diff-side-mod')] },
      parent: pane, diffConfig: { override: gitDiffBounded },
    });
    mv.dom.classList.add('ui-scroll');
    this.merge = mv;
    edCmLangLoad(path).then((lang) => {
      if (this.merge !== mv || !lang) return;
      mv.a.dispatch({ effects: a.cmp.lang.reconfigure(lang) });
      mv.b.dispatch({ effects: b.cmp.lang.reconfigure(lang) });
    });
  }

  drop() {
    if (this.merge) this.merge.destroy();
    this.merge = null;
    this.modal = null;
  }

  close() {
    if (this.modal) this.modal.close();
  }
}
