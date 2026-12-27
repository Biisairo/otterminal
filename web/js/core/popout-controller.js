const POPOUT_SIZE=Object.freeze({[POPOUT_REPO]:'width=1100,height=800',[POPOUT_CHAT]:'width=900,height=700',[POPOUT_PANE]:'width=900,height=600'});
const POPOUT_BLOCKED=new Set(['windowNext','windowPrev','newWindow','closeWindow','newTab','splitH','splitV',
  'slotAdd','slotRemove','slotPrev','slotNext','sidebarToggle','agentsToggle','attnNext','bgToggle','shortcutsHelp']);

function popoutMarkEl(){
  const m=domEl('span','popout-mark');
  m.title=t('popout.mark');
  m.setAttribute('role','img');
  m.setAttribute('aria-label',m.title);
  m.appendChild(UIKit.icon('square-arrow-out-up-right',{size:'sm'}));
  return m;
}

class PopoutController extends Controller {
  constructor(app){
    super(app);
    this.self=POPOUT_SELF;
    this.linked=false;
    this.book=new PopoutBook();
    this._btn=null;
    this._hold=null;
    this._watchJob=null;
    this._sent=new Map();
    this._seq=0;
    this._roomsKey='';
    this._started=false;
    this._mainIds=[];
    this._ownN=0;
    this._want=null;
    this._had=false;
    this._title='';
  }

  start(){
    window.addEventListener('message',e=>this._onMessage(e));
    if(!this.self) return;
    this._started=true;
    window.addEventListener('pagehide',()=>this._post(window.opener,{t:'bye'}));
    this.app.timers.every({id:'popout.beat',owner:'popout',whenHidden:'run',every:()=>POPOUT_BEAT_MS,run:()=>this._beat(),immediate:true});
    this.app.settings.apply._applyPageTitle();
    if(this.self.kind===POPOUT_CHAT) this.app.chat.window.chatWindowOpen();
    if(this.selfPane()) Screens.load('popout').then(()=>this.app.render());
  }

  title(base){
    const s=this.self;
    if(this.selfPane()) return (this._title||t('popout.pane'))+' — '+base;
    return (s.kind===POPOUT_CHAT?t('chat.title'):this.app.editor.edName(s.root))+' — '+base;
  }
  gone(){ return this.selfPane()?t('popout.pane_gone'):this.self?.kind===POPOUT_REPO?t('popout.gone'):'' }
  selfWindow(list){
    const s=this.self;
    if(!s) return null;
    const ws=list||this.app.ws.windows;
    if(this.selfPane()) return ws.find(w=>w&&w.id===s.win&&w.layout&&findPane(w.layout,s.pane))||null;
    return ws.find(w=>this._keyOf(w)===popoutKey(s))||null;
  }
  selfPane(){ return this.self?.kind===POPOUT_PANE?this.self.pane:'' }
  paneOut(id){
    const own=this.selfPane();
    if(this.self) return !!own&&id!==own;
    return !!this.book.size&&!!this._paneEntry(id);
  }
  paneFor(layout,id){
    const at=id&&findPane(layout,id);
    return at&&!this.paneOut(at.id)?at:panesOf(layout).find(p=>!this.paneOut(p.id))||null;
  }
  blocks(action){
    if(!this.self) return false;
    if(this.selfPane()&&(action==='newTab'||action.startsWith('pane'))) return action!=='newTab';
    return POPOUT_BLOCKED.has(action)||action.startsWith('sidebarTab');
  }
  muted(){ return !!this.self&&!!window.opener&&!window.opener.closed }
  skipsRemote(action){ return !!this.self&&(action!=='openUrl'||this.muted()) }

  _targetOf(w){
    if(this.app.git.isChatWin(w)) return {kind:POPOUT_CHAT};
    const root=this.app.editor.isEditorWin(w)?this.app.editor.edRootOf(w):'';
    return root?{kind:POPOUT_REPO,root}:null;
  }
  _keyOf(w){ return popoutKey(this._targetOf(w)) }
  _entryOf(w){
    const key=this.self||!this.book.size?'':this._keyOf(w);
    return key?this.book.get(key):null;
  }
  _paneEntry(id){ return this.self?null:this.book.get(POPOUT_PANE+':'+id) }
  holds(w){ return !!this._entryOf(w) }
  panesOut(w){ return !!w.layout&&panesOf(w.layout).some(p=>this.paneOut(p.id)) }
  canOpen(w){ return !this.self&&!this.app.isMobile&&!!this._targetOf(w) }
  popoutLinked(){ return this.linked }
  popoutCount(){ return this.book.live().filter(e=>e.seen).length }
  roomShown(id){ return this.book.live().some(e=>e.rooms.includes(id)) }

