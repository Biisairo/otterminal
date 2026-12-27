/**
 * Remote Terminal — Editor 창의 파일 찾기·전체 내용 찾기
 * (EDITOR_GIT_UX_SRS 묶음 F·G·K)
 *
 * 두 패널은 같은 껍데기(오버레이 + 질의 칸 + 결과 목록)를 쓰고 무엇을 물어
 * 무엇을 그리는지만 다르다. 한 벌로 두는 이유는 키 조작(↑↓·Enter·Escape)이
 * 완전히 같기 때문이다 — 두 벌로 두면 한쪽만 고쳐진다.
 *
 * 파일 내 검색은 여기서 패널을 만들지 않는다 (FR-EKB-3) — 파일 패널(`file-editor-find.js`)이
 * 그 자리다. 다만 **여는 키는**
 * 다른 둘과 같은 체계로 온다 (FR-EKB-5): 셋이 나란히 설정에 보여야 한다.
 */
class EditorSearch extends Controller {

  // 검색이 걸릴 루트. I-3 대로 **현재 Editor 창의 루트**다 (FR-EKB-4) —
  // 터미널 창에는 검색할 루트가 없으므로 아무 일도 일어나지 않는다.
  //
  // 활성 창은 `ws.activeWindow` 에 산다 — `app.activeWindow` 는 존재하지 않는다.
  // 처음에 그것을 읽어 이 함수가 언제나 빈 문자열을 냈고, 두 단축키가 통째로
  // 죽어 있었다. "터미널 창에서는 빈 문자열"만 보던 검사는 그것을 통과시킨다.
  _edSearchRoot(){
    const s=this.app.ws.windows.find(w=>w.id===this.app.ws.activeWindow);
    if(!this.app.editor.isEditorWin(s)) return '';
    return this.app.editor.edRootOf(s)||'';
  }

  // FR-EFP-13 의 판정. `_edActiveEditor` 와 가르는 이유는 위의 주석이다.
  //
  // UX_BATCH10_SRS FR-UXB-44: **Diff 탭도 찾을 수 있는 표면이다.** 여기가 거짓을
  // 내면 `edTrySearchKey` 가 키를 넘기고, 그 키는 아래의 `BUILTIN_HOTKEYS` 에서
  // **터미널 검색**이 가져간다 — diff 위에서 `Mod+F` 를 누르면 터미널 찾기 줄이
  // 떴다 (실측). 접수 5번의 절반이 이 한 줄이다.
  _edFindReady(){
    const v=this._edActiveEditor();
    if(v&&v._view) return true;
    return !!this._edActiveDiff();
  }

  /**
   * FR-UXB-44: 지금 화면에서 보이는 Diff 뷰. 없으면 null 이다.
   *
   * `_edActiveEditor` 와 같은 축이다 — "활성 창의 포커스 칸이 지금 무엇을
   * 보이는가". 패널은 그 축으로 이미 골라져 있으므로(`gitPanel` getter) 여기서
   * 남는 물음은 **그 뷰가 화면에 있는가** 하나다: 다른 탭으로 옮겼는데 옛 뷰의
   * 패널이 열리면 사용자는 보이지 않는 곳을 찾게 된다.
   */
  _edActiveDiff(){
    // UX_BATCH12_SRS FR-RTB-7: Repo 창의 Diff 는 그 탭의 패널이 든다.
    const p=this.app.repoWin.gitDiffPanelActive()||this.app.gitPanel;
    const d=p&&p._diffView;
    if(!d||!d._cm||!d.el) return null;
    return d.el.offsetParent!==null?d:null;
  }

  _edQuickOpen(){ this._edPanelOpen('find') }
  _edSearchOpen(){ this._edPanelOpen('grep') }

  /**
   * EDITOR_FIND_PANEL_SRS FR-EFP-25 가 FR-EKB-3 을 개정했다 — 파일 내 검색은
   * **우리 패널**이며 편집 엔진의 기본 찾기 위젯이 아니다.
   *
   * 종전 본문은 `ed.focus()` 뒤에 `actions.find` 를 트리거했다. 그 두 줄이 결함의
   * 절반이었다: 옛 엔진이 이미 위젯을 열어 find 입력칸에 포커스를 준 뒤였으므로,
   * `ed.focus()` 가 그 포커스를 **본문으로 되돌려** 위젯이 글자를 못 받았고
   * 타이핑이 문서에 삽입됐다 (그 SRS §2.3·2.4).
   *
   * FR-EFP-5: 여기서 포커스를 옮기지 않는다. 패널을 여는 일은 패널에 포커스를
   * 주는 일이며, 그 판단은 패널을 소유한 편집기가 한다 (`findOpen`).
   */
  _edFindInFile(){
    const v=this._edActiveEditor();
    if(v&&v.findOpen){ v.findOpen(); return }
    // FR-UXB-44: 편집기 탭이 아니면 Diff 탭이다. 패널도 규약도 같은 한 벌이며
    // (`ED_FIND_MIXIN`), 다른 것은 어느 편집기의 모델을 찾느냐뿐이다.
    const d=this._edActiveDiff();
    if(d) d.findOpen();
  }

