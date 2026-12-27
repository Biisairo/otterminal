/**
 * GitChangeKeys — Git 패널 Changes 목록의 키보드 (FR-UQF-85). 목록은 Tab 한 자리이고 ↑↓ 로 행을 옮긴다.
 * 행의 단추는 → 로 들어가고 ← 로 나온다. 다시 그린 행에 포커스를 돌려놓는 일도 여기 있다.
 */
class GitChangeKeys extends GitPart {
  wire(files){
    files.addEventListener('keydown',e=>this._onKey(e));
    this.own(UIKit.roving(files,{items:()=>this._rows(files),activate:row=>row.click()}));
  }

  dress(row,spec){
    row.tabIndex=-1;
    row.setAttribute('role','treeitem');
    row.setAttribute('aria-level',String((spec.depth||0)+1));
    row.setAttribute('aria-label',spec.label);
    if(spec.selected!==undefined) row.setAttribute('aria-selected',String(spec.selected));
    if(spec.expanded!==undefined) row.setAttribute('aria-expanded',String(spec.expanded));
    for(const b of row.querySelectorAll('.git-file-act')) b.tabIndex=-1;
  }

  hold(files){
    const rows=this._rows(files), ae=document.activeElement, at=rows.findIndex(r=>r.contains(ae));
    const key=at<0?'':this._rowKey(rows[at]), act=at<0?'':ae.dataset.act;
    return ()=>{
      for(const g of files.querySelectorAll('.git-group')) this._dressGroup(g);
      const now=this._rows(files);
      if(!now.length) return;
      const back=key?now.find(r=>this._rowKey(r)===key):null;
      if(key&&!files.contains(document.activeElement)){
        const btn=back&&act?this._acts(back).find(b=>b.dataset.act===act):null;
        (btn||back||now[Math.min(at,now.length-1)]).focus({preventScroll:true});
      }
      UIKit.rove(now,now.find(r=>r.contains(document.activeElement))||now.find(r=>r.classList.contains('cur')));
    };
  }

  _dressGroup(g){
    const box=g.querySelector('.git-group-rows');
    if(!box.children.length){box.removeAttribute('role');return}
    box.setAttribute('role','tree');
    box.setAttribute('aria-multiselectable','true');
    box.setAttribute('aria-label',g.querySelector('.git-group-name').textContent);
  }

  _rows(files){ return Array.from(files.querySelectorAll('.git-file,.git-dir')) }

  _rowKey(row){ return row.closest('.git-group').dataset.group+RPT_SEP+row.dataset[RPT_KEY] }

  _acts(row){ return Array.from(row.querySelectorAll('.git-file-act:not(:disabled)')) }

  _onKey(e){
    if(e.altKey||e.ctrlKey||e.metaKey) return;
    const row=e.target.closest('.git-file,.git-dir');
    if(!row) return;
    const acts=this._acts(row), i=acts.indexOf(e.target);
    if(i>=0&&(e.key==='Enter'||e.key===' ')){e.stopImmediatePropagation();return}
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
