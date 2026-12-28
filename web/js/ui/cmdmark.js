const CMDMARK_RUNNING='running';
const CMDMARK_LOOK={
  running:{icon:'play',label:t('cmdmark.running')},
  done:{icon:'check',label:t('cmdmark.done')},
  failed:{icon:'x',label:t('cmdmark.failed')},
  interrupted:{icon:'minus',label:t('cmdmark.interrupted')},
  paused:{icon:'hourglass',label:t('cmdmark.paused')},
  unknown:{icon:'circle-dashed',label:t('cmdmark.unknown')},
};

function cmdMarkParse(s){
  const [kind,...rest]=s.split(';');
  const g={kind,aid:null,n:null,ran:false};
  rest.forEach((p,i)=>{
    const at=p.indexOf('=');
    if(at<0){ if(kind==='D'&&i===0) g.ran=true; return }
    const v=p.slice(at+1);
    if(p.slice(0,at)==='aid') g.aid=v;
    else if(p.slice(0,at)==='n') g.n=Number(v);
  });
  return g;
}

function cmdMarkTime(ms){
  if(ms<CMDMARK_SEC_MS) return ms+'ms';
  const s=ms/CMDMARK_SEC_MS;
  if(s<CMDMARK_MIN_SEC) return t('cmdmark.sec',{s:s.toFixed(1)});
  return t('cmdmark.min',{m:Math.floor(s/CMDMARK_MIN_SEC),s:Math.floor(s%CMDMARK_MIN_SEC)});
}

function cmdMarkTip(m){
  const out=[CMDMARK_LOOK[m.state].label];
  if(m.code!==null) out.push(t('cmdmark.code',{n:m.code}));
  if(m.ended!==null) out.push(cmdMarkTime(m.ended-m.began));
  return out.join(' · ');
}

class CmdMarks {
  static on(pane){
    if(pane.marks instanceof CmdMarks) return;
    const waiting=pane.marks;
    pane.marks=new CmdMarks(pane);
    for(const e of waiting) pane.marks.push(e);
  }

  constructor(pane){
    this.pane=pane;
    this.items=new Set();
    this.prompts=new Map();
    this.cur=null; this.curY=-1;
    this.gen=0; this.cut=null; this.cutTimer=null;
    this._reset();
    this.pin=new CmdPin(this);
  }

  _reset(){
    this.gen++;
    for(const it of [...this.items]) it.at.dispose();
    this.wiped();
    this.prompts.clear();
    this.known=new Map();
    this.snap=false; this.off=false; this.busy=false; this.again=false;
    if(this.timer){ TIMERS.cancel(this.timer); this.timer=null }
  }

  push([s,at]){
    if(s===null){ this._reset(); this.snap=true; this._askSoon(); return }
    const g=cmdMarkParse(s);
    if(at&&CMDMARK_ENDS.has(g.kind)) this._end(g.aid,at);
    if(g.kind==='A'){
      this.prompts.set(g.aid,at);
      if([...this.known.values()].some(m=>m.aid===g.aid&&m.state===CMDMARK_RUNNING)) this._askSoon();
    }else if(g.kind==='C'){
      const start=this.prompts.get(g.aid);
      const known=!!start&&!start.isDisposed;
      this.prompts.delete(g.aid);
      if(g.n!==null&&at) this._add({aid:g.aid,n:g.n,at:known?start:at,out:known?at:null,body:at,back:!known,mark:null});
      this._askSoon();
    }else if(g.kind==='D'&&g.ran) this._askSoon();
  }

  _end(aid,at){
    const open=[...this.items,...(this.cut?[this.cut]:[])].filter(it=>!it.end);
    const mine=open.filter(it=>it.aid===aid).map(it=>it.at.line);
    if(!mine.length) return;
    const from=Math.max(...mine);
    for(const it of open) if(it.at.line>=from) it.end=at;
  }

  _add(it){
    it.deco=null;
    this.items.add(it);
    this.pin.note(it);
    it.at.onDispose(()=>{ if(it.deco) it.deco.dispose(); this.items.delete(it); if(!it.moved) this._lost(it) });
  }

  _lost(it){
    if(!this.cut||it.n>=this.cut.n||it.aid!==this.cut.aid) this.cut=it;
    this.cutTimer||=TIMERS.after(CMDMARK_ASK_MS,()=>{ this.cutTimer=null; this._placeCut() },{owner:this.pane,label:'cmdmark-cut'});
  }

  wiped(){
    this.cut=null;
    if(this.cutTimer){ TIMERS.cancel(this.cutTimer); this.cutTimer=null }
  }

