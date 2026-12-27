/**
 * Remote Terminal — App 모바일 아래 막대와 Repo 창의 세그먼트 (WINDOW_SPLIT_RESTORE_SRS FR-WSR-20~27, MOBILE_UX_OVERHAUL_SRS FR-MUX-77~79)
 *
 * `MobileNav` 는 `MobileController` 의 부품이다(`mobile.nav`, REFACTOR3_FE_APPCTL_SRS 9c).
 *
 * 로드 순서 계약: mobile 묶음에서 mobile-sheets.js 뒤 (PERF 3.4.12.8).
 */
const M_SAVE_ID='m-save-btn';

class MobileNav extends Controller {
  actSheetLeave(){
    const a=this.app;
    if(!a.isMobile) return;
    if(a.agents.agentsPanelOpen()) a.agents.setAgentsPanelOpen(false);
    if(a.drawerOpen) a.mobile._toggleDrawer(false);
  }

  mobileActSync(){ this.mBarSync() }

  mTabNow(){
    const a=this.app;
    if(a.agents.agentsPanelOpen()) return M_TAB_AGENTS;
    if(!a.drawerOpen) return M_TAB_WORK;
    return this._mTabs().includes(a.sbTab)?a.sbTab:M_TAB_WINDOWS;
  }

  mTabGo(id){
    const a=this.app;
    this._mPending=false;
    if(id===this.mTabNow()) this.actSheetLeave();
    else if(id===M_TAB_AGENTS){
      if(a.drawerOpen) a.mobile._toggleDrawer(false);
      if(!a.agents.agentsPanelOpen()) a.agents.list.actPanelOpen(a._attn.size?'agents':undefined);
      if(a._attn.size) document.getElementById('agents-body').scrollTop=0;
    }else{
      if(a.agents.agentsPanelOpen()) a.agents.setAgentsPanelOpen(false);
      SidebarTabs.setTab(a,id,{silent:true});
      if(!a.drawerOpen) a.mobile._toggleDrawer(true);
      a.render();
    }
    this.mBarSync();
  }

  mBarSync(){
    if(!this.app.isMobile) return;
    const bar=this._mBarEl();
    this._mRestore();
    const cur=this.mTabNow();
    for(const b of bar.querySelectorAll('.m-bb-btn')){
      const on=b.dataset.mTab===cur;
      b.classList.toggle('active',on);
      b.setAttribute('aria-selected',on?'true':'false');
    }
    this._mBadge(bar,M_TAB_AGENTS,this.app._attn.size);
    this._mWorkSync(bar);
    const up=document.getElementById('m-update-link');
    const dot=bar.querySelector('.m-update-dot');
    if(dot) dot.hidden=!up||up.hidden;
    if(!this._mPending&&cur!==this._mSaved){ this._mSaved=cur; PrefStore.local.set(M_TAB_KEY,cur) }
  }

  _mRestore(){
    if(this._mRestored) return;
    this._mRestored=true;
    const saved=PrefStore.local.get(M_TAB_KEY);
    this._mSaved=saved||M_TAB_WORK;
    if(!saved||!this._mTabs().includes(saved)) return;
    this._mPending=true;
    TIMERS.frame(()=>this.mTabGo(saved),{owner:'mobile',label:'m-tab-restore'});
  }

  _mWorkSync(bar){
    const b=bar.querySelector('.m-bb-btn[data-m-tab="'+M_TAB_AGENTS+'"]');
    const n=this.app.tool.work.workingToolIds().size,alarms=this.app._attn.size,shown=n>0&&!alarms;
    const num=b.querySelector('.m-bb-n');
    num.hidden=!shown;
    num.textContent=shown?String(n):'';
    b.querySelector('.m-bb-dot').hidden=!shown;
    const label=t('mobile.tab_agents')+(alarms?' — '+tn('attn.alarm_count',alarms):'')+(n>0?t('tip.working_count',{n}):'');
    b.title=label;
    b.setAttribute('aria-label',label);
  }

