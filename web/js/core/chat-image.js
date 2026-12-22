function chatImgTake(have,files){
  const take=[];
  let bad=0,over=0;
  for(const f of files){
    if(!CHAT_IMAGE_MIMES.includes(f.type)){ bad++; continue }
    if(have+take.length>=CHAT_IMAGE_MAX){ over++; continue }
    take.push(f);
  }
  return {take,bad,over};
}

function chatImgSrc(ref){ return apiUrl(CHAT_IMAGE_PATH,{node:ref.node,id:ref.id}) }

function chatImgThumbOk(s){
  return typeof s==='string'&&s.length<=CHAT_THUMB_MAX&&/^data:image\/(png|jpeg|webp|gif);base64,/.test(s);
}

function chatImgFiles(dt){ return dt&&dt.files?[...dt.files]:[] }

async function chatImgThumb(file){
  const bmp=await createImageBitmap(file).catch(()=>null);
  if(!bmp) return '';
  const k=Math.min(1,CHAT_THUMB_PX/Math.max(bmp.width,bmp.height,1));
  const c=document.createElement('canvas');
  c.width=Math.max(1,Math.round(bmp.width*k));
  c.height=Math.max(1,Math.round(bmp.height*k));
  c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);
  bmp.close();
  const url=c.toDataURL('image/webp',CHAT_THUMB_QUALITY);
  return chatImgThumbOk(url)?url:'';
}

async function chatImgUpload(roomId,files){
  const refs=[];
  for(const f of files){
    const fd=new FormData();
    fd.append('room',roomId);
    fd.append('thumb',await chatImgThumb(f));
    fd.append('file',f,f.name||'image');
    const r=await apiPost(CHAT_IMAGE_PATH,fd);
    if(!r.ok||!r.data||!r.data.id){ Toast.show(apiErrText(r,t('chat.err_image')),'err'); return null }
    refs.push(r.data);
  }
  return refs;
}

function chatImgOpen(src){
  const img=document.createElement('img');
  img.className='chat-img-full';
  img.alt=t('chat.img_alt');
  img.src=src;
  const m=UIKit.modal({title:t('chat.img_view'),cls:'chat-img-view',boxCls:'chat-img-view-box',body:img});
  document.body.appendChild(m.el);
}

function chatImgGrid(refs){
  const list=refs.slice(0,CHAT_IMAGE_MAX);
  const g=domEl('div','chat-imgs n'+list.length);
  for(const ref of list){
    const img=document.createElement('img');
    img.className='chat-img';
    img.alt=t('chat.img_alt');
    img.tabIndex=0;
    if(ref.w>0&&ref.h>0){ img.width=ref.w; img.height=ref.h }
    if(chatImgThumbOk(ref.thumb)) img.src=ref.thumb;
    const src=chatImgSrc(ref);
    const full=new Image();
    full.onload=()=>{ img.src=src };
    full.onerror=()=>img.replaceWith(domEl('div','chat-img-gone',t('chat.img_gone')));
    full.src=src;
    img.addEventListener('click',e=>{ e.stopPropagation(); chatImgOpen(src) });
    img.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); chatImgOpen(src) } });
    g.append(img);
  }
  return g;
}

function chatChipsAdd(v,files){
  const r=chatImgTake(v.files.length,files);
  if(r.bad) Toast.show(t('chat.img_type'),'err');
  if(r.over) Toast.show(t('chat.img_max',{n:CHAT_IMAGE_MAX}),'err');
  for(const f of r.take) v.files.push({file:f,url:URL.createObjectURL(f)});
  chatChipsPaint(v);
}

function chatChipsPaint(v){
  v.chips.replaceChildren(...v.files.map(it=>{
    const c=domEl('div','chat-chip');
    const img=document.createElement('img');
    img.alt=it.file.name||t('chat.img_alt');
    img.src=it.url;
    c.append(img,UIKit.button({icon:'x',title:TIP_CHAT_IMG_REMOVE,kind:'ghost',size:'sm',cls:'chat-chip-remove',
      onClick:e=>{ e.stopPropagation(); chatChipsDrop(v,it) }}));
    return c;
  }));
  v.chips.hidden=!v.files.length;
}

function chatChipsDrop(v,it){
  URL.revokeObjectURL(it.url);
  v.files=v.files.filter(x=>x!==it);
  chatChipsPaint(v);
}

function chatChipsClear(v){
  for(const it of v.files) URL.revokeObjectURL(it.url);
  v.files=[];
  chatChipsPaint(v);
}

function chatImgBusy(v,on){
  v.busy=on;
  v.foot.classList.toggle('busy',on);
  v.attach.disabled=v.send.disabled=on;
  v.input.setAttribute('aria-busy',on?'true':'false');
}

function chatImgWire(v){
  v.files=[];
  v.chips=domEl('div','chat-chips');
  v.chips.hidden=true;
  v.pick=document.createElement('input');
  v.pick.type='file';
  v.pick.multiple=true;
  v.pick.accept=CHAT_IMAGE_MIMES.join(',');
  v.pick.className='chat-attach-input';
  v.pick.hidden=true;
  v.pick.addEventListener('change',()=>{ chatChipsAdd(v,[...v.pick.files]); v.pick.value='' });
  v.attach=UIKit.button({icon:'paperclip',title:TIP_CHAT_ATTACH,kind:'ghost',size:'sm',cls:'chat-attach',
    onClick:e=>{ e.stopPropagation(); v.pick.click() }});
  v.input.addEventListener('paste',e=>{
    const fs=chatImgFiles(e.clipboardData);
    if(!fs.length) return;
    e.preventDefault();
    chatChipsAdd(v,fs);
  });
  v.root.addEventListener('dragover',e=>{ if(e.dataTransfer&&[...e.dataTransfer.types].includes('Files')) e.preventDefault() });
  v.root.addEventListener('drop',e=>{
    const fs=chatImgFiles(e.dataTransfer);
    if(!fs.length) return;
    e.preventDefault();
    chatChipsAdd(v,fs);
  });
}
