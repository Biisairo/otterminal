Object.assign(ChatViews.prototype,{
  _chatNamesOf(r){
    const me=this.app.chat._chatMe();
    return chatNames(r&&r.people,me&&me.id,p=>this.app.tool?.life?.findToolLocation(p.tool)?.win.name||'');
  },

  _chatAuthorName(v,m){
    const me=this.app.chat._chatMe();
    return chatNameIn(this._chatNamesOf(this.app.chat._chatRoom(v.roomId)),{id:m.from,label:m.fromLabel},me&&me.id);
  },

  async _chatViewSend(v){
    if(v.busy) return;
    const text=v.input.value,files=v.files.map(x=>x.file);
    if(!text.trim()&&!files.length) return;
    const r=this.app.chat._chatRoom(v.roomId),me=this.app.chat._chatMe();
    const call=chatCallsIn(text,(r&&r.people)||[],me&&me.id,this._chatNamesOf(r),v.picks);
    const reply=v.reply,picks=[...v.picks];
    v.input.value='';
    v.picks.clear();
    this._chatInputFit(v);
    chatImgBusy(v,true);
    const images=files.length?await chatImgUpload(v.roomId,files):[];
    const ok=!!images&&await this.app.chat._chatSend(v.roomId,text,call,images,reply&&reply.id);
    chatImgBusy(v,false);
    if(ok){
      for(const it of v.files.filter(x=>files.includes(x.file))) chatChipsDrop(v,it);
      if(v.reply===reply) this._chatReplySet(v,null);
      return;
    }
    v.input.value=[text,v.input.value].filter(Boolean).join('\n');
    v.picks=new Map([...picks,...v.picks]);
    this._chatInputFit(v);
  },

  /** 열린 `@` 목록의 키. 쓴 키면 참이다. */
  _chatMentionKey(v,e){
    const n=v.mItems.length;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ v.mIdx=(v.mIdx+(e.key==='ArrowDown'?1:n-1))%n; this._chatMentionPaint(v) }
    else if(e.key==='Enter'||e.key==='Tab') this._chatMentionPick(v,v.mItems[v.mIdx]);
    else if(e.key==='Escape') this._chatMentionClose(v);
    else return false;
    e.preventDefault(); e.stopPropagation();
    return true;
  },

  _chatMentionUpdate(v){
    for(const name of v.picks.keys()) if(!v.input.value.includes('@'+name)) v.picks.delete(name);
    const q=chatMentionQuery(v.input.value.slice(0,v.input.selectionStart));
    const r=this.app.chat._chatRoom(v.roomId),me=this.app.chat._chatMe();
    v.mItems=q===null?[]:chatMentionMatches((r&&r.people)||[],me&&me.id,q,this._chatNamesOf(r));
    v.mIdx=0;
    if(!v.mItems.length){ this._chatMentionClose(v); return }
    this._chatMentionPaint(v);
  },

  _chatMentionPaint(v){
    v.mention.replaceChildren(...v.mItems.map((m,i)=>{
      const d=domEl('div','ui-menu-item'+(i===v.mIdx?' active':''),m.name);
      d.setAttribute('role','option');
      // 입력칸의 포커스를 잃지 않게 누름에서 고른다.
      d.addEventListener('mousedown',e=>{ e.preventDefault(); this._chatMentionPick(v,m) });
      return d;
    }));
    v.mention.hidden=false;
  },

  _chatMentionPick(v,m){
    const r=chatMentionPick(v.input.value,v.input.selectionStart,m.name);
    v.input.value=r.text;
    v.picks.set(m.name,m.id);
    v.input.setSelectionRange(r.caret,r.caret);
    this._chatMentionClose(v);
    this._chatInputFit(v);
  },

  _chatMentionClose(v){ v.mention.hidden=true; v.mItems=[] },

  /** FR-CUX-13: 답장 — 그 글의 보낸 이를 입력칸 앞에 `@이름` 으로 붙인다. 보낼 때 `call` 이 된다. */
  _chatReply(v,m){
    const name=this._chatAuthorName(v,m);
    this._chatReplySet(v,m);
    v.input.value=chatReplyText(v.input.value,name);
    v.picks.set(name,m.from);
    v.input.focus();
    v.input.setSelectionRange(v.input.value.length,v.input.value.length);
    this._chatInputFit(v);
  },

  _chatReplySet(v,m){
    v.reply=m||null;
    v.replyBar.hidden=!m;
    if(!m) return;
    v.replyText.textContent=t('chat.reply_to',{name:this._chatAuthorName(v,m)})+' — '+(chatSnippet(m.text)||t('chat.reply_image'));
  },
});
