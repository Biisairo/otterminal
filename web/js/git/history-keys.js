Object.assign(GitHistory.prototype, {
  _wireKeys(list){
    list.tabIndex=-1;
    list.addEventListener('focusin',e=>{
      if(!e.target.classList.contains('git-hist-row')) return;
      this._cur=e.target.dataset.oid||'';
      this._rove(false);
    });
    list.addEventListener('keydown',e=>this._onListKey(e));
  },

  _dressRow(row,label){
    row.tabIndex=-1;
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
  },

  _rows(){return [...this._list.querySelectorAll('.git-hist-row')]},

  _holdsFocus(){
    const ae=document.activeElement;
    return ae===this._list||(this._list.contains(ae)&&ae.classList.contains('git-hist-row'));
  },

  _curRow(){return this._rows().find(r=>(r.dataset.oid||'')===this._cur)},

  _rove(held){
    const rows=this._rows(), cur=this._curRow();
    for(const r of rows) r.tabIndex=r===(cur||rows[0])?0:-1;
    if(held) (cur||this._list).focus({preventScroll:true});
  },

  _onListKey(e){
    if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!this._holdsFocus()) return;
    const items=this._items(), end=items.length-1;
    if(end<0) return;
    const at=Math.max(0,items.findIndex(it=>(it.unc?'':this._view[it.i].oid)===this._cur));
    const to={ArrowDown:Math.min(end,at+1),ArrowUp:Math.max(0,at-1),Home:0,End:end,Enter:at,' ':at}[e.key];
    if(to===undefined) return;
    e.preventDefault();
    this._moveTo(items,to);
    if(e.key==='Enter'||e.key===' ') this._curRow()?.click();
  },

  _moveTo(items,i){
    const list=this._list, rowH=this._rowH(), exp=this._expIndex(items);
    this._cur=items[i].unc?'':this._view[items[i].i].oid;
    const top=i*rowH+(exp>=0&&i>exp?GIT_HIST_DETAIL_H:0);
    if(top<list.scrollTop) list.scrollTop=top;
    else if(top+rowH>list.scrollTop+list.clientHeight) list.scrollTop=top+rowH-list.clientHeight;
    this._paintRows();
    this._rove(true);
  },

  _paintEmpty(el){
    const on=GIT_HIST_FILTERS.filter(f=>this._filters[f.key]).map(f=>f.label+' '+this._filters[f.key]);
    if(this._reflog) on.push(GIT_HIST_REFLOG);
    const filtered=!this._initial&&on.length>0;
    el.textContent=this._initial?GIT_HIST_NO_COMMITS
      :filtered?t('git.hist_empty_filtered',{filters:on.join(' · ')}):GIT_HIST_EMPTY;
    if(!filtered) return;
    el.appendChild(UIKit.button({label:t('git.act.hist_clear'),size:'sm',cls:'git-hist-clear',onClick:()=>{
      this._filters={}; this._reflog=false;
      this._reload();
    }}));
  },
});
