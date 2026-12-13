/**
 * Otterminal — Editor 창의 **칸과 사이드** (FE_MODULE_BOUNDARY_SRS FR-FMB-20).
 *
 * 어느 칸에 무엇이 서는가 — 사이드 폭 · 핀 · 탭의 이동과 닫힘 · 사건마다의 맞추기.
 * `_edAfterGitSignal` 이 저장을 색 갱신의 계기로 잇는다 (FR-EDT-78) — `GitController.gitSignal` 이 부른다.
 */
class EditorPane extends Controller {
  /**
   * PERF_OPTIMIZATION_SRS 이슈 1.14 (D-9): **주기 틱이 없다.** 변화는 서버가 민다 — 보이는
   * 디렉터리·열린 파일은 `fs` 토픽(`EditorWatch._onFsChanged`), git 색은 `git:<root>` 토픽.
   * 맞추기(`_edTick`)는 사건마다 한 번이다: 탭이 다시 보일 때(숨은 동안 `fs` 사건을 버렸다),
   * 채널이 다시 붙을 때(끊긴 동안의 사건이 없다), 감시가 넘쳤을 때(overflow).
   *
   *   이전 동작: 탐색기가 보이는 동안 `gitReposInterval`(기본 3초)마다 `/api/fs/stamps` 를 물었다
   *   새  동작: 위 사건에서만 한 번 묻는다
   *   이유:     상태를 알려는 주기 GET 을 남기지 않는다 (FR-CON-8). 서버 감시가 본줄이다
   */
  _edStartSync(){
    const bus=this.app.bus;
    bus.subscribe('life:visible',()=>this._edTick(),{owner:'editor'});
    bus.subscribe('chan:open',a=>{ if(a&&a.gen>1) this._edTick() },{owner:'editor'});
  }

  /**
   * 숨은 동안 온 `git_changed` 를 쌓는다 — 복귀의 맞추기(`_edTick`)가 갚는다(OPTIMIZE_REFACTOR_SRS FR-OPT-4-1).
   * `GitSync._onGitChanged` 가 부른다. 쌓는 자리와 갚는 자리가 이 부품 하나다(REFACTOR3_FE_APPCTL_SRS §2.2 M/9k).
   */
  _edGitHold(repo,mark){
    (this._edGitHeld||(this._edGitHeld=new Map())).set(repo,mark);
  }

  _edTick(){
    const held=this._edGitHeld;
    if(held){ this._edGitHeld=null; for(const [repo,mark] of held) this.app.editor.open._edOnGitChanged(repo,mark) }
    // 관측은 루트마다 하나다 (FR-SVS-20) — 같은 루트를 보는 칸이 넷이어도 한 번이다.
    const stores=new Map();
    for(const tree of this.app.editor.open._edVisibleTrees()) if(tree.store&&!stores.has(tree.store)) stores.set(tree.store,tree);
    for(const tree of stores.values()){ if(tree.loader.gitDue()) tree.loader.pollGit(); else tree.loader.paintGitCached() }
    this._edGitWatchSync(stores.keys());
    // EDITOR_LIVE_RELOAD_SRS FR-ELR-10: **열어 둔 파일의 내용도 같은 틱이다.**
    // 트리와 갈라 두면 사용자는 "목록은 바뀌었는데 열어 둔 내용은 그대로인"
    // 중간 상태를 본다 — 위 주석이 색과 목록에 대해 적은 것과 같은 근거다.
    // 창 단위가 아니라 앱 단위로 한 번인 이유는 문서가 **파일마다 하나**이기
    // 때문이다 (FR-SVS-50) — 창마다 부르면 같은 파일을 두 번 묻는다.
    this.app.editor.open.edStampTick([...stores.keys()]);
    // EDITOR_LIVE_RELOAD_SRS FR-ELR-66: 감시 집합의 안전망 — 다른 계기가 놓친 변화를 맞춘다.
    this.app.editor.watch.edWatchSync();
  }

  /**
   * PERF_OPTIMIZATION_SRS M1 C4: 보이는 탐색기의 저장소마다 채널의 `git:<root>` 토픽을 구독한다 —
   * 구독이 서버 감시의 임대이고, 바뀐 mark 는 `git_changed` 와 같은 길(`_edOnGitChanged`)로 온다.
   * 보이지 않게 된 저장소는 놓는다.
   */
  _edGitWatchSync(stores){
    const want=new Set();
    for(const st of stores) if(st&&st.gitRepo) want.add(st.gitRepo);
    const m=this._edGitWatch||(this._edGitWatch=new Map());
    for(const [root,w] of m) if(!want.has(root)){ w.stop(); m.delete(root) }
    for(const root of want) if(!m.has(root)) m.set(root,this.app.git.topics.watch(root));
  }