  holdsAt(loc){ return !!loc&&this.holds(this.app.tool.cmd._resolveLocation(loc)?.win) }
  holdTab(id,w){
    if(!this.holds(w)) return false;
    this._hold=id;
    return true;
  }
  keepsTab(id,moved){
    if(moved) this._hold=null;
    return this._hold===id;
  }

  async openWindow(w){
    if(!this.canOpen(w)) return;
    if(this.panesOut(w)){ Toast.show(t('popout.pane_first'),'err'); return }
    if(await this._open(this._targetOf(w),w)) await this._leave(w);
  }
  async openPane(id){
    const w=this.canPop()&&this.app.ws.windows.find(s=>s&&s.layout&&findPane(s.layout,id));
    if(w&&await this._open({kind:POPOUT_PANE,win:w.id,pane:id},{...w,layout:findPane(w.layout,id)})) this._release(id);
  }
  canPop(){ return !this.self&&!this.app.isMobile }
  _release(id){
    const at=findTabWhere(this.app.ws.windows,(tab,win,pane)=>pane.id===id);
    for(const tab of at?at.pane.tabs:[]) if(tab.toolId) this.app.tool.life._dropInstances(tab.toolId);
    this.app.render();
  }
  openTab(...a){ return Screens.call('popout',this,'openTab',a) }
  async _open(target,w,prep){
    const key=popoutKey(target);
    if(this._raise(this.book.get(key))) return false;
    const sync=this.app.editor.sync;
    const dirty=this.app.editor.isEditorWin(w)&&sync._edWinDirty(w);
    if(dirty&&!await this._askSave()) return false;
    const win=window.open('',POPOUT_APP+':'+key,'popup,'+POPOUT_SIZE[target.kind]);
    if(!win){ Toast.show(t('popout.blocked'),'err'); return false }
    if(dirty&&(!await sync._edWinSaveDirty(w)||sync._edWinDirty(w))){
      win.close();
      Toast.show(t('popout.save_fail'),'err');
      return false;
    }
    if(prep) await prep();
    if(popoutKeyAt(win)!==key) win.location.replace(popoutUrl(location.origin+location.pathname,target));
    this.book.put(key,win);
    this._watch();
    win.focus();
    return true;
  }
  paintButton(before,w){
    if(!before||!this.canOpen(w)){ this._btn?.remove(); return }
    if(!this._btn){
      this._btn=UIKit.button({icon:'square-arrow-out-up-right',title:t('popout.open'),size:'sm',cls:'tbtn desktop-only',
        onClick:()=>this.openWindow(this.app.tool.life.aw())});
      this._btn.id='popout-btn';
    }
    if(this._btn.nextSibling!==before) before.before(this._btn);
  }

  _askSave(...a){ return Screens.call('popout',this,'_askSave',a) }
  _leave(...a){ return Screens.call('popout',this,'_leave',a) }
  _run(...a){ return Screens.call('popout',this,'_run',a) }

  _raise(e){
    if(!e) return false;
    e.win.focus();
    this.app.timers.after(POPOUT_RAISE_CHECK_MS,()=>{ if(document.hasFocus()) Toast.show(t('popout.opened'),'ok') },
      {owner:'popout',label:'popout-raise'});
    return true;
  }
  _give(e,msg){
    if(!e) return false;
    if(e.ready) this._post(e.win,msg); else e.queue.push(msg);
    return this._raise(e);
  }
  _ask(msg,quiet,tell=!quiet){
    const n=++this._seq,op=window.opener,need=()=>{ if(tell) this._needMain() };
    if(!this._post(op,{...msg,n})){ need(); return true }
    if(!quiet) op.focus();
    this._sent.set(n,this.app.timers.after(POPOUT_ACK_MS,()=>{ this._sent.delete(n); need() },{owner:'popout',label:'popout-ack'}));
    return true;
  }
  _needMain(){ if(!this._need?.el.isConnected) this._need=Toast.show(t('popout.need_main'),'err') }

