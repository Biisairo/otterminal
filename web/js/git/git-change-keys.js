/**
 * GitChangeKeys — Git 패널 Changes 목록의 키보드 (FR-UQF-85). 목록은 Tab 한 자리이고 ↑↓ 로 행을 옮긴다.
 * 행의 단추는 → 로 들어가고 ← 로 나온다. 다시 그린 행에 포커스를 돌려놓는 일도 여기 있다.
 */
class GitChangeKeys extends GitPart {
  wire(files){
    files.addEventListener('keydown',e=>this._onKey(e));
    this.own(UIKit.roving(files,{items:()=>this._rows(files),activate:row=>row.click()}));
  }

  dress(row,label){
    row.tabIndex=-1;
    row.setAttribute('role','group');
    row.setAttribute('aria-label',label);
    for(const b of row.querySelectorAll('.git-file-act')) b.tabIndex=-1;
  }

  hold(files){
    const rows=this._rows(files), ae=document.activeElement, at=rows.findIndex(r=>r.contains(ae));
    const act=at<0?'':ae.dataset.act;
    const near=at<0?[]:[...rows.slice(at),...rows.slice(0,at).reverse()].map(r=>this._rowKey(r));
    return ()=>{
      const now=this._rows(files);
      if(!now.length) return;
      if(near.length&&!files.contains(document.activeElement)){
        const byKey=new Map(now.map(r=>[this._rowKey(r),r])), key=near.find(k=>byKey.has(k));
        const to=byKey.get(key)||now[0];
        const btn=act&&key===near[0]?this._acts(to).find(b=>b.dataset.act===act):null;
        (btn||to).focus({preventScroll:true});
      }
      UIKit.rove(now,now.find(r=>r.contains(document.activeElement))||now.find(r=>r.classList.contains('cur'))
        ||now.find(r=>r.classList.contains('git-file')));
    };
  }

  _rows(files){
    return Array.from(files.querySelectorAll('.git-group-head,.git-file,.git-dir')).filter(r=>r.getClientRects().length);
  }

  _rowKey(row){ return [row.closest('.git-group').dataset.group,row.dataset.dir||'',row.dataset.path||''].join(RPT_SEP) }

  _acts(row){ return Array.from(row.querySelectorAll('.git-file-act:not(:disabled)')) }

  _onKey(e){
    if(e.altKey||e.ctrlKey||e.metaKey) return;
    if(e.target.closest('button')&&(e.key==='Enter'||e.key===' ')){e.stopImmediatePropagation();return}
    const row=e.target.closest('.git-file,.git-dir');
    if(!row) return;
    const acts=this._acts(row), i=acts.indexOf(e.target);
    const dir=row.classList.contains('git-dir'), collapsed=row.classList.contains('collapsed');
    if(e.key==='ArrowRight'){
      if(i<0&&collapsed) row.click(); else (acts[i+1]||e.target).focus();
    }else if(e.key==='ArrowLeft'){
      if(i>=0) (acts[i-1]||row).focus(); else if(dir&&!collapsed) row.click();
    }else if(e.key===' '&&!dir){
      row.dispatchEvent(new MouseEvent('click',{bubbles:true,metaKey:true}));
    }else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}
