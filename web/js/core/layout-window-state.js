/**
 * Otterminal — 받은 워크스페이스의 정규화와 활성 창 전환 (OPTIMIZE_REFACTOR_SRS FR-OPT-11-1).
 *
 * **두 로드 경로가 한 벌을 지난다** (FEC-17). 첫 로드(`init`)와 원격 채택
 * (`_applyRemoteWorkspace`)이 같은 단계를 각자 적고 있었다 — clean·normalize,
 * 빈 창 거르기, Git 창·편집기 탭 마이그레이션, 활성 창 폴백, 기기 키 걷기. 두 벌이면
 * 한쪽만 고쳐진다.
 *
 * **활성 창을 바꾸는 자리도 하나다** (FEC-18). `ws.activeWindow` 와 그 탭별 기억
 * (`sessionStorage` 의 창 id · Repo 루트)을 여기서만 적는다. 창을 바꾸며 함께 하는
 * 일(칸 따라가기·포커스·소유권 주장·git 재예약)은 자리마다 다르므로 부르는 쪽에
 * 남는다 — 그 차이를 옵션으로 올리면 호출부마다 옵션 조합이 하나씩 생긴다.
 *
 * `LayoutController` 의 부품 `.winState` 다(REFACTOR3_FE_APPCTL_SRS 9i-2, 옛 `app-window-state.js` + `app-presets.js`).
 */
class LayoutWindowState extends Controller {
  /**
   * 받은 스냅숏의 창 목록을 제자리에서 정규화한다. `live` 는 살아 있는 도구 id 의
   * 판정이다 (FR-TLU-5·6 — 모를 때는 전부 참).
   *
   * 편집기 탭 마이그레이션이 무언가 옮겼으면 참이다 — 저장은 부르는 쪽이 한다
   * (FR-EDT-105: 되쓰지 않으면 다음 동기화가 같은 일을 되풀이한다).
   */
  _normalizeIncomingWorkspace(sv,live){
    const dup=settingsTabsDedupe(sv.windows);
    for(const s of sv.windows){
      if(!s||!s.id) continue;
      s.layout=clean(s.layout,live);
      if(s.layout) normalizeLayout(s.layout);
    }
    const mig=this._migrateKindWindows(sv.windows,tab=>this._tabDirtyNow(tab));
    this.app.git._migrateGitWindow(sv.windows);
    sv.windows=sv.windows.filter(s=>s&&s.layout);
    // ISSUE_AGENT_TREE_SRS FR-WGR-6: 그룹 불변식은 창 목록이 정해진 뒤에 세운다.
    this.app.layout.groups._groupsNormalizeWs(sv);
    return !!(mig.removed||mig.dropped)||!!dup;
  }

  _migrateKindWindows(list,isDirtyTab){
    const out={removed:0,recovered:0,dropped:0};
    if(!Array.isArray(list)) return out;
    const keep=[];
    for(let i=list.length-1;i>=0;i--){
      const s=list[i];
      if(!s||(s.type!==LEGACY_WINDOW_TYPE.editor&&s.type!==LEGACY_WINDOW_TYPE.chat)) continue;
      if(s.type===LEGACY_WINDOW_TYPE.editor&&s.layout)
        for(const p of panesOf(s.layout)) for(const tab of (p.tabs||[]))
          if(tab&&tab.type===TAB_TYPE_EDITOR&&isDirtyTab(tab)) keep.unshift(tab);
      list.splice(i,1);
      out.removed++;
    }
    for(const s of list){
      if(!s||!s.layout) continue;
      for(const p of panesOf(s.layout)){
        const n=(p.tabs||[]).length;
        p.tabs=(p.tabs||[]).filter(tab=>!(tab&&tab.type===TAB_TYPE_GIT&&!tab.root));
        if(p.tabs.length===n) continue;
        out.dropped+=n-p.tabs.length;
        if(!p.tabs.some(tab=>tab.id===p.activeTab)) p.activeTab=p.tabs[0]?p.tabs[0].id:null;
        s.layout=clean(s.layout,TOOLS_ALL_LIVE);
      }
    }
    if(keep.length){
      const pid=newEntityId();
      list.push({id:newEntityId(),name:this.recoveredName(),layout:{type:'pane',id:pid,tabs:keep,activeTab:keep[0].id},focusedPane:pid});
      out.recovered=keep.length;
    }
    return out;
  }

  recoveredName(){ return t('sidebar.recovered_name') }

  _tabDirtyNow(tab){
    const d=this.app._edDocs&&this.app._edDocs.get(tab.filePath);
    return !!(d&&d.dirty);
  }

  /**
   * FR-EDT-45 (FR-CLS-1 과 같은 근거): 활성 창의 폴백은 Editor 창이 아니다.
   * `save()` 가 activeWindow 를 싣지 않으므로 다른 브라우저가 만든 워크스페이스를
   * 처음 읽을 때 이 자리가 늘 돈다 — 배열의 첫 자리를 그대로 쓰면 아무 조작도 하지
   * 않은 사용자가 편집기 화면에 떨어진다. 모델만 고친다.
   */
  _fallbackActiveWindow(ws){
    if(ws.windows.find(s=>s.id===ws.activeWindow)) return;
    ws.activeWindow=(ws.windows[0]||null)?.id||null;
  }

