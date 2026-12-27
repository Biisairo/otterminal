const FONT_SUGGEST_MONO=['SF Mono','Menlo','Consolas','Cascadia Code','Cascadia Mono','JetBrains Mono','Fira Code',
  'D2Coding','Source Code Pro','Ubuntu Mono','DejaVu Sans Mono','Noto Sans Mono','Liberation Mono'];
const FONT_SUGGEST_SANS=['Pretendard','Apple SD Gothic Neo','Noto Sans KR','Malgun Gothic','Nanum Gothic','Segoe UI','Helvetica Neue',
  'Inter','Roboto','Arial'];
const FONT_SUGGEST=[...FONT_SUGGEST_MONO,...FONT_SUGGEST_SANS];
const FONT_MEASURE_PX=16;
const FONT_MONO_PROBE=['iiiiiiiiii','WWWWWWWWWW'];
const FONT_MONO_TOLERANCE_PX=0.5;
const FONT_INSTALL_PROBE='mmmmmmmmmmlli0OWwg';
const FONT_FALLBACKS=['monospace','sans-serif'];

function fontFamiliesFrom(fonts){
  const set=new Set();
  for(const f of fonts||[]) if(f&&typeof f.family==='string'&&f.family) set.add(f.family);
  return [...set].sort((a,b)=>a.localeCompare(b));
}

function fontFilter(list,q){
  const s=String(q||'').trim().toLowerCase();
  return s?list.filter(n=>n.toLowerCase().includes(s)):list.slice();
}

function fontIsMono(measure,name){
  const fam='"'+name+'",sans-serif';
  return Math.abs(measure(FONT_MONO_PROBE[0],fam)-measure(FONT_MONO_PROBE[1],fam))<=FONT_MONO_TOLERANCE_PX;
}

function fontInstalled(measure,name){
  return FONT_FALLBACKS.some(fb=>measure(FONT_INSTALL_PROBE,'"'+name+'",'+fb)!==measure(FONT_INSTALL_PROBE,fb));
}

function fontMeasurer(){
  const ctx=document.createElement('canvas').getContext('2d');
  return (text,fam)=>{
    ctx.font=FONT_MEASURE_PX+'px '+fam;
    return ctx.measureText(text).width;
  };
}

let fontListCache=null;

function fontLoadList(){
  if(fontListCache) return fontListCache;
  const sys=typeof window.queryLocalFonts==='function'
    ?Promise.resolve().then(()=>window.queryLocalFonts()).then(fontFamiliesFrom,()=>[])
    :Promise.resolve([]);
  fontListCache=sys.then(names=>{
    if(names.length) return names;
    const m=fontMeasurer();
    return fontFamiliesFrom(FONT_SUGGEST.map(family=>({family}))).filter(n=>fontInstalled(m,n));
  });
  return fontListCache;
}

class FontRow {
  constructor(decl){
    this.decl=decl;
    this.app=null;
    this.el=null;
    this.pop=null;
    this.names=[];
    this.shown=[];
    this.sel=-1;
    this.filtering=false;
    this.bad=false;
    this.measure=null;
  }

  bind(section){
    const d=this.decl;
    this.app=section.app;
    this.el=document.getElementById(d.id);
    if(!this.el) return this;
    this.btn=document.getElementById(d.id+'-list');
    this.preview=document.getElementById(d.id+'-preview');
    this.missing=document.getElementById(d.id+'-missing');
    if(this.missing) this.missing.setAttribute('role','status');
    this.std=settingsStdMount(section,this,this.el);
    const el=this.el;
    section.listen(el,'input',()=>{
      this.filtering=true;
      this._commit();
      if(this.pop) this._renderList();
    });
    section.listen(el,'blur',()=>{
      el.classList.remove('fnt-bad');
      el.value=this.value();
      this._paintAux();
      this.app.settings.apply._saveSettingsNow(d.id);
    });
    section.listen(el,'keydown',e=>this._onKey(e));
    if(this.btn){
      section.listen(this.btn,'click',()=>this.toggle());
      section.listen(this.btn,'keydown',e=>this._onKey(e));
    }
    section.listen(document,'mousedown',e=>{
      if(this.pop&&!this.pop.contains(e.target)&&e.target!==this.btn&&e.target!==el) this.close();
    });
    section.listen(window,'resize',()=>this.close());
    for(const ev of ['wheel','touchmove']) section.listen(document,ev,e=>{ if(this.pop&&!this.pop.contains(e.target)) this.close() },true);
    return this;
  }

  value(){
    return SETTINGS_ACCESS[this.decl.key].get.call(this.app)||'';
  }