  handWindow(id){
    const w=this.app.ws.windows.find(s=>s&&s.id===id);
    if(!this.self) return this._raise(this._entryOf(w));
    if(!w||w===this.selfWindow()) return false;
    const target=this._targetOf(w);
    if(!target) return this._ask({t:'window',id});
    return this._ask(target.root?{t:'window',root:target.root}:{t:'window',chat:true});
  }
  _hand(w,msg,pane){
    if(!this.self) return this._give(this._entryOf(w)||(pane?this._paneEntry(pane):null),msg);
    return w&&w===this.selfWindow()&&!(pane&&this.paneOut(pane))?false:this._ask(msg);
  }
  handTab(at){ return this._hand(at.win,{t:'tab',id:at.tab.id},at.pane.id) }
  handFile(w,path,opts,pane){
    const {line,col,name,anchor,preview}=opts||{};
    return this._hand(w,{t:'file',path,line:line||undefined,col:col||undefined,name:name||undefined,anchor:anchor||undefined,preview:!!preview},pane);
  }
  handRoom(id){ return this.self?.kind!==POPOUT_CHAT&&this._hand(this.app.chat.window.chatWindow(),{t:'room',id}) }
  handTerminal(cwd){ return !!this.self&&this._ask({t:'terminal',cwd}) }
  handTool(id){
    if(!this.self) return false;
    const at=this.selfPane()&&this.app.tool.life.findToolLocation(id);
    return !(at&&at.pane.id===this.self.pane)&&this._ask({t:'tool',id});
  }
  fromMain(owner){ return !!this.selfPane()&&this._mainIds.includes(owner) }
  takeOwn(id,tell){
    const owner=this.app._windowFocusOwner[id];
    if(!this.selfPane()||!owner||this.fromMain(owner)||this._sent.has(this._ownN)) return;
    this._ask({t:'own',id},true,tell);
    this._ownN=this._seq;
  }
  handSettings(tab){ return !!this.self&&this._ask({t:'settings',tab:tab||undefined}) }

  _post(win,msg){
    if(!win||win.closed) return false;
    win.postMessage({app:POPOUT_APP,...msg},location.origin);
    return true;
  }
  _onMessage(e){
    const m=popoutAccept(e,location.origin,w=>this.self?w===window.opener:w.opener===window);
    if(!m) return;
    if(m.t==='ack'){ this._onAck(m); return }
    if(m.t==='hello'){ if(!this.self) this._onHello(e.source,m); return }
    if(m.t==='bye'){ for(const x of this.book.live()) if(x.win===e.source) x.ready=false; this.app.timers.after(POPOUT_RAISE_CHECK_MS,()=>this._sweep(),{owner:'popout',label:'popout-bye'}); return }
    if(m.n) this._post(e.source,{t:'ack',n:m.n});
    this._run(m);
  }
  _onAck({n,ids}){
    this.linked=true;
    this._sent.get(n)?.stop();
    this._sent.delete(n);
    if(!ids||ids.join()===this._mainIds.join()) return;
    this._mainIds=ids;
    if(this.selfPane()) this.app.render();
  }
  _onHello(win,m){
    const target=popoutTargetOf(m.search),key=popoutKey(target),known=this.book.get(key);
    if(known&&known.win!==win) return;
    const e=known||this.book.put(key,win),first=!e.seen;
    e.seen=e.ready=true;
    this._post(win,{t:'ack',ids:this.app.slot._slotIdentities()});
    for(const q of e.queue.splice(0)) this._post(win,q);
    this._watch();
    e.tool=m.tool;
    this._seeRooms(e,m.rooms);
    if(!first) return;
    if(target.pane){ this._release(target.pane); return }
    const w=known?null:this.app.ws.windows.find(s=>this._keyOf(s)===key);
    if(w&&!this.app.editor.sync._edWinDirty(w)) this._leave(w); else this.app.render();
  }
  _seeRooms(e,rooms){
    e.rooms=rooms;
    const store=this.app.chat._chatS();
    if(!rooms.filter(id=>store.read(id)).length) return;
    this.app.chat.window._chatRepaint();
    this.app.render();
  }
  _watch(){
    if(this._watchJob) return;
    this._watchJob=this.app.timers.every({id:'popout.watch',owner:'popout',every:()=>POPOUT_BEAT_MS,run:()=>{
      this._sweep();
      if(this.book.size) return;
      this._watchJob.stop();
      this._watchJob=null;
    }});
  }

  _sweep(){
    if(!this.book.sweep()) return;
    if(this._from) this._rejoin();
    this.app.render();
  }
  watching(id){ return !!this.book.size&&this.book.live().some(e=>e.tool===id) }
  _watched(){
    const w=this.selfPane()&&document.hasFocus()&&this.selfWindow(),pn=w&&findPane(w.layout,this.self.pane);
    return pn&&pn.tabs.find(x=>x.id===this.app.slot.paneTab(pn))?.toolId||undefined;
  }

  _rooms(){
    if(this.self.kind===POPOUT_REPO) return [];
    const chat=this.app.chat;
    return chat._chatRooms().map(r=>r.id).filter(id=>!!chat.views?._chatRoomShown(id));
  }
  _beat(){
    const rooms=this._rooms(),tool=this._watched();
    this._roomsKey=[tool,...rooms].join('\n');
    this._post(window.opener,{t:'hello',search:location.search,rooms,tool});
  }
  rendered(){
    if(this._started&&this.selfPane()&&Screens.ready('popout')) this._paneRendered();
    if(this._started&&[this._watched(),...this._rooms()].join('\n')!==this._roomsKey) this._beat();
  }
}
Screens.register('popout',{i18n:true});
