class Tooltip {
  static _app=null;
  static _el=null;
  static _tip=null;
  static _title=null;
  static _aria=false;
  static _wait=null;
  static _timer=null;
  static _navKey=false;
  static _quiet=false;

  static install(app){
    if(Tooltip._app) return;
    Tooltip._app=app;
    const hide=()=>Tooltip.hide();
    document.addEventListener('pointerover',e=>Tooltip._over(e),true);
    document.addEventListener('pointerout',e=>Tooltip._out(e),true);
    document.addEventListener('focusin',e=>Tooltip._focus(e),true);
    document.addEventListener('keydown',e=>{Tooltip._navKey=TOOLTIP_NAV_KEYS.includes(e.key);hide()},true);
    document.addEventListener('pointerdown',()=>{Tooltip._navKey=false;Tooltip._quiet=true;hide()},true);
    for(const type of ['focusout','wheel']) document.addEventListener(type,hide,true);
    window.addEventListener('scroll',hide,true);
  }

  static _off(){ return !Tooltip._app||!!Tooltip._app.isMobile }

  static _over(e){
    if(Tooltip._off()||Tooltip._quiet||e.pointerType==='touch') return;
    const tg=e.target;
    if(!(tg instanceof Element)) return;
    if(Tooltip._el&&Tooltip._el.contains(tg)) return;
    const el=tg.closest('[title]');
    if(el&&el===Tooltip._wait) return;
    Tooltip.hide();
    if(!el||!el.getAttribute('title')) return;
    Tooltip._wait=el;
    Tooltip._timer=TIMERS.after(TOOLTIP_DELAY_MS,()=>{
      Tooltip._timer=null;Tooltip._wait=null;
      if(el.isConnected&&el.matches(':hover')) Tooltip.show(el);
    },{owner:'tooltip',label:'tooltip-delay'});
  }

  static _out(e){
    if(Tooltip._quiet){
      const host=e.target instanceof Element?(e.target.closest('[title]')||e.target):null;
      const to=e.relatedTarget;
      if(!(host&&to instanceof Node&&host.contains(to))) Tooltip._quiet=false;
    }
    const cur=Tooltip._el||Tooltip._wait;
    if(!cur) return;
    const to=e.relatedTarget;
    if(to instanceof Node&&cur.contains(to)) return;
    Tooltip.hide();
  }

  static _focus(e){
    if(Tooltip._off()||!Tooltip._navKey) return;
    Tooltip._navKey=false;
    const el=e.target;
    if(!(el instanceof Element)||!el.getAttribute('title')||!el.matches(':focus-visible')) return;
    Tooltip.hide();
    Tooltip.show(el);
  }

  static _text(el){
    const s=el.getAttribute('title')||'';
    const act=el.dataset?el.dataset.i18nShortcut:'';
    const k=act&&typeof shortcuts==='object'&&shortcuts[act]?displayKey(shortcuts[act]):'';
    return k&&!s.includes(k)?s+' ('+k+')':s;
  }

  static show(el){
    const text=Tooltip._text(el);
    if(!text) return;
    const tip=document.createElement('div');
    tip.className='ui-tip';
    tip.setAttribute('role','tooltip');
    tip.textContent=text;
    document.body.appendChild(tip);
    Tooltip._el=el;Tooltip._tip=tip;Tooltip._title=el.getAttribute('title');
    el.removeAttribute('title');
    Tooltip._aria=!el.hasAttribute('aria-label')&&!el.hasAttribute('aria-labelledby')&&!((el.innerText===undefined?el.textContent:el.innerText)||'').trim();
    if(Tooltip._aria) el.setAttribute('aria-label',Tooltip._title);
    Tooltip._place(el,tip);
  }

  static _place(el,tip){
    const r=el.getBoundingClientRect(),w=tip.offsetWidth,h=tip.offsetHeight;
    let y=r.bottom+TOOLTIP_GAP_PX;
    if(y+h>innerHeight-TOOLTIP_EDGE_PX) y=r.top-TOOLTIP_GAP_PX-h;
    const x=Math.min(Math.max(TOOLTIP_EDGE_PX,r.left+r.width/2-w/2),innerWidth-w-TOOLTIP_EDGE_PX);
    tip.style.left=Math.max(TOOLTIP_EDGE_PX,x)+'px';
    tip.style.top=Math.max(TOOLTIP_EDGE_PX,y)+'px';
  }

  static hide(){
    if(Tooltip._timer){TIMERS.cancel(Tooltip._timer);Tooltip._timer=null}
    Tooltip._wait=null;
    const el=Tooltip._el;
    if(!el) return;
    if(el.getAttribute('title')==null&&Tooltip._title!=null) el.setAttribute('title',Tooltip._title);
    if(Tooltip._aria) el.removeAttribute('aria-label');
    Tooltip._tip.remove();
    Tooltip._el=null;Tooltip._tip=null;Tooltip._title=null;Tooltip._aria=false;
  }
}
