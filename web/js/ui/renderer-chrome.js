/**
 * Otterminal — 렌더러의 가장자리: 사이드바·탑바·창의 사이드 (`Renderer.prototype` 증강)
 *
 * `renderer.js` 에서 **구간 이동**했다 (STRUCTURE_CLEANUP_SRS FR-STR-44).
 *
 * 본문이 아닌 것들이다 — 사이드바 탭(GIT_SIDEBAR_TABS_SRS FR-SBT-1·14) · 목록 ·
 * 창 이름(FR-STB-6) · 탑바 · Repo 창의 사이드와 그 손잡이(FR-RTU-11·12).
 * 칸과 pane 은 각각 `renderer-layout.js`·`renderer-pane.js` 다.
 *
 * 로드 순서: `renderer.js` **뒤**.
 */

Object.assign(Renderer.prototype, {

  /**
   * GIT_SIDEBAR_TABS_SRS FR-SBT-1·14: 사이드바 탭 바.
   *
   * 그리기 전에 **활성 창 → 탭**을 맞춘다 (FR-SBT-14). 반대 방향(탭 → 창)은
   * `SidebarTabs.setTab` 이 하며, 재진입 가드가 둘이 서로를 부르는 순환을 끊는다
   * (§3.9.2, V-SBT-10).
   */
  _rSbTabs(){
    SidebarTabs.paint(this.app);
  },

  /**
   * FR-RPT-3: 목록을 비우고 다시 만들지 않는다.
   *
   * `render()` 는 사용자 행동뿐 아니라 **SSE `workspace_changed`** 로도 불린다 —
   * 다른 브라우저나 다른 에이전트의 `otterctl` 이 워크스페이스를 고치면 사용자가
   * 아무것도 하지 않았는데 이 목록이 다시 만들어진다. 그러면 hover 로만 보이는
   * `×` 가 사라지고, 이름변경 더블클릭의 두 번째 클릭이 새 요소에 떨어지고,
   * 끌고 있던 창이 DOM 에서 빠져 재배치가 조용히 실패한다.
   */
  /**
   * EDITOR_TAB_SRS FR-EDT-4 / D-12: 목록 렌더는 **서술자 배열의 순회**다.
   *
   * 지금까지 탭 id 문자열이 두 번 하드코딩돼 있었고(§2.1), 셋째 탭이 목록을
   * 가지는 순간 걸렸다. 하드코딩으로 셋째를 더하면 넷째에서 같은 일이 반복되므로
   * 여기서 파생시킨다 — `list` 를 가진 서술자 전부를 그린다.
   */
  _rLists(){
    for(const d of SB_TAB_DEFS) if(d.list) SidebarList.paint(this.app,d);
    this._rRepoSec();
    this._rSbGit();
    this._rSbExplorer();
  },

  // UX_REVISION_SRS FR-BLP-1: 두 이름이 남아 있는 이유는 호출처(SSE·알람·git 폴링)가
  // 이름으로 부르기 때문이다 — 그 배선을 바꾸는 것은 이 SRS 의 일이 아니다.
  // reconcile 이므로 값이 그대로면 DOM 은 손대지 않는다 (FR-RPT-3).
  _rSidebar(){ this._rLists() },
  // 리포 목록이 바뀌면 상단 이름의 근거도 바뀐다 — Git 창의 이름은 그 목록에서
  // 온다(`_rWinName`). 창이 먼저 뜨고 목록이 나중에 오는 순서가 흔하다.
  _rGitSection(){ this._rLists(); this._rTopbar() },

  /**
   * 상단에 적히는 창 이름.
   *
   * Window·Editor 는 창 자체가 대상이라 저장된 이름이 곧 목록의 이름이다. Git 만
   * 파생이다 — 창은 하나인데 리포를 갈아타므로, 저장된 이름(`Git`)은 지금 무엇을
   * 보고 있는지 말해 주지 않는다. 나머지 둘은 상단만 봐도 어느 것인지 아는데 Git
   * 만 그러지 못했다.
   *
   * 이름의 출처는 **사이드바 목록과 같은 자리**다 (`gitRepos.pinned` 의 `name`).
   * 여기서 경로를 따로 잘라 쓰면 목록과 상단이 같은 리포를 다른 이름으로 부를 수
   * 있다. 목록이 아직 오지 않았을 때만 경로의 마지막 조각으로 대신한다.
   */
  _rWinName(w){
    const app=this.app;
    if(!w) return '';
    if(!app.git.isGitWin(w)) return w.name||'';
    const repo=(w.git&&w.git.repo)||'';
    if(!repo) return w.name||'';
    const pinned=((app.gitRepos||{}).pinned)||[];
    const hit=pinned.find(e=>e&&e.path===repo);
    return (hit&&hit.name)||app.editor.edBase(repo)||w.name||'';
  },

  /**
   * 창의 표시 제목 — `<창 이름> · <탭 이름>` (FR-STB-1 → UX_AUDIT_FIX_SRS FR-UXF-1).
   *
   * **조립하는 자리는 여기 하나다** (FR-STB-4). 토프바와 슬롯 머리글이 각자
   * 만들던 동안 Git 창은 두 자리에서 다른 이름으로 불렸다 — 토프바는 리포명,
   * 머리글은 저장된 `Git`. 형식을 바꾸는 이번에도 자리를 둘로 남기면 같은 결함이
   * 다시 자란다.
   *
   *   이전 동작: `<타입 라벨> · <창 이름> · <탭 이름>` (예: `창 · Window · Shell`)
   *   새  동작: 라벨은 창 이름이 빌 때만 이름 자리에 선다
   *   이유:     라벨은 사이드바 탭 이름이라 제목에서 정보가 없다 (진단 D1)
   *
   * 같은 말은 겹쳐 적지 않는다 (`Git · Git` 이 되지 않도록).
   */
  _rWinTitleParts(w,slot){
    if(!w) return [];
    const name=this._rWinName(w);
    // ISSUE_TREE_OPS_SRS FR-ITW-1: 그 창의 포커스 탭 이름까지.
    const tab=this._rWinTab(w,slot);
    return [name,tab!==name?tab:''].filter(Boolean);
  },

  /** FR-UXF-2: 제목을 칠한다 — 구분점은 흐린 글자(`.tt-sep`), `title` 은 전체 문자열이다. */
  _rPaintTitle(el,parts){
    this._rPaintCrumbs(el,parts,TITLE_SEP,'');
  },

  _rPaintCrumbs(el,parts,sep,tail){
    el.replaceChildren();
    parts.forEach((p,i)=>{
      if(i) el.appendChild(this._rTitleSep(sep));
      el.appendChild(document.createTextNode(p));
    });
    if(tail){ el.appendChild(this._rTitleSep(TITLE_SEP)); el.appendChild(document.createTextNode(tail)) }
    el.title=parts.join(sep)+(tail?TITLE_SEP+tail:'');
  },

  _rTitleSep(text){
    const s=document.createElement('span');
    s.className='tt-sep'; s.textContent=text;
    return s;
  },

  _rTabCrumbs(tab){
    const app=this.app;
    if(!tab) return {parts:[],tail:''};
    if(tab.type===TAB_TYPE_EDITOR) return {parts:this._rPathCrumbs(app.editor.edRootForPath(tab.filePath),tab.filePath),tail:''};
    if(tab.type===TAB_TYPE_GIT&&tab.root){
      const d=tab.gitView==='diff'&&tab.diffTarget;
      if(!d) return {parts:[app.editor.edName(tab.root),tabName(tab,app.fgNames)],tail:''};
      const axis=Screens.ready('git')?(GIT_AXIS_LABEL[d.axis]||d.axis||''):'';
      return {parts:[app.editor.edName(tab.root),...String(d.path||'').split('/').filter(Boolean)],tail:axis};
    }
    return {parts:[tabName(tab,app.fgNames)].filter(Boolean),tail:''};
  },

  _rPathCrumbs(root,p){
    if(!root) return [String(p||'')];
    return [this.app.editor.edName(root),...pathRel(root,p).split('/').filter(Boolean)];
  },

  /**
   * FR-ITW-1·2: 창의 포커스 칸의 활성 탭 이름 — 탭 바와 같은 `tabName`(전경 프로세스 규칙
   * 포함)이다. `slot` 은 그 창을 보는 칸이다(칸마다 활성 탭이 다르다, `paneTab`).
   */
  _rWinTab(w,slot){
    const tab=this._rWinTabRec(w,slot);
    return tab?tabName(tab,this.app.fgNames):'';
  },

  _rWinTabRec(w,slot){
    const app=this.app;
    if(!w||!w.layout) return null;
    const pn=findPane(w.layout,w.focusedPane)||app.flattenPanes(w.layout)[0];
    const tid=pn&&app.slot.paneTab(pn,slot);
    return (tid&&(pn.tabs||[]).find(x=>x.id===tid))||null;
  },

  /**
   * FR-ITW-3·4·5: 표시줄과 칸 머리글의 제목만 다시 칠한다. 포커스 이동과 전경 이름 갱신은
   * `render()` 를 부르지 않으므로 그 자리가 이것을 부른다. 전체 문자열은 `title` 에 싣는다.
   */
  _rPaintTitles(){
    const app=this.app;
    const multi=!app.isMobile&&app.slot.slotCount()>1;
    const top=document.getElementById('window-name');
    if(top){
      const c=multi?{parts:[],tail:''}:this._rTabCrumbs(this._rWinTabRec(app.tool.life.aw()));
      this._rPaintCrumbs(top,c.parts,CRUMB_SEP,c.tail);
    }
    app.mobile.mTopPaint();   // UX_AUDIT_FIX_SRS FR-UXF-91: 모바일에서 창 이름의 툴팁은 cwd 다
    if(!multi) return;
    document.querySelectorAll('#area .slot[data-slot] .slot-head').forEach(h=>{
      const i=Number(h.closest('.slot').dataset.slot);
      const win=app.slot.slotWindow(i);
      this._rPaintTitle(h,win?this._rWinTitleParts(win,i):[t('core.no_window')]);
    });
  },

  /**
   * 모바일 순회의 `n/m`. `_rLayout` 이 순회 자리(`mPaneIdx`)를 포커스에 맞추므로 그 뒤에도
   * 칠한다 (`render`) — 종전에는 토프바에서만 칠해, 새 칸을 연 직후의 자리가 다음 목록
   * 폴링(3초)의 다시 그리기까지 한 칸 뒤였다 (OPTIMIZE_REFACTOR_SRS FR-OPT-4-3 이 드러냈다).
   */
  _rPaneIndicator(){
    const ind=document.getElementById('m-pane-indicator');
    if(!ind) return;
    const n=this.app.mobile.mobilePaneCount();
    // FR-MUX-5: 순회할 자리가 둘 이상일 때만 선다. 데스크톱에서는 `.mobile-only` 가 이미 감추므로
    // 속성을 건드리지 않는다 (데스크톱 DOM 은 종전과 같다 — V-LAY-1).
    const nav=ind.closest('.m-pane-nav');
    if(nav) nav.hidden=this.app.isMobile&&n<=1;
    if(n<=0){ind.textContent='0/0';return}
    if(this.app.mPaneIdx>=n) this.app.mPaneIdx=n-1;
    if(this.app.mPaneIdx<0) this.app.mPaneIdx=0;
    ind.textContent=`${this.app.mPaneIdx+1}/${n}`;
  },

  // UX_BATCH12_SRS FR-RTR-13·14, WINDOW_UNIFY_SRS FR-WSU-51: 뒤로·앞으로 버튼. 데스크톱의 모든 창에 서고, 갈 곳이 없으면 비활성이다.
  _rNavButtons(){
    const box=document.getElementById('nav-ctl');
    if(!box) return;
    box.hidden=this.app.isMobile;
    if(box.hidden) return;
    const back=document.getElementById('nav-back'),fwd=document.getElementById('nav-forward');
    if(back) back.disabled=!this.app.focus.navCan(-1);
    if(fwd) fwd.disabled=!this.app.focus.navCan(1);
  },

  _rTopbar(){
    const a=this.app.tool.life.aw();
    // FR-STB-11·12: 칸이 하나면 토프바가 제목을 낸다. 칸이 여럿이면 머리글이 그
    // 자리를 이어받으므로 토프바는 **비운다** — 되풀이하면 그 값이 어느 칸의
    // 것인지 사용자가 매번 판정해야 한다 (D-1). 모바일에는 칸이 없다 (FR-STB-14).
    this._rPaintTitles();
    // FR-GIT-180 · FR-EDT-50 (**UIUX_OVERHAUL_SRS FR-CHR-3 으로 개정**): Git·
    // Editor 창에서는 분할 진입점을 **비활성으로 둔다.** 종전에는 감췄다 —
    // 그러면 이웃이 왼쪽으로 밀려 같은 픽셀에 다른 동작이 온다 (§2.4).
    //
    //   이전 동작: `hidden` — Git·Editor 창에서 자리가 사라진다
    //   새  동작: `disabled` — 자리를 지키고 쓸 수 없다고만 말한다
    //   이유:     **가르는 것은 모드가 아니라 컨트롤이다** (사용자 결정
    //             2026-09-21). 쪼개는 동작(분할·슬롯 `±`)은 어느 창에서나 같은
    //             자리에 있고, 탭 `+` 는 만들 **대상 자체가 없어** 사라진다
    //
    // 단축키 경로는 이것과 무관하게 막힌다 — `_splitInner` 가 `isGitWin` 에서 되돌아간다.
    const isGit=this.app.git.isGitWin(a);
    const noSplit=isGit;
    for(const id of ['split-h','split-v']){
      const b=document.getElementById(id);
      if(b) b.disabled=noSplit;
    }
    // MOBILE_UX_OVERHAUL_SRS FR-MUX-6: 상단바의 새 탭 버튼(`#m-add-tab`)은 없다 —
    // 탭바의 `+` 와 같은 일을 하는 두 번째 자리였다.
    this._rPaneIndicator();
    const dt=document.getElementById('m-drawer-toggle');
    // UI_KIT_SRS FR-GLY-4: 글자가 아니라 아이콘이므로 `textContent` 로 바꿀 수
    // 없다 — 그 대입은 `<svg>` 를 지운다.
    // UX_AUDIT_FIX_SRS FR-UXF-92: 아이콘만 바꾼다 — 새 판 점(`.m-update-dot`)이 같은 단추 안에 있다.
    if(dt){ const ic=dt.querySelector('svg'); const n=UIKit.icon(this.app.drawerOpen?'x':'menu'); if(ic) ic.replaceWith(n); else dt.prepend(n) }
    // FR-WSL-50·62: 칸 더하기·빼기. 모바일에는 칸을 만드는 길이 없다.
    // 한계에 닿은 버튼은 비활성이다 — 눌리지만 아무 일도 하지 않는 버튼은
    // 고장으로 읽힌다 (FR-GIT-180 이 세운 규약).
    const n=this.app.slot.slotCount();
    const sa=document.getElementById('slot-add');
    if(sa){
      sa.hidden=this.app.isMobile;
      sa.disabled=n>=SLOT_MAX;
    }
    const sr=document.getElementById('slot-remove');
    if(sr){
      sr.hidden=this.app.isMobile;
      sr.disabled=n<=1;
    }
    // UX_AUDIT_FIX_SRS FR-UXF-76 (D-26): 두 버튼 사이는 지금 칸 수다 — 누른 결과가 그 자리에서 보인다.
    const sl=document.querySelector('.slot-ctl-label');
    if(sl){ sl.textContent=String(n); sl.title=TIP_SLOT_COUNT+n }
    this._rNavButtons();
    // SLOT_MARKER_SRS FR-SMK-1·2: 마커는 `#window-name` 이 비는 그 자리에 선다 —
    // 조건이 위 `multi` 와 **같은 식**이다.
    this._rSlotMarker(n);
  },

  /**
   * SLOT_MARKER_SRS FR-SMK-1~13: 칸 마커.
   *
   * 답하는 물음은 하나다 — **"지금 어느 칸이 포커스인가"**. 사이드바에서 창을
   * 여는 모든 경로가 포커스 칸으로 가므로(WINDOW_SLOTS_SRS FR-WSL-54), 그 답이
   * 곧 **"누르면 어디가 열리는가"** 다 (SRS §1.1).
   *
   * **칸을 재지 창을 재지 않는다** (FR-SMK-8). 창의 이름·유무·타입은 칸 머리글이
   * 말한다 (FR-STB-12) — 마커가 그것을 되풀이하면 같은 값을 두 자리가 말하게 되고,
   * 사용자는 그것이 어느 칸의 것인지 매번 판정해야 한다 (D-STB-1 과 같은 이유).
   *
   * 가로 균등이다 (FR-SMK-4·5). `slotDir`·`sizes` 를 **읽지 않는다** — 축소판은
   * 상단바 높이(32px)가 세로 분할을 담지 못해 기각됐다 (D-2).
   *
   * 사각형은 **칸 수가 바뀔 때만** 다시 만든다. 매 render 마다 갈아치우면
   * mousedown↔mouseup 사이에 요소가 사라져 `click` 이 아예 만들어지지 않는다
   * (`_rSide` 머리말의 `GP-6`).
   */
  _rSlotMarker(n){
    const box=document.getElementById('slot-marker');
    if(!box) return;
    const show=!this.app.isMobile&&n>1;               // FR-SMK-2
    box.hidden=!show;
    if(!show){ box.replaceChildren(); return }
    if(box.childElementCount!==n){
      const cells=[];
      for(let i=0;i<n;i++){
        const b=document.createElement('button');
        b.className='slot-marker-cell ui-btn';        // FR-SMK-12 — 킷 등급
        b.type='button';
        b.dataset.slot=String(i);                     // FR-SMK-3
        b.addEventListener('click',()=>this.app.slot.ops.slotFocusTo(i));   // FR-SMK-10·11
        cells.push(b);
      }
      box.replaceChildren(...cells);
    }
    const f=this.app.slot.slotFocused();
    for(let i=0;i<n;i++){
      const b=box.children[i];
      // FR-SMK-13: 이름은 **낱말 키로 먼저 선다.** 단축키 표를 기다리면
      // `if(d.i18nShortcut && !sc) continue` 에 걸려 이름 없이 남는다.
      b.setAttribute('aria-label',t('html.slot_marker_cell',{n:i+1}));
      // FR-SMK-6: 채움을 나르는 것은 이것 **하나**다 (D-7) — 클래스와 ARIA 둘에
      // 적으면 둘이 어긋날 수 있고, 어긋나면 보이는 것과 읽히는 것이 갈린다.
      if(i===f) b.setAttribute('aria-current','true');
      else b.removeAttribute('aria-current');
    }
  },

  _rRepoSec(){
    const app=this.app, sec=document.getElementById(REPO_SEC_ID);
    if(!sec) return;
    const on=app.sbTab===GIT_TAB_ID||app.sbTab===EXPLORER_TAB_ID;
    sec.hidden=!on;
    if(!on) return;
    sec.dataset.tab=app.sbTab;
    if(app.editor.repoFolded()) sec.dataset.collapsed='1'; else delete sec.dataset.collapsed;
    const root=app.editor.repoSel();
    const head=app.git.surfaces.gitHeadOf(root);
    const b=app.git.gitBadgeFor(root);
    const parts=[[app.editor.edName(root),head&&head.branch].filter(Boolean).join(' ')];
    if(b&&b.total>0) parts.push(t('sidebar.repo_changes',{n:b.total}));
    const sum=sec.querySelector('.sb-repo-sum');
    const text=TITLE_SEP+parts.join(TITLE_SEP);
    if(sum&&sum.textContent!==text) sum.textContent=text;
  },

  _rSbGit(){
    const app=this.app, host=document.getElementById(GIT_PANEL_ID);
    if(!host||app.sbTab!==GIT_TAB_ID) return;
    const root=app.editor.repoSel();
    const side=this._sbGitSide||(this._sbGitSide=domEl('div','ed-side'));
    const body=this._sbGitBody||(this._sbGitBody=domEl('div','ed-side-body'));
    let kids=[body];
    if(app.editor.repoFixed(root)){
      const note=this._sbGitNote||(this._sbGitNote=domEl('div','ui-empty ui-empty-center'));
      note.textContent=t('sidebar.repo_fixed_git');
      this._place(body,[note]);
    }else if(!Screens.ready('git')){
      this._place(body,[this._sbWait('git')]);
    }else{
      const view=app.git.surfaces.gitPanelAt(root,0).viewRoots.elFor(REPO_SIDE_CHANGES);
      view.classList.add('vis');
      this._place(body,[view]);
      kids=[this._rSideActions(),body];
    }
    this._place(side,kids);
    this._place(host,[side]);
  },

  _rSbExplorer(){
    const app=this.app, host=document.getElementById(EXPLORER_PANEL_ID);
    if(!host||app.sbTab!==EXPLORER_TAB_ID) return;
    const root=app.editor.repoSel();
    const side=this._sbExSide||(this._sbExSide=domEl('div','ed-side'));
    const body=this._sbExBody||(this._sbExBody=domEl('div','ed-side-body'));
    const turned=body.dataset.root!==root;
    if(turned) UIKit.scrollSave(body);
    this._place(body,[Screens.ready('editor')?app.editor.open.edTree(root).mount():this._sbWait('editor')]);
    this._place(side,[body]);
    this._place(host,[side]);
    if(turned){ body.dataset.root=root; UIKit.scrollRestore(body) }
  },

  _sbWait(name){
    this._screenLoad(name);
    if(!this._sbWaitEl){
      this._sbWaitEl=domEl('div','ui-empty ui-empty-center');
      this._sbWaitEl.textContent=t('core.screen_loading');
    }
    return this._sbWaitEl;
  },

  _rSideActions(){
    if(this._sbActs) return this._sbActs;
    const b=domEl('div','ed-side-acts');
    for(const a of GIT_SIDE_ACTIONS){
      const btn=UIKit.button({icon:a.icon,title:a.title,kind:'ghost',size:'lg',cls:'ed-side-act',
        dataset:{view:a.key},onClick:()=>this.app.git.surfaces.gitPanelAt(this.app.editor.repoSel(),0).selection.openView(a.key)});
      const lab=document.createElement('span');
      lab.className='ed-side-act-label'; lab.textContent=a.label; lab.setAttribute('aria-hidden','true');
      btn.appendChild(lab);
      b.appendChild(btn);
    }
    this._sbActs=b;
    return b;
  },
});