  knownOf(it){ return [...this.known.values()].find(m=>m.aid===it.aid&&m.n===it.n)||it.mark }

  _placeCut(){
    const c=this.cut, {term}=this.pane, b=term&&term.buffer.active;
    if(!c||!b||b.type!=='normal'||b.baseY===0) return;
    const m=this.knownOf(c);
    if(!m||[...this.items].some(it=>it.at.line===0)) return;
    const at=term.registerMarker(-(b.baseY+b.cursorY));
    if(!at) return;
    this.cut=null;
    const it={aid:m.aid,n:m.n,at,end:c.end,back:false,top:true,mark:m};
    this._add(it);
    this._draw(it);
  }

  _askSoon(){
    if(this.off||this.timer) return;
    this.timer=TIMERS.after(CMDMARK_ASK_MS,()=>{ this.timer=null; this._ask() },{owner:this.pane,label:'cmdmark-ask'});
  }

  _from(){
    let next=0;
    for(const m of this.known.values()){
      if(m.state===CMDMARK_RUNNING) return m.id;
      next=m.id+1;
    }
    return next;
  }

  async _ask(){
    if(this.busy){ this.again=true; return }
    this.busy=true;
    const gen=this.gen;
    const r=await apiGet(CMDMARK_API,{query:{id:this.pane.id,from:this._from()}});
    if(gen!==this.gen) return;
    this.busy=false;
    if(this.again){ this.again=false; this._askSoon() }
    if(!r.ok||!r.data||!this.pane.term) return;
    if(!r.data.supported){ this.off=true; return }
    for(const m of r.data.marks) this.known.set(m.id,m);
    this._pair(r.data.marks);
    if(this.snap){ this.snap=false; this._placeWhenMain(r.data.marks) }
    this._placeCut();
    this.pin.draw();
  }

  _pair(marks){
    const byKey=new Map(marks.map(m=>[m.aid+';'+m.n,m]));
    for(const it of [...this.items]){
      const m=byKey.get(it.aid+';'+it.n);
      if(!m||(it.mark&&it.mark.id!==m.id)) continue;
      if(it.back) this._stepBack(it,m);
      else{ if(it.out) this._settle(it,m); it.mark=m; this._draw(it) }
    }
  }

  _stepBack(it,m){
    const b=this.pane.term.buffer.active;
    if(b.type!=='normal') return;
    const line=it.at.line, row=this._startRow(line,m);
    it.moved=true;
    it.at.dispose();
    if(row>=0) this._put(m,row,{body:this._mk(line),end:it.end});
  }

  _startRow(row,m){
    if(!m.start||!m.out) return -1;
    const b=this.pane.term.buffer.active;
    let up=m.out.line-m.start.line;
    while(row>0&&(b.getLine(row).isWrapped||up-->0)) row--;
    return up<=0?row:-1;
  }

  _settle(it,m){
    const {term}=this.pane, b=term.buffer.active, out=it.out;
    if(b.type!=='normal') return;
    it.out=null;
    const row=out.isDisposed?-1:this._startRow(out.line,m);
    if(row<=it.at.line) return;
    const at=term.registerMarker(row-(b.baseY+b.cursorY));
    if(!at) return;
    it.moved=true;
    it.at.dispose();
    it.moved=false;
    it.at=at;
    this._add(it);
  }

  _mk(row){
    const {term}=this.pane, b=term.buffer.active;
    return term.registerMarker(row-(b.baseY+b.cursorY));
  }

  _put(m,row,span){
    const {term}=this.pane, b=term.buffer.active;
    for(let k=Math.floor(m.start.col/term.cols);k>0&&b.getLine(row+1)?.isWrapped;k--) row++;
    const at=this._mk(row);
    if(!at) return;
    const it={aid:m.aid,n:m.n,at,back:false,mark:m,...span};
    this._add(it);
    this._draw(it);
  }

  _placeWhenMain(marks){
    const {buffer}=this.pane.term;
    if(buffer.active.type==='normal'){ this._place(marks); return }
    const gen=this.gen;
    const wait=buffer.onBufferChange(()=>{
      wait.dispose();
      if(gen!==this.gen) return;
      const h=this.pane.history;
      if(h.topNo()<0) h._mark(0,this.pane._firstLine);
      this._place(marks.map(m=>this.known.get(m.id)));
    });
  }

