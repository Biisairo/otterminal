const PALETTE_PREFIX={'>':'cmd','@':'agent','#':'chat',':':'line','%':'grep'};
const PALETTE_SECTIONS=['cmd','tab','agent','file','setting','chat'];
const PALETTE_SCOPE_SECTIONS={all:PALETTE_SECTIONS,cmd:['cmd'],agent:['agent'],chat:['chat']};
const PALETTE_IN_RE=/(^|\s)in:(\S+)/g;
const PALETTE_SECTION_PREFIX=Object.fromEntries(Object.entries(PALETTE_PREFIX).map(([ch,sec])=>[sec,ch]));

function paletteParse(input){
  const s=String(input||'').replace(/^\s+/,'');
  const scope=PALETTE_PREFIX[s[0]]||'all';
  let text=(scope==='all'?s:s.slice(1)).trim();
  const f=[];
  if(scope==='grep') text=text.replace(PALETTE_IN_RE,(m,a,g)=>{ f.push(g); return a }).trim();
  return {scope,text,filter:f.join(',')};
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
  constructor(app,shell){
    this.app=app;
    this.shell=shell;
    this._rows=[];
    this._sel=-1;
    this._seq=0;
    if(shell) this._wire(shell);
  }

  _wire({box,q,list}){
    q.type='text'; q.spellcheck=false; q.autocomplete='off';
    list.id=PALETTE_LIST_ID;
    this.live=domEl('div','sr-only');
    for(const [node,attrs] of [
      [q,{role:'combobox','aria-expanded':'true','aria-controls':PALETTE_LIST_ID,'aria-autocomplete':'list'}],
      [list,{role:'listbox','aria-label':t('palette.title')}],
      [this.live,{role:'status','aria-live':'polite'}],
    ]) for(const k of Object.keys(attrs)) node.setAttribute(k,attrs[k]);
    box.appendChild(this.live);
    q.addEventListener('input',()=>this.run());
    q.addEventListener('keydown',e=>this._key(e));
    list.addEventListener('click',e=>this._click(e));
  }

  stop(){
    TIMERS.cancel(this._t);
    this._seq++;
  }

  _click(e){
    const row=e.target.closest('.cpl-row');
    if(!row||row.classList.contains('off')) return;
    this._sel=+row.dataset.i;
    this._pick();
  }

  _key(e){
    if(e.key==='ArrowDown'){ e.preventDefault(); this._move(1); return }
    if(e.key==='ArrowUp'){ e.preventDefault(); this._move(-1); return }
    if(e.key==='Enter'){ e.preventDefault(); this._pick() }
  }

  run(){
    this.stop();
    const seq=this._seq;
    const p=paletteParse(this.shell.q.value);
    if(p.scope!=='line'&&p.text&&!searchMatcher(p.text)){ this._paint([],ED_FIND_BAD_RE); return }
    const groups=[];
    if(p.scope==='line') groups.push(this._lineGroup(p.text));
    const cap=p.scope==='all'?PALETTE_SECTION_MAX:Infinity;
    for(const sec of PALETTE_SCOPE_SECTIONS[p.scope]||[]){
      const g=this._localGroup(sec,p.text,cap);
      if(g) groups.push(g);
    }
    const remote=p.scope==='grep'?'grep':(p.scope==='all'?'file':null);
    const wait=!!remote&&!!p.text&&!!this._root();
    this._paint(groups,wait?PALETTE_SEARCHING:(p.text?ED_SEARCH_EMPTY:PALETTE_EMPTY_NOTE[p.scope]));
    if(!remote||!p.text) return;
    this._t=this.app.timers.after(ED_SEARCH_DEBOUNCE_MS,()=>this._remote(remote,p,seq,groups),{owner:'app',label:'palette-search'});
  }

  _localGroup(sec,text,cap){
    if(sec==='file') return null;
    const r=paletteRank(this._items(sec),text,cap);
    return r&&r.items.length?{sec,items:r.items,more:r.more}:null;
  }

  _items(sec){
    if(sec==='cmd') return this._cmdItems();
    if(sec==='tab') return this._tabItems();
    if(sec==='agent') return this._agentItems();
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
    const known=a.agents._agentOrderSync();
    const called=a.attn.next.order().filter(id=>known.includes(id));
    for(const toolId of new Set([...called,...known])){
      const loc=a.tool.life.findToolLocation(toolId);
      if(!loc) continue;
      const info=a._activity&&a._activity.get(toolId);
      const st=agentStateOf(info);
      out.push({name:tabName(loc.tab,a.fgNames),detail:[loc.win&&loc.win.name,st&&AGENT_STATE_LABEL[st]].filter(Boolean).join(' · '),run:()=>a.attn.jumpToTool(toolId)});
    }
    return out;
  }

  _settingItems(){
    const out=[];
    for(const tab of document.querySelectorAll('#modal .mtab:not([hidden])')){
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
    const eng=v._findEngine&&v._findEngine();
    if(!eng) return {sec:'line',items:[],note:PALETTE_NO_EDITOR};
    const at=edGotoParse(text,eng.lineCount());
    if(!at) return {sec:'line',items:[],note:PALETTE_LINE_HINT};
    return {sec:'line',items:[{name:t('palette.line_go',{n:at.line}),run:()=>eng.goto(at.line,at.col)}]};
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
    const slash=p.text.match(/^\/(.+)\/$/);
    const s=slash?searchQuery(slash[1],{re:true}):searchQuery(p.text);
    const url=(kind==='grep'?ED_GREP_API:ED_FIND_API)+'?root='+encodeURIComponent(root)+'&q='+encodeURIComponent(s.q)+
      searchParams(s,kind==='grep'?p.filter:'')+'&limit='+PALETTE_REMOTE_LIMIT;
    const r=await apiGet(url);
    if(seq!==this._seq) return;
    if(!r.ok||!r.data){ put({sec,items:[],note:ED_SEARCH_FAIL}); return }
    const list=(kind==='grep'?r.data.matches:r.data.files)||[];
    const items=list.slice(0,PALETTE_SECTION_MAX).map(it=>kind==='grep'
      ?{name:it.path+':'+it.line,detail:it.text,run:()=>this._openFile(pathJoin(root,it.path),{line:it.line,col:it.col})}
      :{name:it.name,detail:it.path,run:()=>this._openFile(pathJoin(root,it.path))});
    if(!items.length&&kind==='file'){ this._paint(groups); return }
    put({sec,items,more:r.data.truncated?true:Math.max(0,list.length-PALETTE_SECTION_MAX),note:items.length?'':ED_SEARCH_EMPTY});
  }

  _openFile(abs,at){
    const a=this.app;
    if(a.editor.edOn()){ a.editor.file.edOpenFile(abs,at); return }
    if(a.focused) a.layout.tabAdd.addTab(a.focused,TAB_TYPE_EDITOR,{name:pathBase(abs),filePath:abs});
  }

  _paint(groups,empty=ED_SEARCH_EMPTY){
    const raw=this.shell.q.value;
    this._lastText=paletteParse(raw).text;
    const frag=document.createDocumentFragment();
    const notes=[];
    const note=(to,text)=>{ notes.push(text); to.appendChild(domEl('div','cpl-note',text)) };
    this._rows=[];
    if(!raw.trim()) frag.appendChild(domEl('div','cpl-help',PALETTE_HELP));
    for(const g of groups){
      const box=domEl('div','cpl-group');
      const label=PALETTE_SECTION_LABEL[g.sec]||'';
      box.dataset.sec=g.sec;
      box.setAttribute('role','group');
      box.setAttribute('aria-label',label);
      box.appendChild(domEl('div','cpl-sec',label));
      if(g.note) note(box,g.note);
      for(const it of g.items) box.appendChild(this._row(g.sec,it));
      if(g.more) box.appendChild(domEl('div','cpl-more',this._moreText(g)));
      frag.appendChild(box);
    }
    if(!this._rows.length&&!notes.length) note(frag,empty);
    this.shell.list.replaceChildren(frag);
    this.live.textContent=this._rows.length?t('palette.count',{n:this._rows.length}):notes.join(' ');
    this._sel=this._rows.findIndex(it=>!it.off);
    this._mark();
  }

  _row(sec,it){
    const row=domEl('div','cpl-row'+(it.off?' off':''));
    const i=this._rows.length;
    row.id='cpl-opt-'+i;
    row.dataset.sec=sec;
    row.dataset.i=String(i);
    row.setAttribute('role','option');
    if(it.off) row.setAttribute('aria-disabled','true');
    row.appendChild(domEl('span','cpl-name',it.name));
    if(it.detail) row.appendChild(domEl('span','cpl-detail',it.detail));
    if(it.key) row.appendChild(domEl('span','cpl-key',it.key));
    this._rows.push(it);
    return row;
  }

  _moreText(g){
    if(g.more===true) return PALETTE_MORE;
    const prefix=PALETTE_SECTION_PREFIX[g.sec];
    return prefix&&g.sec!=='grep'?t('palette.more_prefix',{n:g.more,prefix}):t('palette.more_n',{n:g.more});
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
    const rows=this.shell.list.querySelectorAll('.cpl-row');
    rows.forEach((r,i)=>{
      r.classList.toggle('sel',i===this._sel);
      r.setAttribute('aria-selected',i===this._sel?'true':'false');
    });
    const cur=rows[this._sel];
    if(cur) this.shell.q.setAttribute('aria-activedescendant',cur.id);
    else this.shell.q.removeAttribute('aria-activedescendant');
    if(cur&&cur.scrollIntoView) cur.scrollIntoView({block:'nearest'});
  }

  _pick(){
    const it=this._rows[this._sel];
    if(!it||it.off) return;
    this.shell.close();
    it.run();
  }
}