  // UX_BATCH13_SRS FR-EGL-4: 줄 이동 패널. 고르는 길은 `_edFindInFile` 과 같다.
  _edGotoLine(){
    const v=this._edActiveEditor();
    if(v&&v.gotoOpen){ v.gotoOpen(); return }
    const d=this._edActiveDiff();
    if(d) d.gotoOpen();
  }

  /**
   * FR-ERS-20·21·24: 지금 편집기에서 고른 **한 줄 안의** 글자. 없으면 빈 문자열이다.
   *
   * 씨앗이 없는 것은 오류가 아니다 — 편집기가 없을 수도, 고른 것이 없을 수도,
   * 여러 줄일 수도 있고 그 셋 다 종전처럼 빈 칸으로 연다.
   */
  _edSelectionSeed(){
    const v=this._edActiveEditor();
    const eng=v&&v._findEngine?v._findEngine():null;
    return (eng&&eng.selText())||'';
  }

  // 활성 Editor 창에서 지금 보이는 편집기. `fileEditors` 는 탭 id 로 열려 있고
  // 활성 탭은 pane 이 안다.
  _edActiveEditor(){
    const s=this.app.ws.windows.find(w=>w.id===this.app.ws.activeWindow);
    if(!this.app.editor.isEditorWin(s)) return null;
    const p=findPane(s.layout,s.focusedPane||this.app.focused)
      ||((s.layout&&s.layout.type==='pane')?s.layout:null);
    // 편집기 인스턴스는 칸마다 선다 (FR-WSL-20) — 포커스 칸의 것을 찾는다.
    const tid=p&&this.app.slot.paneTab(p);
    if(!tid) return null;
    return this.app.slot.editorAny(tid);
  }

  /**
   * FR-EKB-1·5: 편집기 검색 세 키의 **단일 판정 자리**. 편집기 안(file-editor.js)
   * 과 밖(input-binding.js) 두 곳에서 부른다 — 두 벌로 두면 한쪽만 고쳐진다.
   *
   * Editor 창이 아니면 **삼키지 않고 false 를 돌려준다** (FR-EKB-4). 터미널
   * 창에서 `Mod+F` 를 눌렀을 때 터미널 검색이 떠야 하기 때문이다. 여기서
   * preventDefault 까지 하고 아무 일도 안 하면 그 키는 죽은 키가 된다.
   */
  edTrySearchKey(e){
    // UX_BATCH9_SRS FR-ESV-2: **app 이 수행하는 것만** 돈다. 편집기 인스턴스의
    // 액션(저장)은 그 편집기가 자기 자리에서 판정한다 — 여기서 잡으면 "어느
    // 편집기가" 를 다시 골라야 하고, 그 고르기가 결함의 원인이었다 (§2.1).
    for(const[action,fn] of Object.entries(ED_APP_ACTIONS)){
      if(!matchShortcut(e,shortcuts[action])) continue;
      // 게이트는 액션의 성질이 정한다. 통과하지 못하면 **삼키지 않고** false 를
      // 돌려준다 (FR-EKB-4 · FR-LSP-40b) — 삼키면 그 조합이 죽은 키가 된다.
      if(!this._edKeyGate(action)) return false;
      e.preventDefault(); e.stopImmediatePropagation();
      // 값은 앱에서 주인까지의 점 경로다 — `()` 마디는 지연 생성한 본체다 (REFACTOR3_FE_DELEG_SRS FR-DLG-3).
      const keys=fn.split('.'), last=keys.pop();
      const o=keys.reduce((x,k)=>k.endsWith('()')?x[k.slice(0,-2)]():x[k],this.app);
      o[last]();
      return true;
    }
    return false;
  }

  /**
   * 이 액션이 지금 뜻을 갖는가.
   *
   * 셋으로 갈린다:
   *  - 코드 탐색 — 편집기가 **서 있어야** 하고 루트가 있어야 한다 (서버에 root 를
   *    함께 보내므로). 뒤로 가기는 갈 자리가 있어야 한다 (FR-LSP-40b).
   *  - 파일 내 검색 — 편집기가 서 있어야 한다. 인스턴스가 있는 것만으로는 부족하다
   *    — 이미지·이진 파일 탭은 인스턴스는 있고 편집기는 없다 (FR-EFP-13).
   *  - 나머지 검색 둘 — 루트만 있으면 된다.
   *  - 모두 저장 (FUI-07) — **활성 창이 Editor 창이어야 한다.** 루트가 있는
   *    것만으로는 부족하다: 저장 대상이 "이 창의 탭들" 이므로 창이 답의
   *    일부다. 아니면 false 를 돌려 그 키가 터미널로 내려간다 (FR-EKB-4).
   */
  _edKeyGate(action){
    if(ED_LSP_ACTIONS[action]) return this._edFindReady()&&!!this._edSearchRoot();
    if(action==='edFindInFile'||action==='edGotoLine') return this._edFindReady();   // UX_BATCH13_SRS FR-EGL-3
    if(action==='edSaveAll') return this.app.editor.isEditorWin(this.app.tool.life.aw());
    return !!this._edSearchRoot();
  }

  _edPanelOpen(mode){
    const root=this._edSearchRoot();
    if(!root) return;
    this._edPanel(mode,root);
  }

  _edPanel(...a){ return Screens.call('editor',this,'_edPanel',a) }
}