  paint(){
    if(!this.el) return;
    if(this.el!==document.activeElement){
      this.el.value=this.value();
      this.bad=false;
    }
    this._paintAux();
    settingsStdPaint(this);
  }

  _commit(){
    const v=this.el.value;
    const ok=!v.trim()||fontFamilyValid(v);
    this.el.classList.toggle('fnt-bad',!ok);
    this.bad=!ok;
    if(!ok) return this._paintAux();
    SETTINGS_ACCESS[this.decl.key].set.call(this.app,v);
    this._paintAux();
    settingsStdPaint(this);
    this.app.settings.apply._saveSettingsSoon(this.decl.id);
  }

  _paintAux(){
    if(this.preview){
      this.preview.style.fontFamily=this.decl.mono?'var(--mono)':'var(--sans)';
      this.preview.style.fontSize=(this.decl.mono?termFontSizeNow():uiFontSizeNow())+'px';
    }
    if(this.missing){
      const name=this.value();
      if(name&&!this.measure) this.measure=fontMeasurer();
      this.missing.textContent=t(this.bad?'font.bad_name':'html.font_missing');
      this.missing.hidden=!this.bad&&(!name||fontInstalled(this.measure,name));
    }
  }

  toggle(){
    if(this.pop) return this.close();
    fontLoadList().then(names=>{
      this.names=names;
      this.filtering=false;
      this._open();
    });
  }

  _open(){
    if(this.pop||!this.el.isConnected) return;
    if(!this.measure) this.measure=fontMeasurer();
    const pop=document.createElement('div');
    pop.className='fnt-pop ui-scroll-sm';
    pop.id=this.decl.id+'-pop';
    pop.setAttribute('role','listbox');
    const r=this.el.getBoundingClientRect();
    pop.style.left=r.left+'px';
    pop.style.top=r.bottom+'px';
    pop.style.minWidth=r.width+'px';
    pop.addEventListener('mousedown',e=>e.preventDefault());
    pop.addEventListener('click',e=>{
      const it=e.target.closest('.fnt-item');
      if(it) this._pick(it.dataset.name);
    });
    document.body.appendChild(pop);
    this.pop=pop;
    this._renderList();
  }

  close(){
    if(!this.pop) return;
    this.pop.remove();
    this.pop=null;
    this.sel=-1;
  }

  _renderList(){
    const pop=this.pop;
    const now=this.value().toLowerCase();
    this.shown=fontFilter(this.names,this.filtering?this.el.value:'');
    this.sel=this.filtering?-1:this.shown.findIndex(n=>n.toLowerCase()===now);
    if(!this.shown.length){
      const empty=document.createElement('div');
      empty.className='fnt-empty';
      empty.textContent=t('font.list_empty');
      pop.replaceChildren(empty);
      return;
    }
    const fb=this.decl.mono?'monospace':'sans-serif';
    pop.replaceChildren(...this.shown.map((name,i)=>{
      const it=document.createElement('div');
      it.className='fnt-item';
      it.setAttribute('role','option');
      it.setAttribute('aria-selected',String(name.toLowerCase()===now));
      it.classList.toggle('fnt-sel',i===this.sel);
      it.dataset.name=name;
      const nm=document.createElement('span');
      nm.className='fnt-name';
      nm.textContent=name;
      nm.style.fontFamily='"'+name+'",'+fb;
      it.appendChild(nm);
      if(fontIsMono(this.measure,name)){
        const b=document.createElement('span');
        b.className='fnt-mono';
        b.textContent=t('font.mono');
        it.appendChild(b);
      }
      return it;
    }));
    if(this.sel>=0) pop.children[this.sel].scrollIntoView({block:'nearest'});
  }

  _pick(name){
    this.el.value=name;
    this._commit();
    this.close();
    this.app.settings.apply._saveSettingsNow(this.decl.id);
  }

  _onKey(e){
    if(!this.pop) return;
    const items=this.pop.querySelectorAll('.fnt-item');
    if(e.key==='Escape'){
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }else if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      if(!items.length) return;
      const down=e.key==='ArrowDown';
      this.sel=this.sel<0?(down?0:items.length-1):(this.sel+(down?1:-1)+items.length)%items.length;
      items.forEach((it,i)=>it.classList.toggle('fnt-sel',i===this.sel));
      items[this.sel].scrollIntoView({block:'nearest'});
    }else if(e.key==='Enter'&&this.sel>=0&&items[this.sel]){
      e.preventDefault();
      this._pick(items[this.sel].dataset.name);
    }
  }
}
