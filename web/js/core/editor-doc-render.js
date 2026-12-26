/**
 * 문서 렌더 뷰의 배선 (DOC_RENDER_VIEW_SRS 묶음 A·B).
 *
 * 뷰 자체는 `ui/doc-render.js` 에 있고 여기 있는 것은 **어디에 서는가**다 —
 * 버튼이 어느 편집기에 붙는지, 렌더 탭이 어느 칸에 열리는지.
 */
class EditorDocRender extends Controller {

  // FR-DRV-1: 확장자가 정한다. 표는 `constants-file.js` 한 자리다.
  _docRenderKind(path) {
    const m = String(path || '').toLowerCase().match(/(\.[^./\\]+)$/);
    return (m && DOC_RENDER_EXTS[m[1]]) || '';
  }

  /**
   * `FileEditor` 가 편집기를 세운 직후에 불린다. 하는 일은 둘이다.
   *
   * ① 이 파일의 렌더 뷰들에게 **버퍼가 생겼음을 알린다.** 렌더 탭을 먼저 열고 소스
   *    탭을 나중에 열 수 있으므로, 이 통지가 없으면 그 렌더 뷰는 디스크의 내용에
   *    머문다.
   * ② 렌더할 수 있는 문서면 **버튼을 세운다** (FR-DRV-2·3). 그렇지 않으면 자리를
   *    만들지 않는다 — 눌리지만 아무 일도 하지 않는 버튼은 고장으로 읽힌다.
   */
  docRenderMount(view) {
    if (!view || !view.el || !view.filePath) return;
    const d = this.app.editor.doc.edDocAt(view.filePath);
    if (d && d.buf) this._docRenderNotifyBuf(view.filePath, d.buf);
    this._docRenderBindScroll(view);
    if (!this._docRenderKind(view.filePath)) return;
    if (view.el.querySelector('.fe-render')) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ui-btn ui-btn-sm fe-render';
    b.textContent = DOC_RENDER_BTN;
    b.title = DOC_RENDER_BTN_TITLE;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      this._docRenderOpen(view.filePath, view.name);
    });
    view.el.appendChild(b);
    this._docRenderPlace(view, b);
  }

  /**
   * UX_AUDIT_FIX_SRS FR-UXF-6: 단추는 오른쪽 아래, 미니맵·스크롤바 앞에 선다. 그 폭은 문서와 설정에 따라
   * 달라지므로 CSS 가 알 수 없다 — 스크롤 영역의 크기가 바뀔 때마다 비킬 폭(`--fe-render-end`)을 적는다.
   */
  _docRenderPlace(view, b) {
    const sc = view._view && view._view.scrollDOM;
    if (!sc) return;
    const place = () => {
      const box = view.el.getBoundingClientRect();
      const map = view.el.querySelector('.cm-minimap-gutter');
      const end = Math.min(sc.getBoundingClientRect().left + sc.clientWidth, map ? map.getBoundingClientRect().left : Infinity);
      b.style.setProperty('--fe-render-end', Math.max(0, box.right - end) + 'px');
    };
    view._docRenderRo = new ResizeObserver(place);
    view._docRenderRo.observe(sc);
    place();
  }

  /**
   * FR-DRV-44: 소스를 스크롤하면 렌더가 따라간다.
   *
   * 구독을 **편집기마다 한 번만** 건다. 스크롤 이벤트는 자주 오므로 프레임마다 한
   * 번으로 묶는다 — 묶지 않으면 스크롤 한 번에 DOM 질의가 수십 번 돌고, 그 비용이
   * 스크롤의 지연으로 느껴진다.
   *
   * **소스 → 렌더 한 방향뿐이다.** 양쪽이 서로를 밀면 두 뷰가 마주 보고 튄다.
   */
  _docRenderBindScroll(view) {
    if (!view._view || view._docRenderScroll) return;
    if (!this._docRenderKind(view.filePath)) return;
    // 구독을 따로 걷지 않는 것은 스크롤 요소가 편집기와 함께 사라지기 때문이다.
    // 프레임 예약이 남아 뒤늦게 돌 수는 있는데, 그때는 `_docRenderSync` 의 첫 줄이
    // 편집기가 없음을 보고 물러선다.
    view._docRenderScroll = true;
    view._view.scrollDOM.addEventListener('scroll', () => {
      // 프레임당 한 번으로 접는다. 종전에는 `_docRenderRaf` 를 손으로 붙들고
      // `if(...) return` 으로 걸렀다 — 그 관용구가 `coalesce` 다 (FR-SCH-15).
      TIMERS.frame(() => this._docRenderSync(view), {owner:view, coalesce:'doc-scroll'});
    }, { passive: true });
  }

  _docRenderSync(view) {
    const cm = view._view;
    if (!cm) return;
    // 화면 맨 위에 걸친 줄. 높이는 문서 머리(패딩 아래)에서 잰다.
    const blk = cm.lineBlockAtHeight(Math.max(0, cm.scrollDOM.scrollTop - cm.documentPadding.top));
    const line = cm.state.doc.lineAt(blk.from).number;
    /**
     * VIEW_SCROLL_RESTORE_SRS R-VSR-6: 추종은 **소스가 움직였을 때만** 돈다.
     *
     *   이전 동작: 스크롤 이벤트마다 같은 줄이라도 렌더 뷰를 밀었다
     *   새  동작: 마지막으로 민 줄과 같으면 물러선다
     *   이유:     탭·창이 다시 붙은 뒤의 레이아웃도 스크롤 이벤트를 낸다. 그
     *             이벤트로 같은 줄을 다시 밀면 **렌더 뷰가 스스로 되돌린 자리를
     *             잃는다** (실측: 600 으로 되돌린 9ms 뒤 0 이 됐다). 같은 줄을
     *             다시 미는 것은 새로 알리는 바가 없으므로 잃을 것도 없다
     */
    if (view._docRenderLine === line) return;
    view._docRenderLine = line;
    for (const v of this.app.fileEditors.values()) {
      if (v && v.render && v.filePath === view.filePath && v.syncToLine) v.syncToLine(line);
    }
  }

  /**
   * 이 경로를 품은 Editor 루트. 루트가 겹쳐 있을 때 **가장 긴 것**이 답이다 —
   * 짧은 쪽을 고르면 `/` 로 시작하는 참조가 엉뚱한 저장소를 가리킨다.
   *
   * `lsp-client.js` 의 `_lspRootOfPath` 와 같은 계산이다. 지금 한 벌로 접지 않는 것은
   * 그 파일이 다른 작업의 손에 있기 때문이며, 자리가 안정되면 `editor-controller.js` 로
   * 함께 옮기는 것이 옳다.
   */
  docRenderRootOf(path) {
    let best = '';
    for (const w of this.app.editor.edWindows()) {
      const r = w.editor && w.editor.root;
      if (!r) continue;
      // 구분자를 `/` 로 굳히지 않는다 — Windows 에서는 어떤 루트도 걸리지 않아
      // 이 함수가 빈 값을 내고, 그러면 루트 기준 참조(`/img/a.png`)가 풀리지
      // 않으며 루트 밖 판정도 서지 않는다.
      if (pathUnder(r, path) && r.length > best.length) best = r;
    }
    return best;
  }

  _docRenderNotifyBuf(path, buf) {
    if (!this.app.fileEditors) return;
    for (const v of this.app.fileEditors.values()) {
      if (v && v.render && v.filePath === path && v.onDocBuf) v.onDocBuf(buf);
    }
  }

  _docRenderOpen(filePath, name) {
    const s = this.app.tool.life.aw();
    if (!s || !s.layout || !filePath) return;
    const pn = findPane(s.layout, this.app.focused) || this.app.flattenPanes(s.layout)[0];
    if (!pn) return;
    const ex = this._findRenderTab(filePath);
    if (ex && ex.pane.id !== pn.id) {
      this.app.layout.dnd.moveTabToPane(ex.pane.id, ex.tab.id, pn.id, null, false);
      this.app.mobile.mobileShowPane(pn.id, {render:true});
      return;
    }
    const id = ex ? ex.tab.id : newEntityId();
    if (!ex) pn.tabs.push({ id, type: TAB_TYPE_EDITOR, render: true, filePath, name: name || pathBase(filePath) || '' });
    this.app.slot.paneTabSet(pn, id);
    this.app.focus.setFocusState(pn.id, s);
    this.app.mobile.mobileShowPane(pn.id);
    this.app.render();
    this.app.wsSave.save();
  }

  /**
   * FR-DRV-6: 렌더 탭에서 소스로 돌아간다. **렌더 탭을 닫지 않는다** — 사용자가
   * 고른 것은 "소스를 보겠다" 이지 "렌더를 버리겠다" 가 아니다.
   */
  docRenderToSource(view) {
    if (!view || !view.filePath) return;
    // `_findEditorTab` 은 소스 탭만 찾는다 (FR-DRV-10).
    const ex = this.app.layout.tabAdd._findEditorTab(view.filePath);
    if (ex) {
      if (this.app.popout?.handTab(ex)) return;
      this.app.layout.winState._activateWindow(ex.win.id);
      this.app.slot.paneTabSet(ex.pane, ex.tab.id);
      this.app.focus.setFocusState(ex.pane.id, ex.win);
      this.app.render();
      this.app.wsSave.save();
      return;
    }
    this.app.editor.file.edOpenFile(view.filePath, {});
  }

  // 렌더 탭 찾기. `_findEditorTab` 과 **갈라져 있는 것이 요점이다** (FR-DRV-10) —
  // 한 함수가 둘 다 찾으면 탐색기에서 연 파일이 렌더로 열린다.
  _findRenderTab(filePath) {
    return findTabWhere(this.app.ws.windows, tab => tab.render && tab.filePath === filePath);
  }
}

// PERF 3.4.8: 문서 렌더 뷰는 `docrender` 묶음이다. 렌더 탭(`render:true` 인 편집기 탭)을 처음 그릴 때 싣는다.
Screens.register('docrender', { css: true, needs: ['mdlib', 'hljs'], i18n: true, tab: (at) => at.type === TAB_TYPE_EDITOR && !!at.render });
