/**
 * GitCommit — 커밋을 막는 사유와 해소법(FR-GIT-88), 커밋 옵션 상자의 여닫기(FR-GIT-79 · FR-UQF-86).
 */
Object.assign(GitCommit.prototype, {
  // 차단 사유는 **무엇이 왜 막혔고 어떻게 푸는지**를 함께 보인다 (FR-GIT-88).
  // Fix 는 복사할 수 있다 — 옮겨 적게 하지 않는다.
  _paintBlocks(){
    const box=this.el.querySelector('.git-preflight');
    const blocks=this._blocks||[];
    box.classList.toggle('vis',!!blocks.length);
    const sig=blocks.map(b=>b&&b.code+':'+b.fix).join(',');
    if(box.dataset.sig===sig) return;
    box.dataset.sig=sig;
    box.innerHTML='';
    if(!blocks.length) return;
    const h=document.createElement('div');
    h.className='git-preflight-head'; h.textContent=GIT_PREFLIGHT_TITLE;
    box.appendChild(h);
    for(const b of blocks){
      const d=document.createElement('div');
      d.className='git-preflight-block'; d.dataset.code=(b&&b.code)||'';
      const r=document.createElement('div');
      r.className='git-preflight-reason'; r.textContent=(b&&b.reason)||'';
      const f=document.createElement('div'); f.className='git-preflight-fix';
      const lab=document.createElement('span');
      lab.className='git-preflight-fix-label'; lab.textContent=GIT_PREFLIGHT_FIX;
      const code=document.createElement('code');
      code.className='git-preflight-cmd'; code.textContent=(b&&b.fix)||'';
      const cp=UIKit.button({label:GIT_PREFLIGHT_COPY,title:GIT_TIP_PREFLIGHT_COPY,size:'sm',
        cls:'git-preflight-copy',onClick:()=>this.panel.poll.copyText(code.textContent)});
      if(b&&b.code===GIT_BLOCK_IDENTITY) d.appendChild(this._identityEl(b.fix||'',code,cp));
      f.appendChild(lab); f.appendChild(code); f.appendChild(cp);
      d.prepend(r); d.appendChild(f);
      box.appendChild(d);
    }
  },

  _identityEl(fix,code,copy){
    const box=document.createElement('div'); box.className='git-preflight-id';
    const keys=GIT_IDENTITY_KEYS.filter(k=>fix.includes(k)), vals={};
    const paint=()=>{
      code.textContent=fix.split(' && ').map(c=>{
        const v=vals[keys.find(k=>c.includes(k))];
        return v?c.replace(GIT_IDENTITY_BLANK,()=>gitShQuote(v)):c;
      }).join(' && ');
      copy.disabled=!keys.every(k=>vals[k]);
    };
    for(const k of keys){
      const i=document.createElement('input');
      i.type='text'; i.className='git-preflight-input'; i.dataset.key=k;
      i.placeholder=GIT_IDENTITY_PH[k]; i.setAttribute('aria-label',GIT_IDENTITY_PH[k]);
      i.addEventListener('input',()=>{vals[k]=i.value.trim(); paint()});
      box.appendChild(i);
    }
    paint();
    return box;
  },

  _menuClose(){
    this._menuOpen=false;
    if(this._menuOff) this._menuOff();
    this._menuOff=null;
  },

  _menuToggle(){
    if(this._menuOpen){this._menuClose();this._paint();return}
    const menu=this.el.querySelector('.git-commit-menu'), more=this.el.querySelector('.git-commit-more');
    const shut=()=>{this._menuClose();this._paint()};
    const out=e=>{ if(!menu.contains(e.target)&&!more.contains(e.target)) shut() };
    const esc={close:()=>{shut();more.focus()}};
    document.addEventListener('pointerdown',out,true);
    EscapeStack.push(esc);
    this._menuOff=()=>{document.removeEventListener('pointerdown',out,true);EscapeStack.remove(esc)};
    this._menuOpen=true;
    this._paint();
    const over=menu.parentElement.getBoundingClientRect().left+menu.offsetWidth+UIK_MENU_EDGE_PX-this.el.getBoundingClientRect().right;
    menu.style.left=Math.min(0,-over)+'px';
  },
});