  /**
   * FR-RTU-42(④): 그 파일의 탭을 고정한다.
   *
   * 여는 것과 고정하는 것을 갈라 둔 이유는 **여는 자리가 여럿**이기 때문이다
   * (탐색기·변경 목록·검색·`edit` 명령). 그 전부에 "고정할지" 를 인자로 흘리면
   * 자리마다 판단이 생긴다 — 여기서는 계기를 받은 쪽이 한 줄로 부른다.
   */
  edPinTabFor(filePath){
    if(!filePath) return;
    // UX_BATCH12_SRS FR-RTB-4·6: 같은 파일이 칸마다 열릴 수 있다 — 고정 대상은 앞선
    // 클릭이 미리보기를 세운 **지금 칸**의 탭이다.
    const at=this.edTarget(), w=at&&at.w, rid=at&&at.rid;
    const found=(rid&&this.app.repoWin.preview._findEditorTabIn(w,findPane(w.layout,rid),filePath))||this.app.layout.tabAdd._findEditorTab(filePath);
    if(found) this.app.repoWin.preview.pinPreviewTab(found.tab);
  }

  // ── 파일 열기 라우팅 (FR-EDT-94~102) ──

  // 경로가 루트 아래인가. 루트 자신도 포함이다. `startsWith(root)` 만으로는
  // `/a/bc` 가 `/a/b` 아래로 잡히므로 구분자까지 함께 본다.
  _edUnder(root,p){ return pathUnder(root,p) }

  edFocusTab(){
    const s=this.app.tool.life.aw();
    const pn=s&&s.layout&&findPane(s.layout,this.app.focused);
    return (pn&&(pn.tabs||[]).find(x=>x.id===this.app.slot.paneTab(pn)))||null;
  }

  edTarget(){
    const w=this.app.tool.life.aw(); if(!w) return null;
    const rid=(this.app.focused&&w.layout&&findPane(w.layout,this.app.focused))?this.app.focused:this.edEnsurePane(w);
    return rid?{w,rid}:null;
  }

  // FR-EDT-100: 대상 창의 `focusedPane` → `firstPane` → 없으면 새로 만든다.
  // `this.app.focused` 를 쓰지 않는다 — 대상 창이 비활성일 수 있다 (`_gitPaneOf`).
  edEnsurePane(w){
    if(!w) return null;
    if(w.layout){
      const rid=(w.focusedPane&&findPane(w.layout,w.focusedPane))?w.focusedPane:firstPane(w.layout)?.id;
      if(rid) return rid;
    }
    // FR-EDT-55: pane 이 없는 창이었다. 지금 하나 만든다.
    const rid=newEntityId();
    w.layout={type:'pane',id:rid,tabs:[],activeTab:null};
    w.focusedPane=rid;
    return rid;
  }

  // 경로 아래의 편집기 탭 — 자신과 하위 전부다. 이름 변경·삭제가 폴더면 그
  // 아래의 탭이 전부 대상이므로 판정을 여기 하나에 둔다 (FR-EDT-90·91).
  _edTabsUnder(p){
    const out=[];
    if(!p) return out;
    // 구분자는 그 경로의 것을 쓴다 — `/` 로 굳히면 Windows 에서 어떤 탭도
    // 그 폴더 아래로 잡히지 않아, 폴더를 지우거나 옮겨도 탭이 그대로 남는다.
    const pre=p==='/'?'/':p+pathSep(p);
    for(const s of this.app.ws.windows){
      if(!s||!s.layout) continue;
      for(const pn of panesOf(s.layout)){
        for(const tab of pn.tabs||[]){
          if(!tab||tab.type!==TAB_TYPE_EDITOR||typeof tab.filePath!=='string') continue;
          if(tab.filePath===p||tab.filePath.startsWith(pre)) out.push({win:s,pane:pn,tab:tab});
        }
      }
    }
    return out;
  }

