const SEARCH_HIT_MAX=50;

function searchHitRanges(text,s){
  const src=s.re?s.q:s.q.replace(SEARCH_RE_SPECIAL,'\\$&');
  const re=new RegExp(s.word?'\\b(?:'+src+')\\b':src,s.case?'g':'gi');
  const out=[];
  for(const m of text.matchAll(re)){
    if(m[0]) out.push([m.index,m.index+m[0].length]);
    if(out.length>=SEARCH_HIT_MAX) break;
  }
  return out;
}

function searchFuzzyRanges(text,q){
  const low=text.toLowerCase(),out=[];
  let at=0;
  for(const c of q.toLowerCase()){
    const i=low.indexOf(c,at);
    if(i<0) return [];
    const last=out[out.length-1];
    if(last&&last[1]===i) last[1]=i+c.length;
    else out.push([i,i+c.length]);
    at=i+c.length;
  }
  return out;
}

function searchNameRanges(text,s){
  const hit=searchHitRanges(text,s);
  return hit.length||s.re?hit:searchFuzzyRanges(text,s.q);
}

function searchHitHtml(text,ranges){
  let out='',at=0;
  for(const [from,to] of ranges){
    out+=escHtml(text.slice(at,from))+'<mark>'+escHtml(text.slice(from,to))+'</mark>';
    at=to;
  }
  return out+escHtml(text.slice(at));
}
