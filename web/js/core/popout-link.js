const POPOUT_APP='otterminal-popout';

const popoutStr=v=>typeof v==='string'&&v!=='';
const popoutNum=v=>Number.isInteger(v)&&v>=0;
const popoutBool=v=>typeof v==='boolean';
const popoutOpt=ok=>v=>v===undefined||ok(v);

const POPOUT_SHAPES=Object.freeze({
  hello:{search:v=>popoutStr(v)&&!!popoutTargetOf(v),rooms:v=>Array.isArray(v)&&v.every(popoutStr),tool:popoutOpt(popoutStr)},
  bye:{},
  ack:{ids:popoutOpt(v=>Array.isArray(v)&&v.every(popoutStr))},
  file:{path:popoutStr,line:popoutOpt(popoutNum),col:popoutOpt(popoutNum),name:popoutOpt(popoutStr),
    anchor:popoutOpt(popoutStr),preview:popoutOpt(popoutBool)},
  room:{id:popoutStr},
  tab:{id:popoutStr},
  tool:{id:popoutStr},
  own:{id:popoutStr},
  window:{root:popoutOpt(popoutStr),id:popoutOpt(popoutStr),chat:popoutOpt(popoutBool)},
  terminal:{cwd:popoutStr},
  settings:{tab:popoutOpt(popoutStr)},
});

function popoutPick(shape,d){
  const out={t:d.t};
  for(const [k,ok] of Object.entries({...shape,n:popoutOpt(popoutNum)})){
    if(!ok(d[k])) return null;
    if(d[k]!==undefined) out[k]=d[k];
  }
  return out;
}

function popoutAccept(e,origin,from){
  if(!e||e.origin!==origin||!e.source||!from(e.source)) return null;
  const d=e.data;
  if(!d||typeof d!=='object'||d.app!==POPOUT_APP) return null;
  if(!popoutStr(d.t)||!Object.hasOwn(POPOUT_SHAPES,d.t)) return null;
  const m=popoutPick(POPOUT_SHAPES[d.t],d);
  return m&&m.t==='window'&&!m.root&&!m.id&&!m.chat?null:m;
}

function popoutKey(target){
  if(!target) return '';
  if(target.kind===POPOUT_PANE) return POPOUT_PANE+':'+target.pane;
  return target.kind===POPOUT_REPO?POPOUT_REPO+':'+target.root:target.kind;
}

function popoutUrl(base,target){
  return base+'?popout='+target.kind+['root','win','pane'].map(k=>target[k]?'&'+k+'='+encodeURIComponent(target[k]):'').join('');
}

function popoutKeyAt(win){
  return popoutKey(ErrorLog.quiet('popout',()=>popoutTargetOf(win.location.search)));
}

class PopoutBook{
  constructor(){ this._m=new Map() }
  get size(){ return this._m.size }
  put(key,win){
    const e={key,win,seen:false,ready:false,rooms:[],queue:[]};
    this._m.set(key,e);
    return e;
  }
  _alive(e){ return !e.win.closed&&(!e.seen||popoutKeyAt(e.win)===e.key) }
  get(key){
    const e=this._m.get(key);
    return e&&this._alive(e)?e:null;
  }
  live(){ return [...this._m.values()].filter(e=>this._alive(e)) }
  sweep(){
    let hit=false;
    for(const [k,e] of [...this._m]) if(!this._alive(e)){ this._m.delete(k); hit=true }
    return hit;
  }
}
