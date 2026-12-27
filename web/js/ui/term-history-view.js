Object.assign(TermHistory.prototype,{
  _at(row){
    const b=this._buf(), top=this.topNo();
    let head=row;
    while(head>0&&b.getLine(head)&&b.getLine(head).isWrapped) head--;
    return {no:top<0?-1:top+termHistStarts(b,0,head),sub:row-head,up:b.baseY-row};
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
      const row=this._rowOf(k.sel.at);
      if(row>=0){ xt.select(k.sel.x,row,k.sel.len); if(xt.getSelection()!==k.sel.text) xt.clearSelection() }
    }
    if(k.view) xt.scrollToLine(Math.max(0,this._rowOf(k.view)));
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
