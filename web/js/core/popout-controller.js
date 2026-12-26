const POPOUT_SIZE=Object.freeze({[POPOUT_REPO]:'width=1100,height=800',[POPOUT_CHAT]:'width=900,height=700'});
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
  }

  start(){
    window.addEventListener('message',e=>this._onMessage(e));
    if(!this.self) return;
    this._started=true;
    window.addEventListener('pagehide',()=>this._post(window.opener,{t:'bye'}));
    this.app.timers.every({id:'popout.beat',owner:'popout',whenHidden:'run',every:()=>POPOUT_BEAT_MS,run:()=>this._beat(),immediate:true});
    this.app.settings.apply._applyPageTitle();
    if(this.self.kind===POPOUT_CHAT) this.app.chat.window.chatWindowOpen();
  }

  title(base){
    const s=this.self;
    return (s.kind===POPOUT_CHAT?t('chat.title'):this.app.editor.edName(s.root))+' — '+base;
  }
  gone(){ return this.self?.kind===POPOUT_REPO }
  selfWindow(list){
    const s=this.self;
    if(!s) return null;
    const ws=list||this.app.ws.windows;
    return ws.find(w=>this._keyOf(w)===popoutKey(s))||null;
  }
  blocks(action){ return !!this.self&&(POPOUT_BLOCKED.has(action)||action.startsWith('sidebarTab')) }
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
  holds(w){ return !!this._entryOf(w) }
  canOpen(w){ return !this.self&&!this.app.isMobile&&!!this._targetOf(w) }
  popoutLinked(){ return this.linked }
  popoutCount(){ return this.book.live().filter(e=>e.seen).length }
  roomShown(id){ return !!this.book.get(POPOUT_CHAT)?.rooms.includes(id) }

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
    const target=this._targetOf(w),key=popoutKey(target);
    if(this._raise(this.book.get(key))) return;
    const sync=this.app.editor.sync;
    const dirty=target.kind===POPOUT_REPO&&sync._edWinDirty(w);
    if(dirty&&!await this._askSave()) return;
    const win=window.open('',POPOUT_APP+':'+key,'popup,'+POPOUT_SIZE[target.kind]);
    if(!win){ Toast.show(t('popout.blocked'),'err'); return }
    if(dirty&&(!await sync._edWinSaveDirty(w)||sync._edWinDirty(w))){
      win.close();
      Toast.show(t('popout.save_fail'),'err');
      return;
    }
    if(popoutKeyAt(win)!==key) win.location.replace(popoutUrl(location.origin+location.pathname,target));
    this.book.put(key,win);
    this._watch();
    win.focus();
    await this._leave(w);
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
  _askSave(){
    return UIKit.ask({msg:t('popout.q_save'),escValue:false,actions:[
      {label:t('popout.save_open'),kind:'primary',cls:'confirm-ok',value:true,default:true},
      {label:t('core.cancel'),cls:'confirm-cancel',value:false},
    ]});
  }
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
  }

  _raise(e){
    if(!e) return false;
    e.win.focus();
    this.app.timers.after(POPOUT_RAISE_CHECK_MS,()=>{ if(document.hasFocus()) Toast.show(t('popout.opened'),'ok') },
      {owner:'popout',label:'popout-raise'});
    return true;
  }
  _give(w,msg){
    const e=this._entryOf(w);
    if(!e) return false;
    if(e.ready) this._post(e.win,msg); else e.queue.push(msg);
    return this._raise(e);
  }
  _ask(msg){
    const n=++this._seq,op=window.opener;
    if(!this._post(op,{...msg,n})){ this._needMain(); return true }
    op.focus();
    this._sent.set(n,this.app.timers.after(POPOUT_ACK_MS,()=>{ this._sent.delete(n); this._needMain() },{owner:'popout',label:'popout-ack'}));
    return true;
  }
  _needMain(){ Toast.show(t('popout.need_main'),'err') }

  handWindow(id){
    const w=this.app.ws.windows.find(s=>s&&s.id===id);
    if(!this.self) return this._raise(this._entryOf(w));
    if(!w||w===this.selfWindow()) return false;
    const target=this._targetOf(w);
    if(!target) return this._ask({t:'window',id});
    return this._ask(target.root?{t:'window',root:target.root}:{t:'window',chat:true});
  }
  _hand(w,msg){
    if(!this.self) return this._give(w,msg);
    return w&&w===this.selfWindow()?false:this._ask(msg);
  }
  handTab(at){ return this._hand(at.win,{t:'tab',id:at.tab.id}) }
  handFile(w,path,opts){
    const {line,col,name,anchor,preview}=opts||{};
    return this._hand(w,{t:'file',path,line:line||undefined,col:col||undefined,name:name||undefined,anchor:anchor||undefined,preview:!!preview});
  }
  handRoom(id){ return this.self?.kind!==POPOUT_CHAT&&this._hand(this.app.chat.window.chatWindow(),{t:'room',id}) }
  handTerminal(cwd){ return !!this.self&&this._ask({t:'terminal',cwd}) }
  handTool(id){ return !!this.self&&this._ask({t:'tool',id}) }
  handSettings(tab){ return !!this.self&&this._ask({t:'settings',tab:tab||undefined}) }

  _post(win,msg){
    if(!win||win.closed) return false;
    win.postMessage({app:POPOUT_APP,...msg},location.origin);
    return true;
  }
  _onMessage(e){
    const m=popoutAccept(e,location.origin,w=>this.self?w===window.opener:w.opener===window);
    if(!m) return;
    if(m.t==='ack'){ this._onAck(m.n); return }
    if(m.t==='hello'){ if(!this.self) this._onHello(e.source,m); return }
    if(m.t==='bye'){ for(const x of this.book.live()) if(x.win===e.source) x.ready=false; return }
    if(m.n) this._post(e.source,{t:'ack',n:m.n});
    this._run(m);
  }
  _onAck(n){
    this.linked=true;
    this._sent.get(n)?.stop();
    this._sent.delete(n);
  }
  _onHello(win,m){
    const key=popoutKey(popoutTargetOf(m.search)),known=this.book.get(key);
    if(known&&known.win!==win) return;
    const e=known||this.book.put(key,win),first=!e.seen;
    e.seen=e.ready=true;
    this._post(win,{t:'ack'});
    for(const q of e.queue.splice(0)) this._post(win,q);
    this._watch();
    this._seeRooms(e,m.rooms);
    if(!first) return;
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
      if(this.book.sweep()) this.app.render();
      if(this.book.size) return;
      this._watchJob.stop();
      this._watchJob=null;
    }});
  }

  _run(m){
    const a=this.app;
    if(m.t==='file') a.editor.file.edOpenFile(m.path,{line:m.line,col:m.col,name:m.name,anchor:m.anchor,preview:m.preview});
    else if(m.t==='room') a.chat._chatOpenRoom(m.id);
    else if(m.t==='tab') this._runTab(m.id);
    else if(!this.self) this._runMain(m);
  }
  _runTab(id){
    const at=findTabWhere(this.app.ws.windows,tab=>tab.id===id);
    if(!at) return;
    this.app.layout.tabAdd._revealTab(at);
    this.app.render();
    this.app.wsSave.save();
  }
  _runMain(m){
    const a=this.app;
    if(m.t==='terminal') a.git.gitOpenTerminal(m.cwd);
    else if(m.t==='tool') a.attn.jumpToTool(m.id);
    else if(m.t==='settings') a.settings._openSettings(m.tab);
    else if(m.chat) a.chat.window.chatWindowOpen();
    else if(m.root) a.git.openGitWindow(m.root);
    else if(a.ws.windows.some(s=>s.id===m.id)) a.layout.switchWindow(m.id);
  }

  _rooms(){
    if(this.self.kind!==POPOUT_CHAT) return [];
    const chat=this.app.chat;
    return chat._chatRooms().map(r=>r.id).filter(id=>!!chat.views?._chatRoomShown(id));
  }
  _beat(){
    const rooms=this._rooms();
    this._roomsKey=rooms.join('\n');
    this._post(window.opener,{t:'hello',search:location.search,rooms});
  }
  rendered(){
    if(this._started&&this._rooms().join('\n')!==this._roomsKey) this._beat();
  }
}