  mAttnRows(){
    const a=this.app,center=a.attn.center;
    if(!a._attn.size) return [];
    if(!Screens.ready('uiact')){
      Screens.load('uiact').then(()=>a.agents.agentsRender(),e=>ErrorLog.push('mobile',(e&&e.message)||e));
      return [];
    }
    return center._attnCenterItems().map(it=>({t:'row',sec:'attn',id:it.toolId||'head',el:center._attnCenterEl(it)}));
  }

  _mTabs(){ return [M_TAB_WINDOWS,REPO_TAB_ID,CHAT_TAB_ID,M_TAB_AGENTS] }

  _mBadge(bar,id,n){
    const g=bar.querySelector('.m-bb-btn[data-m-tab="'+id+'"] .m-bb-badge');
    g.hidden=!(n>0);
    g.textContent=n>0?String(n):'';
  }

  _mBarEl(){
    const have=document.getElementById(M_BAR_ID);
    if(have) return have;
    const bar=document.createElement('nav');
    bar.id=M_BAR_ID;
    bar.className='mobile-only';
    bar.setAttribute('role','tablist');
    bar.setAttribute('aria-label',t('mobile.bar'));
    const defs=[
      [M_TAB_WINDOWS,t('sidebar.tab_windows'),'app-window'],
      [REPO_TAB_ID,REPO_TAB_LABEL,'git-repo'],
      [CHAT_TAB_ID,t('chat.title'),'messages-square'],
      [M_TAB_AGENTS,t('mobile.tab_agents'),'bot'],
    ];
    for(const [id,label,icon] of defs){
      const b=UIKit.tab({label,icon,cls:'m-bb-btn',badgeCls:'m-bb-badge',onClick:()=>this.mTabGo(id)});
      b.dataset.mTab=id;
      b.title=label;
      b.setAttribute('aria-label',label);
      if(id===M_TAB_AGENTS){
        const work=document.createElement('span');
        work.className='m-bb-work';work.setAttribute('aria-hidden','true');
        const dot=document.createElement('span');dot.className='m-bb-dot';dot.hidden=true;
        const num=document.createElement('span');num.className='m-bb-n';num.hidden=true;
        work.append(dot,num);
        b.appendChild(work);
      }
      if(id===M_TAB_WINDOWS){
        const dot=document.createElement('span');
        dot.className='m-update-dot';dot.hidden=true;
        b.appendChild(dot);
      }
      bar.appendChild(b);
    }
    document.body.appendChild(bar);
    return bar;
  }

  /** FR-MUX-78: 지금 자리의 세그먼트 — 사이드 자리면 그 사이드 탭, 아니면 편집기. */
  mobileRepoSegCur(){
    return this.app.mobile.mobileOnSide()?this.app.editor.pane.edSideOf(this.app.tool.life.aw()):REPO_SEG_EDITOR.id;
  }

  /**
   * FR-MUX-78: 세그먼트를 누른 일. 사이드 탭이면 사이드 자리로 가서 그 탭으로 바꾼다. 편집기면 포커스
   * 칸의 자리로 간다 — 이미 편집기 자리이고 칸이 여럿이면 다음 칸이다 (칸 순회가 하던 일을 잃지 않는다).
   */
  mobileRepoSegGo(key){
    const s=this.app.tool.life.aw();
    if(!s) return;
    if(key!==REPO_SEG_EDITOR.id){
      this.app.mPaneIdx=0;
      if(this.app.editor.pane.edSideOf(s)!==key) this.app.editor.pane.edSetSide(s,key);   // 다시 그린다
      else this.app.render();
      return;
    }
    const regs=s.layout?this.app.flattenPanes(s.layout):[];
    if(!regs.length) return;
    const off=this.app.mobile.mobileSideSlots();
    let i=regs.findIndex(p=>p&&p.id===this.app.focused);
    if(!this.app.mobile.mobileOnSide()&&regs.length>1) i=(this.app.mPaneIdx-off+1)%regs.length;
    if(i<0) i=0;
    this.app.mPaneIdx=i+off;
    this.app.focus.setFocusState(regs[i].id);
    this.app.wsSave.save();
    this.app.render();
  }

