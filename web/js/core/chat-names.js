function chatNames(people,meId,winOf){
  const out=new Map(),same=new Map();
  for(const p of people||[]){
    const name=chatName(p.label,p.id,meId);
    if(!same.has(name)) same.set(name,[]);
    same.get(name).push(p);
  }
  for(const [name,list] of same){
    const wins=list.map(p=>list.length>1&&winOf?winOf(p):'');
    list.forEach((p,i)=>{
      const own=wins[i]&&wins.filter(w=>w===wins[i]).length===1;
      out.set(p.id,list.length>1?name+' ('+(own?wins[i]:chatShortId(p.id))+')':name);
    });
  }
  return out;
}

function chatNameIn(names,p,meId){ return names?.get(p.id)||chatName(p.label,p.id,meId) }
