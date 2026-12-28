
class CmdPin {
  constructor(marks){
    this.marks=marks; this.pane=marks.pane;
    this.heads=new Map();
    this.el=null; this.shown=''; this.it=null;
    this.pane.term.onRender(()=>this.draw());
  }

  note(it){
    if(!it.body||it.body.isDisposed||it.at.isDisposed) return;
    const b=this.pane.term.buffer.normal, end=it.body.line, lines=[];
    for(let row=it.at.line;row<end;){
      let text='', wrapped=true;
      while(wrapped){
        const l=b.getLine(row++);
        wrapped=row<end&&!!b.getLine(row)?.isWrapped;
        text+=l?l.translateToString(!wrapped):'';
      }
      if(text.trim()) lines.push(text.trimEnd());
    }
    if(!lines.length) return;
    const key=this._key(it);
    this.heads.delete(key);
    this.heads.set(key,{first:lines.slice(0,CMDPIN_LINES),last:lines.at(-1),n:lines.length});
    if(this.heads.size>CMDPIN_HEADS) this.heads.delete(this.heads.keys().next().value);
  }

  _key(it){ return it.aid+';'+it.n }

  _running(it){
    const m=this.marks.knownOf(it);
    return !it.end&&(!m||m.state===CMDMARK_RUNNING);
  }

  _covers(it,row){ return it.end?!it.end.isDisposed&&row<it.end.line:this._running(it) }

  _owner(row){
    let best=null;
    for(const it of this.marks.items){
      if(it.at.line<=row&&(!best||it.at.line>=best.at.line)&&this._covers(it,row)) best=it;
    }
    const {cut}=this.marks;
    return best||(cut&&this._covers(cut,row)?cut:null);
  }

  look(){
    const {term}=this.pane, b=term.buffer.active;
    if(!cmdPin||b.type!=='normal') return null;
    const it=this._owner(b.viewportY+term.rows-1);
    if(!it||(this._running(it)&&term.modes.bracketedPasteMode)) return null;
    const gone=it.top||it.at.isDisposed||(!!it.body&&!it.body.isDisposed&&it.body.line<=b.viewportY);
    const head=gone&&this.heads.get(this._key(it));
    const lines=head?this._lines(head,term.rows):[];
    return lines.length?{it,lines}:null;
  }

  _lines(head,rows){
    const half=Math.floor(rows/2);
    if(window.app.isMobile) return half?[head.last]:[];
    const out=head.first.slice(0,half);
    if(out.length&&out.length<head.n) out.push(out.pop()+'…');
    return out;
  }

  draw(){
    const {term}=this.pane;
    if(!term) return;
    const v=this.look();
    this.it=v&&v.it;
    if(!v){ if(this.el) this.el.hidden=true; return }
    const cell=term._core?._renderService?.dimensions?.css?.cell?.height;
    if(!cell) return;
    this.el||=this._build();
    this.el.hidden=false;
    const {fontSize,fontFamily,theme}=term.options, {background,foreground}=theme||{};
    const key=[cell,fontSize,fontFamily,background,foreground,...v.lines].join('\n');
    if(key===this.shown) return;
    this.shown=key;
    Object.assign(this.el.style,{fontSize:fontSize+'px',fontFamily,lineHeight:cell+'px',backgroundColor:background,color:foreground});
    this.el.replaceChildren(...v.lines.map(text=>{
      const line=document.createElement('div');
      line.className='cmdpin-line';
      line.textContent=text;
      return line;
    }));
  }

  _build(){
    const el=document.createElement('div');
    el.className='cmdpin';
    el.setAttribute('role','button');
    el.setAttribute('aria-label',t('cmdmark.pin'));
    el.title=t('cmdmark.pin');
    el.addEventListener('mousedown',e=>{ e.preventDefault(); e.stopPropagation() });
    el.addEventListener('click',e=>{ e.stopPropagation(); this.jump() });
    this.pane.term.element.querySelector('.xterm-screen').appendChild(el);
    return el;
  }

  jump(){
    const it=this.it||this.look()?.it;
    if(!it) return;
    const {term,history}=this.pane;
    if(!it.top&&!it.at.isDisposed){ term.scrollToLine(it.at.line); this.marks._focus(it); return }
    term.scrollToLine(0);
    const m=this.marks.knownOf(it);
    if(m&&m.start) history.openAt(m.start.line);
  }
}
