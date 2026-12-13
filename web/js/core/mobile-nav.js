/**
 * Remote Terminal — App 모바일 아래 막대 (WINDOW_UNIFY_SRS FR-WSU-70~77)
 *
 * `MobileNav` 는 `MobileController` 의 부품이다(`mobile.nav`, REFACTOR3_FE_APPCTL_SRS 9c).
 *
 * 로드 순서 계약: mobile 묶음에서 mobile-sheets.js 뒤 (PERF 3.4.12.8).
 */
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
    return a.sbTab===GIT_TAB_ID||a.sbTab===EXPLORER_TAB_ID?a.sbTab:M_TAB_WINDOWS;
  }

  mTabGo(id){
    const a=this.app;
    this._mPending=false;
    if(id===M_TAB_WORK) this.actSheetLeave();
    else if(id===M_TAB_AGENTS){
      if(a.drawerOpen) a.mobile._toggleDrawer(false);
      if(!a.agents.agentsPanelOpen()) a.agents.list.actPanelOpen();
    }else{
      if(a.agents.agentsPanelOpen()) a.agents.setAgentsPanelOpen(false);
      a.layout.tabOps.sbShowTab(id);
    }
    this.mBarSync();
  }

  mBarSync(){
    if(!this.app.isMobile) return;
    const bar=this._mBarEl();
    if(!bar) return;
    this._mRestore();
    const cur=this.mTabNow();
    for(const b of bar.querySelectorAll('.m-bb-btn')){
      const on=b.dataset.mTab===cur;
      b.classList.toggle('active',on);
      b.setAttribute('aria-selected',on?'true':'false');
    }
    const g=this.app.git.gitBadgeFor(this.app.editor.repoSel());
    this._mBadge(bar,GIT_TAB_ID,g?g.total:0);
    this._mBadge(bar,M_TAB_AGENTS,this.app._attn.size);
    this._mWorkSync(bar);
    const up=document.getElementById('m-update-link');
    const dot=bar.querySelector('.m-update-dot');
    if(dot) dot.hidden=!up||up.hidden;
    if(!this._mPending&&cur!==this._mSaved){ this._mSaved=cur; PrefStore.local.set(M_TAB_KEY,cur) }
    this._mChatSync();
  }

  _mRestore(){
    if(this._mRestored) return;
    this._mRestored=true;
    const saved=PrefStore.local.get(M_TAB_KEY);
    this._mSaved=saved||M_TAB_WORK;
    if(!saved||saved===M_TAB_WORK||!this._mTabs().includes(saved)) return;
    this._mPending=true;
    TIMERS.frame(()=>this.mTabGo(saved),{owner:'mobile',label:'m-tab-restore'});
  }

  _mWorkSync(bar){
    const b=bar.querySelector('.m-bb-btn[data-m-tab="'+M_TAB_AGENTS+'"]');
    if(!b) return;
    const n=this.app.tool.work.workingToolIds().size;
    const num=b.querySelector('.m-bb-n');
    num.hidden=!(n>0);
    num.textContent=n>0?String(n):'';
    b.querySelector('.m-bb-dot').hidden=!(n>0);
    const label=t('mobile.tab_agents')+(n>0?t('tip.working_count',{n}):'');
    b.title=label;
    b.setAttribute('aria-label',label);
  }

  _mTabs(){ return [M_TAB_WORK,M_TAB_WINDOWS,GIT_TAB_ID,EXPLORER_TAB_ID,M_TAB_AGENTS] }

  _mBadge(bar,id,n){
    const g=bar.querySelector('.m-bb-btn[data-m-tab="'+id+'"] .m-bb-badge');
    if(!g) return;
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
      [M_TAB_WORK,t('mobile.tab_work'),'panes'],
      [M_TAB_WINDOWS,t('sidebar.tab_windows'),'app-window'],
      [GIT_TAB_ID,t('sidebar.tab_git'),'git-repo'],
      [EXPLORER_TAB_ID,t('sidebar.tab_explorer'),'folder'],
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

  _mChatSync(){
    const p=document.getElementById(CHAT_PANEL_ID);
    if(!p) return;
    const head=this._mChatHeadEl(p);
    const on=this.app.sbTab===M_TAB_WINDOWS;
    head.hidden=!on;
    const open=on&&!PrefStore.local.bool(M_CHAT_FOLD_KEY,false);
    if(on){
      head.setAttribute('aria-expanded',open?'true':'false');
      const caret=head.querySelector('.m-chat-caret');
      if(caret.dataset.open!==(open?'1':'0')) UIKit.caret(caret,open);
      p.hidden=!open;
    }
    const shown=open&&!!this.app.drawerOpen;
    if(shown&&!this._mChatShown) SB_CHAT_TAB.onEnter(this.app);
    this._mChatShown=shown;
  }

  _mChatHeadEl(p){
    const have=document.getElementById('m-chat-head');
    if(have) return have;
    const head=document.createElement('button');
    head.type='button';head.id='m-chat-head';
    head.className='ui-btn ui-btn-ghost m-chat-head mobile-only';
    head.title=t('chat.title');
    const caret=document.createElement('span');caret.className='m-chat-caret';
    const label=document.createElement('span');label.textContent=t('chat.title');
    head.append(caret,label);
    head.addEventListener('click',()=>{
      const open=head.getAttribute('aria-expanded')!=='true';
      PrefStore.local.setBool(M_CHAT_FOLD_KEY,!open);
      this._mChatSync();
    });
    p.before(head);
    return head;
  }
}
