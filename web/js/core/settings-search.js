const SETTINGS_ITEM_SEL='.ds-row,.set-row,.sbs-row';
const SETTINGS_ITEM_STOP='.ds-row,.set-row,.sbs-row,.ds-sec,.ds-sep';
const SETTINGS_SEARCH_HL='sts';

function settingsTextNodes(root){
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>
    n.parentElement&&n.parentElement.closest('option,select,script,style,.std')
      ?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const out=[];
  for(let n=w.nextNode();n;n=w.nextNode()) out.push(n);
  return out;
}

function settingsItemGroups(panel){
  const out=[];
  for(const row of panel.querySelectorAll(SETTINGS_ITEM_SEL)){
    const els=[row];
    for(let x=row.nextElementSibling;x&&!x.matches(SETTINGS_ITEM_STOP);x=x.nextElementSibling) els.push(x);
    const text=els.flatMap(settingsTextNodes).map(n=>n.nodeValue).join(' ').toLowerCase();
    out.push({els,text});
  }
  return out;
}

function settingsQueries(q){
  const out=[q];
  for(const group of t('settings.search_alias').split('|')){
    const words=group.split(',');
    const own=words.filter(w=>q.includes(w)).sort((a,b)=>b.length-a.length)[0];
    if(own) out.push(...words.filter(w=>w!==own).map(w=>q.replace(own,w)));
  }
  return out;
}

class SettingsSearch {
  constructor(app,view){
    this.app=app;
    this.view=view;
    this.box=view.box;
    this.input=this.box.querySelector('#modal-search');
    this.empty=null;
    this._asked=new Set();
    this._waiting=new Set();
  }

  init(){
    if(!this.input) return this;
    this.empty=document.createElement('div');
    this.empty.className='ui-empty sts-empty';
    this.empty.hidden=true;
    this.empty.textContent=t('settings.search_empty');
    this.box.querySelector('.modal-body').prepend(this.empty);
    this.input.addEventListener('input',()=>this.apply());
    for(const tab of this.view.tabs()) tab.addEventListener('click',()=>{ if(this.input.value) this.reset() });
    return this;
  }

  reset(){
    if(!this.input) return;
    this.input.value='';
    this.apply();
  }

  apply(){
    const q=this.input.value.trim().toLowerCase();
    this._clear();
    if(!q){ this._asked.clear(); this.view.showPanel(this.view.current()); return }
    this.box.dataset.search='1';
    const qs=settingsQueries(q);
    const has=text=>qs.some(x=>text.includes(x));
    const ranges=[];
    let hits=0;
    for(const tab of this.view.tabs().filter(x=>!x.hidden)){
      const pn=document.getElementById('panel-'+tab.dataset.tab);
      if(!pn) continue;
      const name=(tab.textContent||'').trim();
      const whole=has((name+' '+(tab.title||'')).toLowerCase());
      const hit=whole?[]:settingsItemGroups(pn).filter(g=>has(g.text));
      pn.hidden=!whole&&!hit.length;
      if(pn.hidden) continue;
      hits++;
      this._read(tab.dataset.tab);
      const waiting=this._waiting.has(tab.dataset.tab);
      pn.classList.toggle('sts-wait',waiting);
      const head=this._head(pn,waiting?t('settings.search_reading',{name}):name);
      if(!whole) this._narrow(pn,hit);
      for(const el of [head,...hit.flatMap(g=>g.els)]) for(const x of qs) ranges.push(...this._ranges(el,x));
    }
    this.empty.hidden=!!hits;
    if(window.CSS&&CSS.highlights) CSS.highlights.set(SETTINGS_SEARCH_HL,new Highlight(...ranges));
  }

  _read(tab){
    if(this._asked.has(tab)) return;
    this._asked.add(tab);
    if(tab===this.view.current()) return;
    const reading=this.app.settings.onTab(tab);
    if(!reading||typeof reading.then!=='function') return;
    this._waiting.add(tab);
    const done=()=>{ this._waiting.delete(tab); if(this.input.value.trim()) this.apply() };
    reading.then(done,done);
  }

  _clear(){
    delete this.box.dataset.search;
    for(const el of this.box.querySelectorAll('.sts-wait')) el.classList.remove('sts-wait');
    for(const el of this.box.querySelectorAll('.sts-miss')) el.classList.remove('sts-miss');
    if(this.empty) this.empty.hidden=true;
    if(window.CSS&&CSS.highlights) CSS.highlights.delete(SETTINGS_SEARCH_HL);
  }

  _head(pn,name){
    let h=pn.querySelector(':scope>.sts-head');
    if(!h){
      h=document.createElement('div');
      h.className='sts-head';
      pn.prepend(h);
    }
    h.textContent=name;
    return h;
  }

  _narrow(pn,hit){
    const own=new Set(hit.flatMap(g=>g.els));
    const path=new Set([pn]);
    for(const el of own) for(let x=el.parentElement;x&&x!==pn;x=x.parentElement) path.add(x);
    for(const x of path) for(const c of x.children){
      if(!own.has(c)&&!path.has(c)&&!c.classList.contains('sts-head')) c.classList.add('sts-miss');
    }
  }

  _ranges(el,q){
    const out=[];
    for(const n of settingsTextNodes(el)){
      const s=n.nodeValue.toLowerCase();
      for(let i=s.indexOf(q);i>=0;i=s.indexOf(q,i+q.length)){
        const r=new Range();
        r.setStart(n,i);
        r.setEnd(n,i+q.length);
        out.push(r);
      }
    }
    return out;
  }
}