  /**
   * FR-MUX-77·79: 세그먼트를 칠한다. 모바일 Repo 창에서만 서고, 칸 순회(`.m-pane-nav`)는 그동안
   * 감춘다(`_rPaneIndicator`). 그 창에 설 수 없는 사이드 탭은 세그먼트에도 없다.
   */
  mobileRepoSegSync(){
    this.mSaveSync();
    document.getElementById('m-search-btn').hidden=this.app.isMobile&&!this._mCanFind();
    const on=this.app.mobile.mobileSideSlots()>0;
    const seg=document.getElementById('m-repo-seg')||(on?this._mRepoSegEl():null);
    if(!seg) return;
    seg.hidden=!on;
    if(!on) return;
    const s=this.app.tool.life.aw(),cur=this.mobileRepoSegCur();
    const allowed=new Set(this.app.editor.pane.edSideTabs(s).map(d=>d.id));
    let n=0;
    if(s.layout) for(const p of this.app.flattenPanes(s.layout)) n+=(p&&p.tabs)?p.tabs.length:0;
    for(const b of seg.children){
      const k=b.dataset.seg;
      if(k===REPO_SEG_EDITOR.id){
        b.disabled=!n;
        const num=b.querySelector('.m-seg-n');
        if(num) num.textContent=n?String(n):'';
      }else b.hidden=!allowed.has(k);
      b.setAttribute('aria-pressed',String(k===cur));
    }
  }

  _mCanFind(){
    const a=this.app,w=a.tool.life.aw();
    if(!w||a.mobile.mobileOnSide()) return false;
    const pn=findPane(w.layout,a.focused),id=pn&&a.slot.paneTab(pn),tab=pn&&pn.tabs.find(x=>x.id===id);
    return !!tab&&(tab.type===TAB_TYPE_TERMINAL||tab.type===TAB_TYPE_EDITOR||tab.gitView==='diff');
  }

  _mDirtyView(){
    const a=this.app,s=a.editor.search;
    if(!a.isMobile||a.mobile.mobileOnSide()) return null;
    const ed=s._edActiveEditor();
    if(ed) return ed._dirty?ed:null;
    const d=s._edActiveDiff();
    return d&&d.dirty?d:null;
  }

  mSaveSync(){
    const on=!!this._mDirtyView();
    const btn=document.getElementById(M_SAVE_ID)||(on?this._mSaveEl():null);
    if(btn) btn.hidden=!on;
  }

  _mSaveEl(){
    const btn=UIKit.button({label:t('html.save'),kind:'primary',onClick:()=>{ const v=this._mDirtyView(); if(v) v.save() }});
    btn.id=M_SAVE_ID;
    document.getElementById('m-search-btn').before(btn);
    return btn;
  }

  _mRepoSegEl(){
    const nav=document.querySelector('#topbar .m-pane-nav');
    if(!nav) return null;
    const seg=document.createElement('span');
    seg.id='m-repo-seg';seg.className='m-repo-seg mobile-only';
    seg.setAttribute('role','group');
    for(const d of [...REPO_SIDE_TABS,REPO_SEG_EDITOR]){
      const b=document.createElement('button');
      b.type='button';b.className='ui-btn m-seg-btn';
      b.dataset.seg=d.id;b.title=d.title;
      const name=document.createElement('span');name.textContent=d.label;
      b.appendChild(name);
      if(d.id===REPO_SEG_EDITOR.id){
        const num=document.createElement('span');num.className='m-seg-n';
        b.appendChild(num);
      }
      b.addEventListener('click',()=>this.mobileRepoSegGo(d.id));
      seg.appendChild(b);
    }
    nav.after(seg);
    return seg;
  }
}
