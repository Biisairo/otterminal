class PaletteShell {
  constructor(){
    this._esc={close:()=>this.close()};
  }

  open(){
    if(DialogStack.active()) return false;
    if(!this.el) this._build();
    this.q.value='';
    this.list.textContent=t('core.screen_loading');
    this.el.classList.add('vis');
    EscapeStack.push(this._esc);
    this.release=DialogStack.open(this.box,{label:t('palette.title'),focus:this.q});
    this.q.focus();
    return true;
  }

  close(){
    const r=this.release;
    if(!r) return;
    this.release=null;
    if(this.view) this.view.stop();
    EscapeStack.remove(this._esc);
    this.el.classList.remove('vis');
    r();
  }

  _build(){
    const el=domEl('div','cpl'),box=domEl('div','cpl-box'),q=domEl('input','cpl-q'),list=domEl('div','cpl-list ui-scroll-sm');
    q.setAttribute('aria-label',q.placeholder=t('palette.placeholder'));
    box.append(q,list);
    el.appendChild(box);
    document.body.appendChild(el);
    el.addEventListener('mousedown',e=>{ if(e.target===el){ e.preventDefault(); this.close() } });
    q.addEventListener('keydown',e=>e.stopPropagation());
    Object.assign(this,{el,box,q,list});
  }
}

async function paletteOpen(app){
  if(app.isMobile) return;
  const sh=app.paletteShell||(app.paletteShell=new PaletteShell());
  if(!sh.open()) return;
  const ok=await Screens.load('palette').then(()=>true,()=>false);
  if(!ok){ sh.close(); Toast.show(t('palette.load_fail'),'err'); return }
  if(!sh.view) sh.view=new CommandPalette(app,sh);
  if(sh.release) sh.view.run();
}

function paletteBind(app){
  const b=document.getElementById('palette-btn');
  if(b) b.addEventListener('click',()=>paletteOpen(app));
}
