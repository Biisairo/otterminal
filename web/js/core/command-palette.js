const PALETTE_PREFIX={'>':'cmd','@':'agent','#':'chat',':':'line','%':'grep'};
const PALETTE_SECTIONS=['cmd','tab','agent','run','file','setting','chat'];
const PALETTE_SCOPE_SECTIONS={all:PALETTE_SECTIONS,cmd:['cmd'],agent:['agent'],chat:['chat']};
const PALETTE_IN_RE=/(^|\s)in:(\S+)/g;
const PALETTE_LINE_RE=/^(\d+)(?::(\d+))?$/;

function paletteParse(input){
  const s=String(input||'').replace(/^\s+/,'');
  const scope=PALETTE_PREFIX[s[0]]||'all';
  let text=(scope==='all'?s:s.slice(1)).trim();
  const f=[];
  if(scope==='grep') text=text.replace(PALETTE_IN_RE,(m,a,g)=>{ f.push(g); return a }).trim();
  return {scope,text,filter:f.join(',')};
}

function paletteLine(text){
  const m=String(text||'').match(PALETTE_LINE_RE);
  return m?{line:+m[1],col:m[2]?+m[2]:1}:null;
}

function paletteRank(items,text,max){
  if(!text) return {items:items.slice(0,max),more:Math.max(0,items.length-max)};
  const m=searchMatcher(text);
  if(!m) return null;
  const hit=[];
  items.forEach((it,i)=>{
    let r=m(it.name);
    if(r<0&&it.alt&&m(it.alt)>=0) r=2;
    if(r>=0) hit.push({it,i,r});
  });
  hit.sort((a,b)=>a.r-b.r||a.i-b.i);
  return {items:hit.slice(0,max).map(x=>x.it),more:Math.max(0,hit.length-max)};
}

class CommandPalette {
  constructor(app){
    this.app=app;
    this.el=null;
    this._rows=[];
    this._sel=-1;
    this._seq=0;
    this._release=null;
  }

  open(){
    if(!this.el) this._build();
    if(this._release) return;
    this.q.value='';
    this.el.classList.add('vis');
    this._release=DialogStack.open(this.box,{label:PALETTE_TITLE,focus:this.q});
    this.q.focus();
    this._run();
  }

  close(){
    if(!this._release) return;
    TIMERS.cancel(this._t);
    this._seq++;
    this.el.classList.remove('vis');
    const r=this._release;
    this._release=null;
    r();
  }

  _build(){
    const el=domEl('div','cpl');
    const box=domEl('div','cpl-box');
    const q=domEl('input','cpl-q');
    q.type='text'; q.spellcheck=false; q.autocomplete='off'; q.placeholder=PALETTE_PLACEHOLDER; q.setAttribute('aria-label',PALETTE_PLACEHOLDER);
    const list=domEl('div','cpl-list ui-scroll-sm');
    box.append(q,list);
    el.appendChild(box);
    document.body.appendChild(el);
    el.addEventListener('mousedown',e=>{ if(e.target===el) this.close() });
    q.addEventListener('input',()=>this._run());
    q.addEventListener('keydown',e=>this._key(e));
    list.addEventListener('click',e=>{
      const row=e.target.closest('.cpl-row');
      if(!row||row.classList.contains('off')) return;
      this._sel=+row.dataset.i;
      this._pick();
    });
    Object.assign(this,{el,box,q,list});
  }

  _key(e){
    e.stopPropagation();
    if(e.key==='Escape'){ e.preventDefault(); this.close(); return }
    if(e.key==='ArrowDown'){ e.preventDefault(); this._move(1); return }
    if(e.key==='ArrowUp'){ e.preventDefault(); this._move(-1); return }
    if(e.key==='Enter'){ e.preventDefault(); this._pick() }
  }

  _run(){
    TIMERS.cancel(this._t);
    const seq=++this._seq;
    const p=paletteParse(this.q.value);
    const groups=[];
    if(p.scope==='line') groups.push(this._lineGroup(p.text));
    const cap=p.scope==='all'?PALETTE_SECTION_MAX:Infinity;
    for(const sec of PALETTE_SCOPE_SECTIONS[p.scope]||[]){
      const g=this._localGroup(sec,p.text,cap);
      if(g) groups.push(g);
    }
    this._paint(groups);
    const remote=p.scope==='grep'?'grep':(p.scope==='all'&&p.text?'file':null);
    if(!remote) return;
    this._t=this.app.timers.after(ED_SEARCH_DEBOUNCE_MS,()=>this._remote(remote,p,seq,groups),{owner:'app',label:'palette-search'});
  }