  /**
   * 기기·창의 것인 키를 동기화 상태에서 걷어낸다. 옮긴 키는 첫 진입과 원격 반영
   * **둘 다**에서 지운다 — 옛 판의 브라우저가 계속 실어 보낼 수 있다.
   *
   *   displayMode·mobileBreakpoint  탭별(sessionStorage)이다
   *   sidebarWidth                  창의 치수다 (FR-UXB-8, D-UXB-1)
   *   Repo 사이드 폭                창의 치수다 (FR-RSW-5, `_edMigrateSideWidth`)
   *
   * 대상은 `this.app.ws` 다 — `_edMigrateSideWidth` 도 그것을 본다. 폭을 옮겼으면 참이다
   * (저장은 부르는 쪽이 한다).
   */
  _stripDeviceKeys(){
    delete this.app.ws.displayMode;
    delete this.app.ws.mobileBreakpoint;
    let moved=false;
    if('sidebarWidth' in this.app.ws){ delete this.app.ws.sidebarWidth; moved=true }
    if('repoSideWidth' in this.app.ws){ delete this.app.ws.repoSideWidth; moved=true }
    return moved;
  }

  /**
   * FEC-18: 활성 창을 `id` 로 바꾼다. `rememberFocus` 면 **다른 창으로 떠날 때**
   * 떠나는 창의 포커스 pane 을 적는다 — 돌아왔을 때 그 자리로 간다.
   */
  _activateWindow(id,{rememberFocus=false}={}){
    if(rememberFocus&&this.app.ws.activeWindow!==id){
      const cur=this.app.tool.life.aw(); if(cur) cur.focusedPane=this.app.focused;
    }
    this.app.ws.activeWindow=id;
    this._persistActiveWindow(id);
  }

  /**
   * 활성 창의 **탭별 기억**. 새로고침을 건너는 유일한 근거다 (`activeWindow` 는
   * PUT 에서 걸러진다, `save`).
   */
  _persistActiveWindow(id){
    PrefStore.session.set(STORE_KEYS.activeWindow,id);
  }

  // ── 레이아웃 프리셋 (PACKAGE_RESTRUCTURE_SRS FR-APP-2, 옛 `app-presets.js`) ──
  //
  // 설정창의 프리셋 패널은 `settings-presets.js` 의 `PresetsSection` 이다 (REFACTOR3_FE_SETTINGS_SRS 8d). 여기 남는 것은
  // 설정창 밖에서도 도는 둘이다 — 프리셋으로 창을 만드는 `_loadPreset`(사이드바 단추·패널의 불러오기)과 사이드바의
  // 기본 프리셋 단추 칠하기(부팅과 설정 setter 가 설정창보다 먼저 부른다).

  async _loadPreset(idx){
    const preset=layoutPresets[idx];if(!preset)return;
    // Create new window with preset layout
    await this.app.layout._mkWindow();
    const s=this.app.tool.life.aw();if(!s)return;
    // Build layout from preset, creating panes as needed
    const build=async(tpl)=>{
      if(!tpl)return null;
      if(tpl.type==='pane'){
        const tabs=[];
        for(let i=0;i<tpl.tabCount;i++){
          const p=await this.app.tool.life._newTool();
          tabs.push({id:newEntityId(),name:TAB_NAME_DEFAULT,type:TAB_TYPE_TERMINAL,toolId:p.id});
        }
        const rid=newEntityId();
        return{type:'pane',id:rid,tabs,activeTab:tabs[0].id};
      }
      if(tpl.type==='split'){
        const children=[];
        for(const c of tpl.children){
          const built=await build(c);
          if(built)children.push(built);
        }
        return{type:'split',direction:tpl.direction,children,sizes:tpl.sizes?[...tpl.sizes]:null};
      }
      return null;
    };
    const built=await build(preset.layout);
    // 프리셋이 빈 layout 을 담고 있어도 `_mkWindow` 가 만든 layout 을 덮어쓰지
    // 않는다 — 덮어쓰면 창 필터(FR-EDT-49)가 그 일반 창을 지우고 도구만 남는다.
    if(built) s.layout=built;
    this.app.focus.setFocusState(firstPane(s.layout)?.id||null, s);
    await this.app.wsSave.save();this.app.render();
  }

  // FR-OPT-1-12 (FEC-8): 사이드바의 기본 프리셋 버튼. 값을 얹는 자리(설정 setter)와
  // 목록을 그리는 자리가 같은 손을 부른다 — 다른 창에서 바뀐 기본 프리셋도 따라온다.
  _presetButtonPaint(){
    const pbtn=document.getElementById('add-preset');
    if(pbtn)pbtn.style.display=defaultPreset>=0&&layoutPresets[defaultPreset]?'':'none';
  }
}
