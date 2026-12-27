/** ANSI(CSI·OSC)를 걷은 글자. 비교용이라 끝 공백도 뗀다. */
function termHistPlain(s){
  return String(s||'').replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').trimEnd();
}

/** 버퍼 `row` 에서 시작하는 논리 줄의 글자(감싼 행을 잇는다). */
function termHistLineText(buf,row){
  let s='';
  for(let i=row;i<buf.length;i++){
    const l=buf.getLine(i);
    if(!l||(i>row&&!l.isWrapped)) break;
    s+=l.translateToString(true);
  }
  return s.trimEnd();
}

const TERM_HISTORY_MATCH_ROWS=5;

Object.assign(TermHistory.prototype,{
  /** 실시간 xterm 맨 위에서 더 올렸다. */
  enter(){
    if(this.view||this.asking) return;
    this.resynced=false;
    const no=this.topNo();
    if(no<0){ this._resync(Infinity); return }
    this._ask(no,true);
  },

  /**
   * 줄 번호 `no` 가 화면 가운데쯤 오게 연다 — "이전 기록에서 찾기"(2.8.2)가 `openHistoryAt` 으로 부른다.
   * 아래로는 실시간 버퍼 맨 윗줄 앞까지만 받는다.
   */
  openAt(no){
    if(this.asking) return;
    this.resynced=true;
    this.want=-1;
    this._close(false);
    const xt=this.pane.term, top=this.topNo();
    let before=no+1+Math.floor(((xt&&xt.rows)||0)/2);
    if(top>no) before=Math.min(before,top);
    this._send(before,TERM_HISTORY_CHUNK,null);
    this.hit=no;
  },

  /**
   * 번호 `no`(버퍼 맨 윗줄) 앞을 묻는다. `check` 면 맨 윗줄까지 함께 받아 글자를 맞춰 본다.
   */
  _ask(no,check){
    const b=this._buf();
    if(check&&b) this._send(no+1,TERM_HISTORY_CHUNK+1,termHistLineText(b,0));
    else this._send(no,TERM_HISTORY_CHUNK,null);
  },

  _send(before,count,verify){
    const s=this.pane._sock;
    if(!s||!s.live||!TERM_MUX.chan) return;
    if(!TERM_MUX.chan.send({t:'term.history',sid:s.sid,before,count})) return;
    this.asking=true; this.verify=verify;
  },

  /** 번호를 새로 세운다: 다시 깨워 스냅숏을 받고, 그 뒤 `before` 로 이어서 연다. 한 번만. */
  _resync(before){
    if(this.resynced) return;
    this.resynced=true;
    this.want=before;
    this.pane.sleep();
    this.pane.wake();
  },

  /** 서버의 `term.history{from,top,lines}`. */
  onAnswer(m){
    if(!this.asking) return;
    this.asking=false;
    let lines=Array.isArray(m.lines)?m.lines:[];
    const from=Number(m.from)||0, top=Number(m.top)||0;
    if(this.verify!=null){
      const v=this.verify; this.verify=null;
      // 맨 윗줄을 끝에서부터 찾아 그 앞까지만 쓴다. 번호가 크게 셌으면 끝보다 앞에서 찾는다. 빈 줄은 어디에나 있어
      // 찾지 않는다. 못 찾으면(번호를 작게 셌다) 한 번 다시 깨운다. 다시 깨운 뒤에도 못 찾으면 받은 것을 쓴다 —
      // 맨 윗줄이 아직 저장소에 없는 경우다(브라우저 기록이 데몬 에뮬레이터 기록보다 짧다).
      let at=-1;
      if(v) for(let i=lines.length-1;i>=0;i--) if(termHistPlain(lines[i])===v){ at=i; break }
      if(at>=0) lines=lines.slice(0,at);
      else if(lines.length&&!this.resynced){ this._resync(Infinity); return }
    }
    if(!lines.length&&!this.view) return;
    this.top=top;
    if(!this.view){ this.lines=lines; this.from=from; this._open(); return }
    this.lines=lines.concat(this.lines); this.from=from;
    this._redraw(true);
  },

  _more(){ return this.from>this.top },

  _older(){ if(this._more()&&!this.asking) this._ask(this.from,false) },

  _open(){
    const p=this.pane, term=p.term;
    const el=document.createElement('div'); el.className='tp-hist';
    const bg=term.options&&term.options.theme&&term.options.theme.background;
    if(bg) el.style.background=bg;
    const bar=document.createElement('div'); bar.className='tp-hist-bar'; bar.textContent=t('term.history_banner');
    const box=document.createElement('div'); box.className='tp-hist-box';
    el.appendChild(bar); el.appendChild(box);
    p.el.appendChild(el);
    const v=this._makeView(box);
    this.el=el; this.view=v;
    v.onScroll(y=>{ if(y===0) this._older() });
    el.addEventListener('wheel',e=>{
      const b=v.buffer.active;
      if(e.deltaY<0&&b.viewportY===0) this._older();
      else if(e.deltaY>0&&b.viewportY>=b.baseY) this._close(false);
    },{passive:true});
    el.addEventListener('keydown',e=>{ if(this._viewKey(e)){ e.preventDefault(); e.stopPropagation() } },true);
    this._redraw(false);
  },

  /** 읽기 전용 xterm. 실시간 xterm 과 글꼴·색·폭이 같다. */
  _makeView(box){
    const xt=this.pane.term;
    const v=new Terminal(Object.assign({},TOPTS,{fontSize:termFontSizeNow(),fontFamily:termFontStackNow(),scrollback:TERM_HISTORY_VIEW_ROWS,
      disableStdin:true,cursorBlink:false,cols:xt.cols,rows:xt.rows}));
    try{ v.loadAddon(new Unicode11Addon.Unicode11Addon()); v.unicode.activeVersion='11' }catch{ /* 애드온이 없는 판 */ }
    v.open(box); this.pane.sizer.guardScroll(box,v);
    return v;
  },

  /** 받은 줄을 다시 그린다. `keep` 이면 위에 붙인 행 수만큼 내려 보던 자리를 지킨다. */
  _redraw(keep){
    const v=this.view, b=v.buffer.active;
    const before=b.length, y=b.viewportY;
    v.reset();
    // 마지막 줄 뒤에 줄바꿈을 두지 않는다 — 기록 보기 맨 아래가 실시간 버퍼 맨 윗줄 바로 위다.
    v.write('\x1b[?25l'+this.lines.join('\r\n'),()=>{
      const nb=v.buffer.active;
      if(keep) v.scrollToLine(y+(nb.length-before));
      else v.scrollToBottom();
      if(this.view===v) this._markHit();
    });
  },

  /** Esc: 닫고 실시간 화면 맨 아래로. */
  close(){ this._close(true) },

  /** 닫는다. `bottom` 이면 실시간 화면을 맨 아래로, 아니면 그대로(맨 위) 둔다. */
  _close(bottom){
    if(!this.view) return;
    const v=this.view, el=this.el;
    this.view=null; this.el=null; this.lines=[]; this.hit=-1; this.hitDeco=null;
    try{v.dispose()}catch{}
    if(el) el.remove();
    const xt=this.pane.term;
    if(xt){ if(bottom) xt.scrollToBottom(); xt.focus() }
  },

  _at(row){
    const b=this._buf(), top=this.topNo();
    let head=row;
    while(head>0&&b.getLine(head)&&b.getLine(head).isWrapped) head--;
    return {no:top<0?-1:top+termHistStarts(b,0,head),sub:row-head,up:b.baseY-row,
      text:Array.from({length:Math.min(TERM_HISTORY_MATCH_ROWS,b.length-row)},(_,i)=>this._row(row+i))};
  },

  _row(i){ return this._buf().getLine(i)?.translateToString(true).trimEnd() },

  _find(at){
    const guess=this._rowOf(at), from=Math.max(0,guess), n=this._buf().length;
    for(let d=0;d<n;d++) for(const row of [from-d,from+d]) if(at.text.every((s,i)=>this._row(row+i)===s)) return row;
    return guess;
  },

  _rowOf(at){
    const b=this._buf();
    let no=this.topNo();
    if(at.no<0||no<0) return Math.max(0,b.baseY-at.up);
    if(at.no<no) return -1;
    for(let i=0;i<b.length;i++){
      const l=b.getLine(i);
      if(l&&!l.isWrapped&&no++===at.no) return i+at.sub;
    }
    return -1;
  },

  hold(){
    const xt=this.pane.term, b=this._buf();
    if(!this.pane._seqLive||!b||b.type!=='normal') return;
    this.kept=null;
    const pos=xt.hasSelection()?xt.getSelectionPosition():null;
    const sel=pos&&{at:this._at(pos.start.y),x:pos.start.x,len:(pos.end.y-pos.start.y)*xt.cols+pos.end.x-pos.start.x,cols:xt.cols,text:xt.getSelection()};
    const view=b.viewportY<b.baseY?this._at(b.viewportY):null;
    if(sel||view) this.kept={view,sel};
  },

  _restore(){
    const k=this.kept, xt=this.pane.term;
    this.kept=null;
    if(!k) return;
    if(k.sel&&k.sel.cols===xt.cols){
      const row=this._find(k.sel.at);
      if(row>=0){ xt.select(k.sel.x,row,k.sel.len); if(xt.getSelection()!==k.sel.text) xt.clearSelection() }
    }
    if(k.view) xt.scrollToLine(Math.max(0,this._find(k.view)));
  },

  _page(d){
    const v=this.view, b=v.buffer.active;
    if(d<0&&b.viewportY===0) this._older();
    else if(d>0&&b.viewportY>=b.baseY) this._close(false);
    else v.scrollPages(d);
  },

  fit(){
    const v=this.view, xt=this.pane.term;
    if(!v) return;
    v.options.fontSize=xt.options.fontSize; v.options.fontFamily=xt.options.fontFamily;
    v.resize(xt.cols,xt.rows);
    this._markHit();
  },

  _markHit(){
    const v=this.view, b=v.buffer.active;
    if(this.hitDeco){ this.hitDeco.dispose(); this.hitDeco=null }
    if(this.hit<this.from) return;
    let no=this.from, row=-1, end=b.length;
    for(let i=0;i<b.length;i++){
      const l=b.getLine(i);
      if(!l||l.isWrapped) continue;
      if(row>=0){ end=i; break }
      if(no++===this.hit) row=i;
    }
    const mk=row<0?null:v.registerMarker(row-(b.baseY+b.cursorY));
    if(!mk) return;
    this.hitDeco=v.registerDecoration({marker:mk,width:v.cols,height:end-row,layer:'top'});
    if(this.hitDeco) this.hitDeco.onRender(el=>el.classList.add('tp-hist-hit'));
  },

  _viewKey(e){
    const v=this.view, c=String(e.key||'').toLowerCase()==='c'||e.code==='KeyC';
    if(c&&e.ctrlKey!==e.metaKey&&!e.altKey&&!e.shiftKey&&v.hasSelection()){
      ClipboardWriter.copyWithToast(this.pane._selText());
      return true;
    }
    if(e.key==='Escape'){ this.close(); return true }
    if(e.shiftKey&&(e.key==='PageUp'||e.key==='PageDown')){ this._page(e.key==='PageUp'?-1:1); return true }
    if(!TERM_HISTORY_KEEP_KEYS.has(e.key)) this.close();
    return false;
  },
});