  // FR-EDT-84: 확인창이 밝혀야 할 사실. 이름만 준다 — 개수만 보이면 사용자가
  // 무엇을 잃는지 모른다 (GitConfirm 의 영향 범위와 같은 근거).
  edDirtyUnder(p){
    return this._edTabsUnder(p)
      .filter(x=>{const e=this.app.slot.editorAny(x.tab.id);return !!(e&&e._dirty)})
      .map(x=>x.tab.name);
  }

  /**
   * FR-EDT-90: 이름 변경·이동을 열린 탭이 따라간다. **탭은 닫히지 않는다.**
   *
   * 폴더가 옮겨지면 그 아래 모든 탭의 경로가 접두사만 바뀐다. `FileEditor` 가
   * 자기 경로를 따로 쥐고 있으므로(저장이 그것을 쓴다) 그쪽도 함께 고친다 —
   * 빠뜨리면 다음 저장이 사라진 경로에 쓴다.
   */
  edRetargetTabs(from,to){
    // REPO_FIX 03 §3A-5: 문서(레지스트리 키·모델 URI·변경 표시)를 먼저 옮긴다 —
    // 탭 경로만 바꾸면 LSP·DocRender·재열기가 옛 경로를 가리킨다 (#10).
    // REPO_FIX 04 §3A-5 (T-9.1): 대상 경로에 이미 열린 문서가 있어 옮기지 못한 것은
    // 그 탭을 옛 경로에 남긴다 — 호출자가 사유를 보인다.
    const moved=this.app.editor.doc.edDocMove(from,to);
    const conflicts=new Set(moved.conflicts);
    const list=this._edTabsUnder(from);
    if(!list.length) return {count:0,conflicts:moved.conflicts};
    for(const {tab} of list){
      const np=tab.filePath===from?to:to+tab.filePath.slice(from.length);
      if(conflicts.has(np)) continue;
      tab.filePath=np;
      tab.name=pathBase(np)||tab.name;
      for(const ed of this.app.slot.editorsOf(tab.id)){ed.filePath=np;ed.name=tab.name}
    }
    this.app.render();
    this.app.wsSave.save();
    return {count:list.length,conflicts:moved.conflicts};
  }

  /**
   * FR-EDT-91: 삭제되면 그 탭을 닫는다. 폴더면 그 아래 전부.
   *
   * `force` 로 dirty 확인을 건너뛴다 — 그 사실은 삭제 확인창이 이미 밝혔다
   * (FR-EDT-84). 여기서 다시 물으면 사용자가 이미 승낙한 것을 두 번 묻는 것이고,
   * 취소해도 파일은 이미 없다.
   */
  async edCloseTabsUnder(p){
    const list=this._edTabsUnder(p);
    for(const x of list) await this.app.layout.tabOps.closeTab(x.pane.id,x.tab.id,x.win.id,{force:true});
    return list.length;
  }

  /**
   * FR-EDT-78: 파일 저장은 색의 즉시 갱신 계기다.
   *
   * 그 신호의 진입점은 이미 하나 있고(`gitSignal`, FR-GIT-18) `FileEditor.save` 가
   * 그것을 부른다. 두 번째 진입점을 만들면 저장 경로마다 어느 쪽을 불러야 하는지가
   * 갈리므로, 있는 자리의 **뒤에 잇는다** — Git 패널의 동작은 그대로다. `GitController.gitSignal` 이
   * 허브 무효화와 패널 신호 뒤에 이것을 부른다 (REFACTOR3_FE_APPCTL_SRS FR-FEA-5 — 종전에는 이 파일이
   * 로드 시점에 원형의 `gitSignal` 을 감쌌다).
   */
  _edAfterGitSignal(){
    const tree=this.app.editor.open.edActiveTree();
    // FR-DIR-32: 저장·커밋 같은 즉시 신호도 백오프를 넘긴다.
    if(tree) tree.loader.pollGit({now:true});
    // EDITOR_DIRTY_DIFF_SRS FR-EDD-50·51: 편집기의 기준도 이 신호로 따라온다.
    // 편집기는 자기 주기의 폴링을 갖지 않으므로(D-5) 이 자리가 그 유일한 계기다.
    // PERF 3.5.3: 모든 뷰가 잠든 문서는 밀린 표시만 남기고 깰 때 받는다.
    if(this.app._edDocs) for(const d of this.app._edDocs.values()){
      if(!d.dd) continue;
      if(this.app.editor.open.edDocAsleep(d)) d.dd.stale=true;
      else d.dd.refresh();
    }
  }
}
