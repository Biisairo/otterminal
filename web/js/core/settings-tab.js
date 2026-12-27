function settingsTabsDedupe(windows){
  let seen=false,removed=0;
  for(const w of windows||[]){
    if(!w) continue;
    for(const p of panesOf(w.layout)){
      const tabs=p.tabs||[];
      const keep=tabs.filter(tab=>{
        if(!tab||tab.type!==TAB_TYPE_SETTINGS) return true;
        if(seen){ removed++; return false }
        seen=true;
        return true;
      });
      if(keep.length!==tabs.length) p.tabs=keep;
    }
  }
  return removed;
}

class SettingsTab extends Controller {
  constructor(app){
    super(app);
    this._slot=null;
    this._hints=new Map();
    this._awake=false;
    this.owner={lifeKind:'SettingsView',wake:()=>this._wake(),sleep:()=>{ this._awake=false }};
  }

  find(){ return findTabWhere(this.app.ws.windows,tab=>tab.type===TAB_TYPE_SETTINGS) }

  _home(){
    const app=this.app;
    const aw=app.tool.life.aw();
    if(aw&&app.editor.isEditorWin(aw)&&app.editor.pane){
      const pn=findPane(aw.layout,app.editor.pane.edEnsurePane(aw));
      if(pn) return {win:aw,pane:pn};
    }
    const plain=app.git.plainWindows();
    const cands=[aw&&!app.git.isChatWin(aw)&&!app.git.isGitWin(aw)?aw:null,plain.find(s=>s.id===app._lastPlainWindow),plain[0]];
    for(const s of cands){
      if(!s||!s.layout) continue;
      const pn=findPane(s.layout,s.id===app.ws.activeWindow?app.focused:s.focusedPane)||firstPane(s.layout);
      if(pn) return {win:s,pane:pn};
    }
    return null;
  }

  open(){
    const app=this.app;
    const resume=this._awake&&!this.shown();
    let found=this.find();
    const fresh=!found;
    if(fresh){
      const home=this._home();
      if(!home) return null;
      const tab={id:newEntityId(),name:t('core.settings_tab'),type:TAB_TYPE_SETTINGS};
      home.pane.tabs.push(tab);
      found={...home,tab};
    }
    app.slot.ops._slotOnSwitch(found.win.id);
    app.layout.tabAdd._revealTab(found);
    app.render();
    if(resume) this._wake();
    if(fresh) app.wsSave.save();
    return found.tab;
  }

  viewEl(slot){
    const ctl=this.app.settings;
    if(!ctl.view&&Screens.ready('settings')) settingsBuild(ctl);
    if(this._slot!==null&&slot!==this._slot) return this._hintEl(slot);
    return ctl.view.box;
  }

  ownerOf(slot){ return this._slot!==null&&slot!==this._slot?null:this.owner }

  _hintEl(slot){
    let el=this._hints.get(slot);
    if(!el){
      el=document.createElement('div');
      el.className='ui-empty ui-empty-center';
      this._hints.set(slot,el);
    }
    el.textContent=t('settings.elsewhere');
    return el;
  }

  beforeRender(){
    const sl=this.app.slot;
    const found=this.find();
    if(!found||sl.slotCount()<2){ this._slot=null; return }
    const on=[];
    for(let i=0;i<sl.slotCount();i++){
      const w=sl.slotWindow(i);
      if(w&&w.id===found.win.id&&sl.paneTab(found.pane,i)===found.tab.id) on.push(i);
    }
    if(on.length<2){ this._slot=on.length?on[0]:null; return }
    const fresh=on.filter(i=>i!==this._slot);
    const win=fresh.includes(sl.slotFocused())?sl.slotFocused():fresh[0];
    const tabs=found.pane.tabs;
    const at=tabs.indexOf(found.tab);
    const nb=(tabs[at-1]||tabs[at+1]||null);
    sl.paneTabSet(found.pane,found.tab.id,win);
    if(nb) for(const i of on) if(i!==win) sl.paneTabSet(found.pane,nb.id,i);
    this._slot=win;
  }

  afterRender(){
    const v=this.app.settings.view;
    if(v&&!v.box.isConnected) document.getElementById('settings-park').appendChild(v.box);
  }

  shown(){
    const v=this.app.settings.view;
    return !!(v&&v.box.isConnected&&!v.box.closest('#settings-park'));
  }

  closeAsk(opts){
    if(opts.force||!SETTINGS_SAVE_BTNS.some(d=>d.dirty(this.app))) return opts;
    opts.onAsk?.();
    return this.app.tool._confirmClose(t('settings.close_dirty')).then(r=>r?opts:null);
  }

  _wake(){
    this._awake=true;
    TIMERS.defer(()=>this.app.settings.onWake(),{owner:this,label:'settings-wake'});
  }
}