  _localGroup(sec,text,cap){
    if(sec==='file') return null;
    const r=paletteRank(this._items(sec),text,cap);
    if(!r) return {sec,items:[],note:ED_FIND_BAD_RE};
    return r.items.length?{sec,items:r.items,more:r.more}:null;
  }

  _items(sec){
    if(sec==='cmd') return this._cmdItems();
    if(sec==='tab') return this._tabItems();
    if(sec==='agent') return this._agentItems();
    if(sec==='run') return this._runItems();
    if(sec==='setting') return this._settingItems();
    if(sec==='chat') return this._chatItems();
    return [];
  }

  _cmdItems(){
    const a=this.app,out=[];
    for(const action of Object.keys(SHORTCUT_LABELS)){
      if(action==='commandPalette') continue;
      const view=ED_VIEW_ACTIONS[action];
      if(!view&&!a.hasAction(action)) continue;
      const key=(typeof shortcuts==='object'&&shortcuts[action])||'';
      const off=view?!a.editor.search._edActiveEditor():(ED_APP_ACTIONS[action]?!a.editor.search._edKeyGate(action):false);
      out.push({name:SHORTCUT_LABELS[action],key:key?displayKey(key):'',off,run:()=>{
        if(view){ const v=a.editor.search._edActiveEditor(); if(v) v[view](); return }
        a.executeAction(action);
      }});
    }
    out.push({name:t('palette.resume_all'),run:()=>Screens.load('uiact').then(()=>sessionRun({all:true}))});
    return out;
  }

  _tabItems(){
    const a=this.app,out=[];
    for(const win of a.ws.windows||[]){
      out.push({name:win.name||'',detail:PALETTE_WIN[win.type]||PALETTE_WIN_TERM,run:()=>a.layout.switchWindow(win.id)});
      if(!win.layout) continue;
      for(const pane of panesOf(win.layout)) for(const tab of pane.tabs||[]){
        if(!tab) continue;
        out.push({name:tabName(tab,a.fgNames),detail:win.name||'',run:()=>{ a.layout.tabAdd._revealTab({win,pane,tab}); a.render() }});
      }
    }
    return out;
  }

  _agentItems(){
    const a=this.app,out=[];
    for(const toolId of a.agents._agentOrderSync()){
      const loc=a.tool.life.findToolLocation(toolId);
      if(!loc) continue;
      const info=a._activity&&a._activity.get(toolId);
      const st=info&&info.state;
      out.push({name:tabName(loc.tab,a.fgNames),detail:[loc.win&&loc.win.name,st&&AGENT_STATE_LABEL[st]].filter(Boolean).join(' · '),run:()=>a.attn.jumpToTool(toolId)});
    }
    return out;
  }

  _runItems(){
    const rp=this.app.runsPanel();
    return runsSplit(rp._runsList).open.map(rv=>({name:(rv.objective||'').trim()||runTabName(rv),detail:rv.short||'',alt:rv.id,run:()=>rp._runsOpen(rv)}));
  }

  _settingItems(){
    const out=[];
    for(const tab of document.querySelectorAll('#modal .mtab')){
      const pn=document.getElementById('panel-'+tab.dataset.tab);
      const name=(tab.textContent||'').trim();
      out.push({name,detail:tab.title||'',alt:(tab.title||'')+' '+(pn?pn.textContent:''),run:()=>this._openSetting(tab.dataset.tab,this._lastText)});
    }
    return out;
  }

  async _openSetting(tab,text){
    await this.app.settings._openSettings(tab);
    const input=document.getElementById('modal-search');
    if(!input||!text) return;
    input.value=text;
    input.dispatchEvent(new Event('input'));
  }

  _chatItems(){
    const c=this.app.chat;
    if(!c||!c._chatRooms) return [];
    const me=c._chatMe(),meId=me&&me.id;
    return c._chatRooms().map(r=>({name:chatRoomTitle(r,meId),run:()=>c._chatOpenRoom(r.id)}));
  }

  _lineGroup(text){
    const v=this._lineTarget();
    if(!v) return {sec:'line',items:[],note:PALETTE_NO_EDITOR};
    const at=paletteLine(text);
    if(!at) return {sec:'line',items:[],note:PALETTE_LINE_HINT};
    return {sec:'line',items:[{name:t('palette.line_go',{n:at.line}),run:()=>{ const e=v._findEngine&&v._findEngine(); if(e) e.goto(at.line,at.col) }}]};
  }

  _lineTarget(){
    const s=this.app.editor&&this.app.editor.search;
    return s?(s._edActiveEditor()||s._edActiveDiff()):null;
  }

