function hsvOfHex(hex){
  const c=hexRgb(hex);
  if(!c) return null;
  const r=c.r/255, g=c.g/255, b=c.b/255, v=Math.max(r,g,b), d=v-Math.min(r,g,b);
  let h=0;
  if(d){
    if(v===r) h=((g-b)/d+6)%6;
    else if(v===g) h=(b-r)/d+2;
    else h=(r-g)/d+4;
  }
  return {h:h*60,s:v?d/v:0,v};
}

function hexOfHsv(h,s,v){
  const f=n=>{const k=(n+h/60)%6;return v-v*s*Math.max(0,Math.min(k,4-k,1))};
  return '#'+[f(5),f(3),f(1)].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('');
}
