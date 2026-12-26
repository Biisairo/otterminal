Object.assign(PopoutController.prototype,{
  _askSave(){
    return UIKit.ask({msg:t('popout.q_save'),escValue:false,actions:[
      {label:t('popout.save_open'),kind:'primary',cls:'confirm-ok',value:true,default:true},
      {label:t('core.cancel'),cls:'confirm-cancel',value:false},
    ]});
  },
  async _leave(w){
    const a=this.app;
    if(!a.slot.windowVisible(w.id)){ a.render(); return }
    if(a._slots){
      a.slot.ops._slotOnWindowGone(w.id);
      if(a._slots.windows[a._slots.focused]){
        a.slot.ops._slotSyncActive();
        a.render();
        a.slot.ops._slotClaimAll();
        return;
      }
    }
    const back=a.git.gitBackTarget();
    if(back){ a.layout.switchWindow(back.id); return }
    await a.layout._mkWindow();
    a.render();
  },
  _run(m){
    const a=this.app;
    if(m.t==='file') a.editor.file.edOpenFile(m.path,{line:m.line,col:m.col,name:m.name,anchor:m.anchor,preview:m.preview});
    else if(m.t==='room') a.chat._chatOpenRoom(m.id);
    else if(m.t==='tab') this._runTab(m.id);
    else if(!this.self) this._runMain(m);
  },
  _runTab(id){
    const at=findTabWhere(this.app.ws.windows,tab=>tab.id===id);
    if(!at){ this._want=id; return }
    this._want=null;
    this.app.layout.tabAdd._revealTab(at);
    this.app.render();
    this.app.wsSave.save();
  },
  _runMain(m){
    const a=this.app;
    if(m.t==='terminal') a.git.gitOpenTerminal(m.cwd);
    else if(m.t==='tool') a.attn.jumpToTool(m.id);
    else if(m.t==='own') a.focus.owner.takeWindow(m.id,Math.max(0,a._slots?a._slots.windows.indexOf(m.id):0));
    else if(m.t==='settings') a.settings._openSettings(m.tab);
    else if(m.chat) a.chat.window.chatWindowOpen();
    else if(m.root) a.git.openGitWindow(m.root);
    else if(a.ws.windows.some(s=>s.id===m.id)) a.layout.switchWindow(m.id);
  },
  _paneRendered(){
    const a=this.app,w=this.selfWindow();
    if(!w){
      if(!this._had||!a.ws.windows.length) return;
      this._had=false;
      a.timers.defer(()=>a.wsSave.save().then(()=>window.close()),{owner:'popout',label:'popout-close'});
      return;
    }
    this._had=true;
    const pn=findPane(w.layout,this.self.pane),tab=pn.tabs.find(x=>x.id===a.slot.paneTab(pn));
    const name=tab?tabName(tab,a.fgNames):'';
    if(name!==this._title){ this._title=name; a.settings.apply._applyPageTitle() }
    if(this._want&&pn.tabs.some(x=>x.id===this._want)) a.timers.defer(()=>this._want&&this._runTab(this._want),{owner:'popout',label:'popout-want'});
  },
  paintOut(el,n){
    if(!el._names){
      el._names=domEl('div','pn-out-tabs');
      const raise=UIKit.button({label:t('popout.raise'),size:'sm',cls:'pn-out-raise',onClick:()=>this._raise(this._paneEntry(n.id))});
      const acts=domEl('div','ui-empty-act');
      acts.append(UIKit.button({label:t('popout.back'),size:'sm',cls:'pn-out-back',onClick:()=>this.putBack(n.id)}),raise);
      const box=domEl('div','ui-empty ui-empty-center');
      box.append(domEl('div','pn-out-title',t('popout.out')),el._names,acts);
      el.replaceChildren(box);
      this.app.timers.frame(()=>{ if(!this.app.focused&&raise.isConnected) raise.focus() },{owner:'popout',label:'popout-out-focus'});
    }
    const names=n.tabs.map(tab=>tabName(tab,this.app.fgNames)).join(', ');
    if(el._names.textContent!==names) el._names.textContent=names;
  },
  async openTab(pid,tid){
    const find=()=>findTabWhere(this.app.ws.windows,(tab,win,pane)=>pane.id===pid&&tab.id===tid);
    const at=find();
    if(!at||!this.canPop()) return;
    if(at.pane.tabs.length<2){ await this.openPane(pid); return }
    const id=newEntityId();
    const opened=await this._open({kind:POPOUT_PANE,win:at.win.id,pane:id},{...at.win,layout:{...at.pane,tabs:[at.tab]}},()=>{
      const now=find();
      if(!now) return null;
      const {win,pane,tab}=now,i=pane.tabs.indexOf(tab),active=this.app.slot.paneTab(pane)===tid;
      (this._from||(this._from=new Map())).set(id,{pane:pid,tab:tid,order:pane.tabs.map(x=>x.id),active});
      pane.tabs.splice(i,1);
      if(pane.activeTab===tid) pane.activeTab=pane.tabs[Math.min(i,pane.tabs.length-1)].id;
      win.layout=doSplit(win.layout,pid,{type:'pane',id,tabs:[tab],activeTab:tid},'horizontal');
      return this.app.wsSave.save();
    });
    if(opened) this._release(id);
  },
  _rejoin(){
    for(const [id,f] of [...this._from]){
      if(this.paneOut(id)) continue;
      this._from.delete(id);
      const at=findTabWhere(this.app.ws.windows,(tab,win,pane)=>pane.id===id);
      const to=at&&findPane(at.win.layout,f.pane);
      if(!to||at.pane.tabs.length!==1||at.tab.id!==f.tab) continue;
      const before=f.order.slice(0,f.order.indexOf(f.tab));
      const i=to.tabs.reduce((n,x,k)=>before.includes(x.id)?k+1:n,0);
      at.win.layout=doRemove(at.win.layout,id);
      to.tabs.splice(i,0,at.tab);
      if(f.active) this.app.slot.paneTabSet(to,f.tab);
      this.app.wsSave.save();
    }
  },
  putBack(id){
    const win=this._paneEntry(id)?.win;
    if(win){ win.focus(); win.close() }
    this.app.timers.after(POPOUT_RAISE_CHECK_MS,()=>this._sweep(),{owner:'popout',label:'popout-back'});
  },
});