  _root(){
    const a=this.app,aw=a.tool.life.aw();
    if(a.editor.isEditorWin(aw)) return a.editor.search._edSearchRoot()||null;
    if(a.git.isChatWin(aw)) return null;
    return a.cwd||null;
  }

  async _remote(kind,p,seq,groups){
    const root=this._root();
    const sec=kind==='grep'?'grep':'file';
    const after=groups.findIndex(g=>PALETTE_SECTIONS.indexOf(g.sec)>PALETTE_SECTIONS.indexOf('file'));
    const at=kind==='grep'||after<0?groups.length:after;
    const put=g=>{ if(seq!==this._seq) return; groups.splice(at,0,g); this._paint(groups) };
    if(!root){ if(kind==='grep') put({sec,items:[],note:PALETTE_NO_ROOT}); return }
    if(!p.text) return;
    const slash=p.text.match(/^\/(.+)\/$/);
    const s=slash?searchQuery(slash[1],{re:true}):searchQuery(p.text);
    if(s.error){ put({sec,items:[],note:ED_FIND_BAD_RE}); return }
    const url=(kind==='grep'?ED_GREP_API:ED_FIND_API)+'?root='+encodeURIComponent(root)+'&q='+encodeURIComponent(s.q)+
      searchParams(s,kind==='grep'?p.filter:'')+'&limit='+PALETTE_REMOTE_LIMIT;
    const r=await apiGet(url);
    if(seq!==this._seq) return;
    if(!r.ok||!r.data){ put({sec,items:[],note:ED_SEARCH_FAIL}); return }
    const list=(kind==='grep'?r.data.matches:r.data.files)||[];
    const items=list.slice(0,PALETTE_SECTION_MAX).map(it=>kind==='grep'
      ?{name:it.path+':'+it.line,detail:it.text,run:()=>this._openFile(pathJoin(root,it.path),{line:it.line,col:it.col})}
      :{name:it.name,detail:it.path,run:()=>this._openFile(pathJoin(root,it.path))});
    if(!items.length&&kind==='file') return;
    put({sec,items,more:r.data.truncated?true:Math.max(0,list.length-PALETTE_SECTION_MAX),note:items.length?'':ED_SEARCH_EMPTY});
  }

  _openFile(abs,at){
    const a=this.app;
    if(a.editor.edOn()){ a.editor.file.edOpenFile(abs,at); return }
    if(a.focused) a.layout.tabAdd.addTab(a.focused,TAB_TYPE_EDITOR,{name:pathBase(abs),filePath:abs});
  }

  _paint(groups){
    this._lastText=paletteParse(this.q.value).text;
    const frag=document.createDocumentFragment();
    this._rows=[];
    if(!this.q.value.trim()) frag.appendChild(domEl('div','cpl-help',PALETTE_HELP));
    for(const g of groups){
      frag.appendChild(domEl('div','cpl-sec',PALETTE_SECTION_LABEL[g.sec]||''));
      if(g.note) frag.appendChild(domEl('div','cpl-note',g.note));
      for(const it of g.items){
        const row=domEl('div','cpl-row'+(it.off?' off':''));
        row.dataset.sec=g.sec;
        row.dataset.i=String(this._rows.length);
        if(it.off) row.setAttribute('aria-disabled','true');
        row.appendChild(domEl('span','cpl-name',it.name));
        if(it.detail) row.appendChild(domEl('span','cpl-detail',it.detail));
        if(it.key) row.appendChild(domEl('span','cpl-key',it.key));
        frag.appendChild(row);
        this._rows.push(it);
      }
      if(g.more) frag.appendChild(domEl('div','cpl-more',g.more===true?PALETTE_MORE:t('palette.more_n',{n:g.more})));
    }
    if(!this._rows.length&&!groups.some(g=>g.note)) frag.appendChild(domEl('div','cpl-note',ED_SEARCH_EMPTY));
    this.list.replaceChildren(frag);
    this._sel=this._rows.findIndex(it=>!it.off);
    this._mark();
  }

  _move(d){
    const n=this._rows.length;
    if(!n) return;
    for(let k=1;k<=n;k++){
      const i=(this._sel+d*k+n*k)%n;
      if(!this._rows[i].off){ this._sel=i; break }
    }
    this._mark();
  }

  _mark(){
    const rows=this.list.querySelectorAll('.cpl-row');
    rows.forEach((r,i)=>r.classList.toggle('sel',i===this._sel));
    const cur=rows[this._sel];
    if(cur&&cur.scrollIntoView) cur.scrollIntoView({block:'nearest'});
  }

  _pick(){
    const it=this._rows[this._sel];
    if(!it||it.off) return;
    this.close();
    it.run();
  }
}
