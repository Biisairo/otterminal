const SEARCH_WILD_RE=/(^|[^\\])[*?]/;
const SEARCH_RE_SPECIAL=/[.+^${}()|[\]\\]/g;
const SEARCH_SLASH_RE=/^\/(.+)\/$/;

function edFindReOk(src) {
  try { new RegExp(src); return true } catch { return false }
}

function searchWildToRe(q){
  let out='';
  for(let i=0;i<q.length;i++){
    const c=q[i];
    if(c==='\\'&&(q[i+1]==='*'||q[i+1]==='?')){ out+='\\'+q[i+1]; i++; continue }
    if(c==='*'){ out+='.*'; continue }
    if(c==='?'){ out+='.'; continue }
    out+=c.replace(SEARCH_RE_SPECIAL,'\\$&');
  }
  return out;
}

function searchQuery(q,o){
  const opt=o||{};
  const base={case:!!opt.caseOn,word:!!opt.word};
  if(opt.re) return edFindReOk(q)?{q,re:true,...base}:{error:'bad_re'};
  if(SEARCH_WILD_RE.test(q)) return {q:searchWildToRe(q),re:true,...base};
  return {q:q.replace(/\\([*?])/g,'$1'),re:false,...base};
}

function searchParams(s,glob){
  return (s.re?'&re=1':'')+(s.case?'&case=1':'')+(s.word?'&word=1':'')+(glob?'&glob='+encodeURIComponent(glob):'');
}

function searchMatcher(text){
  const slash=text.match(SEARCH_SLASH_RE);
  const s=slash?searchQuery(slash[1],{re:true}):searchQuery(text);
  if(s.error) return null;
  if(s.re){
    const re=new RegExp(s.q,'i');
    return name=>{ const m=re.exec(name); return m?(m.index===0?0:1):-1 };
  }
  const needle=s.q.toLowerCase();
  return name=>{ const i=name.toLowerCase().indexOf(needle); return i<0?-1:(i===0?0:1) };
}