  _place(marks){
    const top=this.pane.history.topNo();
    if(top<0) return;
    const rows=this._rows(marks,top);
    const span=m=>({body:this._at(rows,m.out),end:this._at(rows,m.end)});
    const live=new Set([...this.items].map(it=>it.mark&&it.mark.id));
    const at=new Map();
    for(const m of marks){
      if(!m.start||live.has(m.id)) continue;
      if(m.start.line>=top) at.set(m.start.line,m);
      else if(m.state===CMDMARK_RUNNING||m.end&&m.end.line>top) this.cut={aid:m.aid,n:m.n,mark:m,top:true,...span(m)};
    }
    for(const [line,m] of at) if(rows.has(line)) this._put(m,rows.get(line),span(m));
  }

  _rows(marks,top){
    const b=this.pane.term.buffer.active;
    const want=new Set(marks.flatMap(m=>[m.start,m.out,m.end]).filter(s=>s&&s.line>=top).map(s=>s.line));
    const rows=new Map();
    let line=top;
    for(let row=0;row<b.length&&rows.size<want.size;row++){
      const l=b.getLine(row);
      if(!l||l.isWrapped) continue;
      if(want.has(line)) rows.set(line,row);
      line++;
    }
    return rows;
  }

  _at(rows,spot){ return spot&&rows.has(spot.line)?this._mk(rows.get(spot.line)):undefined }

  _draw(it){
    if(it.deco){ if(it.deco.element) this._paint(it,it.deco.element); return }
    it.deco=this.pane.term.registerDecoration({marker:it.at,width:1,layer:'top'});
    if(it.deco) it.deco.onRender(el=>this._paint(it,el));
  }

  _paint(it,el){
    el.classList.toggle('cur',this.cur===it);
    if(el.dataset.state===it.mark.state) return;
    if(!el.dataset.state){
      el.classList.add('cmdmark');
      el.setAttribute('role','button');
      el.addEventListener('mousedown',e=>{ e.preventDefault(); e.stopPropagation() });
      el.addEventListener('click',e=>this._menu(it,e));
      el.addEventListener('contextmenu',e=>this._menu(it,e));
    }
    el.dataset.state=it.mark.state;
    el.title=cmdMarkTip(it.mark);
    el.setAttribute('aria-label',el.title);
    el.replaceChildren(UIKit.icon(CMDMARK_LOOK[it.mark.state].icon));
  }

  _menu(it,e){
    e.preventDefault(); e.stopPropagation();
    UIKit.menu([
      {label:cmdMarkTip(it.mark),static:true},
      {id:'copyOutput',label:t('cmdmark.copy'),onClick:()=>this._copy(it.mark.id)},
    ],{at:{x:e.clientX,y:e.clientY},cls:'cmdmark-menu'});
  }

  async _copy(id){
    const r=await apiGet(CMDMARK_OUTPUT_API,{query:{id:this.pane.id,mark:id}});
    if(!r.ok||!r.data){ Toast.show(apiErrText(r,t('cmdmark.copy_fail')),'err',TOAST_ERR_MS); return }
    if(!r.data.text){ Toast.show(t('cmdmark.copy_empty'),'',TOAST_MS); return }
    if(!await TermClipboard.write(r.data.text,this.pane.id)) return;
    Toast.show(t(r.data.cut?'cmdmark.copied_cut':'cmdmark.copied'),'ok',TOAST_MS);
  }

  move(d){
    const {term,history}=this.pane;
    if(!term||term.buffer.active.type!=='normal') return;
    if(history.view) history._close(false);
    const all=[...this.items].filter(it=>it.mark).sort((a,b)=>a.at.line-b.at.line);
    if(!all.length){ Toast.show(t('cmdmark.none'),'',TOAST_MS); return }
    const from=this._here();
    const to=d<0?all.findLast(it=>it.at.line<from):all.find(it=>it.at.line>from);
    if(to){ term.scrollToLine(to.at.line); this._focus(to) }
    else if(d>0){ term.scrollToBottom(); this._focus(null) }
  }

  _here(){
    const b=this.pane.term.buffer.active;
    if(this.items.has(this.cur)&&b.viewportY===this.curY) return this.cur.at.line;
    return b.viewportY>=b.baseY?Infinity:b.viewportY;
  }

  _focus(it){
    const old=this.cur;
    this.cur=it; this.curY=this.pane.term.buffer.active.viewportY;
    for(const x of [old,it]) if(x&&x.deco&&x.deco.element) this._paint(x,x.deco.element);
    TIMERS.cancel(this.flash);
    this.flash=it&&TIMERS.after(CMDMARK_FLASH_MS,()=>it.deco&&it.deco.element&&it.deco.element.classList.remove('cur'),{owner:this.pane,label:'cmdmark-flash'});
  }
}
