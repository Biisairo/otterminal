/**
 * 채팅 탭 — 방 하나의 대화 (PEER_CHAT_SRS §3.11, FR-PCH-84·85).
 *
 * 위에 방 이름·목적·종류와 `⋯` 메뉴, 가운데 대화, 아래 입력칸, 오른쪽 참가자 목록이다.
 * 뷰는 `slotKey(탭 id, 칸)` 마다 하나이고 탭보다 오래 살지 않는다 (`runViewEl` 과 같은 규약).
 * 대화는 `ChatStore` 에만 있다 — 새로고침하면 사라진다.
 *
 * 망에서 온 문자열은 `textContent` 로 그린다. 글 본문만 마크다운이며 `chatMdFragment`(원시 HTML 끔 · DOMPurify)를 지난다
 * (ISSUE_TREE_CHAT_SRS FR-CUX-8). 보낸 이 묶음·날짜 구분선·부른 글 표시는 `chat-log.js` 가 정한다 (FR-CUX-1~7).
 *
 * `ChatViews` 는 `ChatController` 의 부품이다(`chat.views`, REFACTOR3_FE_APPCTL_SRS 9c). 옛 `ui/chat-view.js` 는 App 의
 * 내부(`this.app._chat*`)를 부르므로 계층 게이트(`check-layer.sh`)에 맞춰 `core/` 로 옮겼다.
 *
 * `chat` 화면 묶음이다 (PERF 3.4.9). 부팅 코드는 `app.chat.views` 로만 닿고, 그 값은 묶음이 실리기 전에는 null 이다.
 *
 * 로드 순서 계약: `chat-controller.js` 뒤.
 */

class ChatViews extends Controller {
  _chatViewMap(){
    if(!this._chatViews) this._chatViews=new Map();
    return this._chatViews;
  }

  /** renderer._mountTabBody 가 부른다. 루트 DOM 은 탭과 칸의 쌍마다 하나이며 재사용된다. */
  chatViewEl(tab,slot){
    const m=this._chatViewMap();
    const key=this.app.slot.slotKey(tab.id,slot||0);
    let v=m.get(key);
    if(!v){
      v=this._chatViewBuild(key,tab);
      // 생명주기 계약 (PERF M3 §3.5) — 뷰가 탭 본문의 주인이다.
      v.lifeKind='ChatView'; v.wake=()=>this._chatViewWake(v); v.sleep=()=>this._chatViewSleep(v);
      m.set(key,v);
    }
    v.roomId=tab.roomId;
    this._chatViewPaint(v);
    // 탭이 보였다 — 그 방의 안 읽은 수가 0 이 된다. 패널은 그리는 중이 아닐 때 다시 그린다.
    // ISSUE_TREE_CHAT_SRS FR-CAL-16: 알람도 함께 꺼진다 — 방 탭의 표식은 다음 그리기에서 빠진다.
    if(this.app.chat._chatS().read(v.roomId)) TIMERS.defer(()=>{if(this.app.chat.window._chatRepaint)this.app.chat.window._chatRepaint();this.app.render?.()},{owner:this.app,label:'chat-read'});
    return v.root;
  }

  /**
   * CHAT_TELEGRAM_UX_SRS FR-CTU-2: 렌더러가 탭 본문을 떼기 전에 부른다(`_keepScrollAll`). 붙어 보이는 뷰만 읽던 자리를 방에 적는다.
   */
  chatViewsKeep(){
    for(const v of this._chatViewMap().values()){
      if(!v.root.isConnected||!v.root.classList.contains('vis')) continue;
      this.app.chat._chatS().mark(v.roomId,this._chatLogMark(v));
    }
  }

  /** FR-CTU-4·8: 뷰가 붙은 뒤 읽던 자리로 되돌린다. 아직 크기가 없으면 다음 프레임에 한 번 더 놓는다. */
  chatViewRestore(tab,slot){
    const v=this.chatViewOwner(tab,slot);
    if(!v) return;
    this._chatLogResume(v);
    if(!v.log.clientHeight) TIMERS.frame(()=>{ if(v.root.isConnected) this._chatLogResume(v) },{owner:this.app,label:'chat-resume'});
  }

  _chatLogTops(v){
    const base=v.log.getBoundingClientRect().top-v.log.scrollTop;
    return i=>{ const r=v.els[i].getBoundingClientRect(); return [r.top-base,r.bottom-base] };
  }

  _chatLogMark(v){
    const a=chatAnchorAt(v.els.length,this._chatLogTops(v),v.log.scrollTop);
    return a&&{msg:v.drawn[a.idx],offset:a.offset};
  }

  _chatLogResume(v){
    const boxOf=this._chatLogTops(v);
    const top=chatResumeTop(v.drawn,this.app.chat._chatS().markOf(v.roomId),i=>boxOf(i)[0]);
    v.log.scrollTop=top===null?v.log.scrollHeight:top;
    this._chatFresh(v);
  }

  _chatFresh(v){
    const me=this.app.chat._chatMe();
    chatFreshPaint(v,this.app.chat._chatS(),me&&me.id);
  }

  /** 렌더러가 생명주기에 넘길 그 탭·칸의 뷰 (`chatViewEl` 뒤에 부른다). */
  chatViewOwner(tab,slot){ return this._chatViewMap().get(this.app.slot.slotKey(tab.id,slot||0))||null }

  /**
   * PERF M3 §3.5 (FR-SPA-3): 잠든 뷰는 다시 그리지 않는다. 그동안 온 변화는 표시만 해 두고 깰 때 한 번 그린다.
   *   이전: 가려진 채팅 탭도 방이 바뀔 때마다 다시 그렸다
   *   새:   가려지고 2초 뒤 잠들면 그리기가 0 이고, 깰 때 밀린 것을 한 번 그린다
   *   이유: 잠든 화면은 그리기를 하지 않는다
   */
  _chatViewSleep(v){ v.asleep=true }

  _chatViewWake(v){
    v.asleep=false;
    if(!v.stale) return;
    v.stale=false;
    this._chatViewPaint(v);
  }

  _chatViewBuild(key,tab){
    const root=domEl('div','chat-view');
    // ISSUE_TREE_CHAT_SRS FR-CUX-11: 방 머리는 세 줄 — 이름·종류 / 목적 / 만든 이·참가자 수·내 알림 단계.
    const head=domEl('div','chat-head');
    const top=domEl('div','chat-head-top');
    const title=domEl('span','chat-title');
    const kind=domEl('span','chat-kind ui-badge');
    const purpose=domEl('div','chat-purpose');
    const meta=domEl('div','chat-head-meta');
    const v={key,tabId:tab.id,roomId:tab.roomId,root,title,kind,purpose,drawn:[],els:[],peopleSig:''};
    v.metaText=domEl('span','chat-meta-text');
    v.notify=UIKit.button({label:chatNotifyLabel(''),icon:'bell',kind:'ghost',size:'sm',cls:'chat-notify',title:TIP_CHAT_NOTIFY,
      onClick:e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();this._chatNotifyMenu(v,{x:r.left,y:r.bottom})}});
    // UIUX_SWEEP_SRS FR-UXS-31 (D-UXS-4): 모바일은 참가자 칸 대신 이 단추로 시트를 연다(데스크톱에서는 감춘다).
    v.peopleBtn=UIKit.button({label:t('chat.people'),kind:'ghost',size:'sm',cls:'chat-people-btn',title:TIP_CHAT_PEOPLE,
      onClick:e=>{e.stopPropagation();this._chatPeopleSheet(v,!v.root.classList.contains('people-open'))}});
    meta.append(v.metaText,v.notify);
    // EDGE_MESH_SRS FR-EGM-56: 개인채팅 상대 노드가 간선이 아닌 온라인 망 이웃이면 간선 초대를 보낸다.
    v.invite=UIKit.button({label:t('edge.invite_send'),kind:'ghost',size:'sm',cls:'chat-edge-invite',
      title:TIP_EDGE_INVITE_SEND,onClick:e=>{e.stopPropagation();if(v.invitePeer) this.app.edges._egInviteSend(v.invitePeer)}});
    v.invite.hidden=true;
    title.addEventListener('click',()=>root.classList.toggle('head-open'));
    top.append(title,kind,v.invite,v.peopleBtn,UIKit.button({icon:'ellipsis',title:TIP_CHAT_ROOM_ACTIONS,kind:'ghost',size:'sm',cls:'chat-more',
      onClick:e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();this._chatViewMenu(v,{x:r.left,y:r.bottom})}}));
    head.append(top,purpose,meta);
    const main=domEl('div','chat-main');
    v.log=document.createElement('div');
    v.log.className='chat-log ui-scroll';
    v.log.setAttribute('role','log');
    v.log.addEventListener('scroll',()=>{ this._chatFresh(v); if(v.log.scrollTop<CHAT_OLDER_EDGE_PX) this._chatOlderView(v) });
    v.people=document.createElement('div');
    v.people.className='chat-people ui-scroll';
    main.append(chatFreshWire(v),v.people);
    const foot=domEl('div','chat-foot');
    v.note=domEl('div','chat-note');
    v.replyBar=domEl('div','chat-reply-bar');
    v.replyText=domEl('span','chat-reply-text');
    v.replyBar.append(v.replyText,UIKit.button({icon:'x',title:TIP_CHAT_REPLY_CANCEL,kind:'ghost',size:'sm',cls:'chat-reply-cancel',
      onClick:e=>{e.stopPropagation();this._chatReplySet(v,null)}}));
    v.replyBar.hidden=true;
    v.input=domEl('textarea','chat-input');
    v.input.rows=2;
    v.input.addEventListener('keydown',e=>this._chatViewKey(v,e));
    // FR-CUX-13: `@` 를 치면 방의 참가자를 고르는 목록이 뜬다.
    v.mention=domEl('div','ui-menu chat-mention ui-scroll-sm');
    v.mention.hidden=true;
    v.mention.setAttribute('role','listbox');
    v.input.addEventListener('input',()=>{ this._chatMentionUpdate(v); this._chatInputFit(v) });
    v.input.addEventListener('blur',()=>this._chatMentionClose(v));
    v.foot=foot;
    chatImgWire(v);
    chatSendWire(v,{onSend:()=>this._chatViewSend(v),onJoin:()=>this._chatViewJoin(v)});
    const row=domEl('div','chat-input-row');
    row.append(v.input,v.attach,v.send);
    foot.append(v.note,v.replyBar,v.mention,v.chips,row,v.pick);
    root.append(head,main,foot);
    return v;
  }

  /** 데스크톱의 Enter 는 보내고 Shift+Enter 는 줄을 바꾼다. 모바일의 Enter 는 줄을 바꾼다. 한글 조합 중의 Enter 는 조합을 끝낼 뿐이다. */
  async _chatViewKey(v,e){
    if(!v.mention.hidden&&!e.isComposing&&this._chatMentionKey(v,e)) return;
    if(e.key!=='Enter'||e.shiftKey||e.isComposing||this.app.isMobile) return;
    e.preventDefault();
    await this._chatViewSend(v);
  }

  async _chatViewJoin(v){
    v.join.disabled=true;
    if(await this.app.chat._chatPost('join',{room:v.roomId},t('chat.err_join'))) await this.app.chat._chatRestore();
    v.join.disabled=false;
  }

  async _chatViewSend(v){
    if(v.busy) return;
    const text=v.input.value,files=v.files.map(x=>x.file);
    if(!text.trim()&&!files.length) return;
    const r=this.app.chat._chatRoom(v.roomId),me=this.app.chat._chatMe();
    const call=chatCallsIn(text,(r&&r.people)||[],me&&me.id);
    chatImgBusy(v,true);
    const images=files.length?await chatImgUpload(v.roomId,files):[];
    const ok=!!images&&await this.app.chat._chatSend(v.roomId,text,call,images,v.reply&&v.reply.id);
    chatImgBusy(v,false);
    if(ok){ v.input.value=''; chatChipsClear(v); this._chatReplySet(v,null); this._chatInputFit(v) }
  }

  /**
   * FR-CTU-60~63: 입력칸 높이를 내용에 맞춘다. 위 한계는 탭 높이의 반이고, 넘으면 안에서 스크롤한다.
   * 대화칸이 맨 아래였으면 맨 아래를 지킨다.
   */
  _chatInputFit(v){
    const inp=v.input,log=v.log;
    const atEnd=log.scrollHeight-log.scrollTop-log.clientHeight<4;
    inp.style.height='auto';
    const border=inp.offsetHeight-inp.clientHeight;
    const h=chatInputHeight(inp.scrollHeight+border,parseFloat(getComputedStyle(inp).minHeight)||0,v.root.clientHeight);
    inp.style.height=h+'px';
    if(atEnd) log.scrollTop=log.scrollHeight;
  }

  /** 열린 `@` 목록의 키. 쓴 키면 참이다. */
  _chatMentionKey(v,e){
    const n=v.mItems.length;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){ v.mIdx=(v.mIdx+(e.key==='ArrowDown'?1:n-1))%n; this._chatMentionPaint(v) }
    else if(e.key==='Enter'||e.key==='Tab') this._chatMentionPick(v,v.mItems[v.mIdx]);
    else if(e.key==='Escape') this._chatMentionClose(v);
    else return false;
    e.preventDefault(); e.stopPropagation();
    return true;
  }

  _chatMentionUpdate(v){
    const q=chatMentionQuery(v.input.value.slice(0,v.input.selectionStart));
    const r=this.app.chat._chatRoom(v.roomId),me=this.app.chat._chatMe();
    v.mItems=q===null?[]:chatMentionMatches((r&&r.people)||[],me&&me.id,q);
    v.mIdx=0;
    if(!v.mItems.length){ this._chatMentionClose(v); return }
    this._chatMentionPaint(v);
  }

  _chatMentionPaint(v){
    v.mention.replaceChildren(...v.mItems.map((m,i)=>{
      const d=domEl('div','ui-menu-item'+(i===v.mIdx?' active':''),m.name);
      d.setAttribute('role','option');
      // 입력칸의 포커스를 잃지 않게 누름에서 고른다.
      d.addEventListener('mousedown',e=>{ e.preventDefault(); this._chatMentionPick(v,m) });
      return d;
    }));
    v.mention.hidden=false;
  }

  _chatMentionPick(v,m){
    const r=chatMentionPick(v.input.value,v.input.selectionStart,m.name);
    v.input.value=r.text;
    v.input.setSelectionRange(r.caret,r.caret);
    this._chatMentionClose(v);
    this._chatInputFit(v);
  }

  _chatMentionClose(v){ v.mention.hidden=true; v.mItems=[] }

  /** FR-CUX-13: 답장 — 그 글의 보낸 이를 입력칸 앞에 `@이름` 으로 붙인다. 보낼 때 `call` 이 된다. */
  _chatReply(v,m){
    const me=this.app.chat._chatMe();
    this._chatReplySet(v,m);
    v.input.value=chatReplyText(v.input.value,chatName(m.fromLabel,m.from,me&&me.id));
    v.input.focus();
    v.input.setSelectionRange(v.input.value.length,v.input.value.length);
    this._chatInputFit(v);
  }

  /** FR-CUX-11 · FR-CAL-7: 이 방에서 내(사람 참가자) 알림 단계를 고른다. */
  _chatNotifyMenu(v,at){
    const r=this.app.chat._chatRoom(v.roomId),cur=(r&&r.notify)||CHAT_NOTIFY_CALLED;
    UIKit.menu([CHAT_NOTIFY_ALL,CHAT_NOTIFY_CALLED,CHAT_NOTIFY_OFF].map(level=>({id:level,label:chatNotifyLabel(level),cur:level===cur,
      onClick:async()=>{ if(level!==cur&&await this.app.chat._chatPost('notify',{room:v.roomId,level},t('chat.err_notify'))) await this.app.chat._chatRestore() }})),
    {at,cls:'chat-menu'});
  }

  _chatViewMenu(v,at){
    const r=this.app.chat._chatRoom(v.roomId);
    const items=[{id:'leave',icon:'log-out',label:t('chat.leave'),disabled:!(r&&r.joined),onClick:()=>this.app.chat._chatLeave(v.roomId)}];
    // FR-PCH-86: 도우미가 있을 때만 강제 삭제를 보인다.
    if(r&&this.app.chat.human._chatHelper()) items.push({sep:true},{id:'kill',icon:'trash-2',label:t('chat.kill'),danger:true,onClick:()=>this.app.chat.human._chatKillAsk([v.roomId])});
    UIKit.menu(items,{at,cls:'chat-menu'});
  }

  /** 열린 뷰를 다시 그린다. `roomId` 가 있으면 그 방의 뷰만이다. 닫힌 탭의 뷰는 여기서 거둔다. */
  _chatViewsPaint(roomId){
    const live=this._chatLiveTabIds();
    for(const [key,v] of this._chatViewMap()){
      if(!live.has(v.tabId)){ this.app.renderer.life.unmount(v); this._chatViewMap().delete(key); continue }
      if(roomId&&v.roomId!==roomId) continue;
      if(v.asleep){ v.stale=true; continue }
      this._chatViewPaint(v);
    }
  }

  _chatLiveTabIds(){
    const live=new Set();
    for(const s of this.app.ws.windows||[])
      for(const pn of panesOf(s&&s.layout)) for(const tab of pn.tabs||[]) if(tab.type===TAB_TYPE_CHAT) live.add(tab.id);
    return live;
  }

  /** 그 방의 탭이 화면에 붙어 보이는가 (안 읽은 수의 기준, §3.11). */
  _chatRoomShown(roomId){
    for(const v of this._chatViewMap().values()) if(v.roomId===roomId&&v.root.isConnected&&v.root.classList.contains('vis')) return true;
    return false;
  }

  _chatViewPaint(v){
    const r=this.app.chat._chatRoom(v.roomId),me=this.app.chat._chatMe(),meId=me&&me.id;
    if(r){
      v.title.textContent=chatRoomTitle(r,meId);
      v.log.setAttribute('aria-label',v.title.textContent);
      v.kind.textContent=t(r.kind==='direct'?'chat.direct':'chat.group');
      v.purpose.textContent=r.purpose||'';
      v.purpose.title=r.purpose||'';   // FR-UXS-36: 말줄임된 목적의 전체
      v.purpose.hidden=!r.purpose;
      v.metaText.textContent=chatRoomMeta(r,meId);
      v.peopleBtn.querySelector('.ui-btn-label').textContent=t('chat.people_n',{n:(r.people||[]).length});
      v.notify.querySelector('.ui-btn-label').textContent=t('chat.notify_is',{level:chatNotifyLabel(r.notify)});
    }
    v.notify.disabled=!(r&&r.joined);
    v.invitePeer=meshDirectPeer(r,meId,this.app._edges&&this.app._edges.mesh);
    v.invite.hidden=!v.invitePeer;
    // FR-PCH-84·§3.11: 방이 사라졌거나 내가 들어 있지 않으면 입력칸을 막고 그 사실을 보인다.
    chatSendPaint(v,r,this.app.isMobile);
    this._chatPeoplePaint(v,r,meId);
    this._chatLogPaint(v,meId);
  }

  /** FR-CUX-12: 노드별 묶음(내 노드 먼저, 사람 먼저). 행은 동그라미 · 이름 · 종류 · 상태 · 알림 단계다. */
  _chatPeoplePaint(v,r,meId){
    const groups=chatPeopleGroups((r&&r.people)||[],meId),act=this.app._activity;
    const people=groups.flatMap(g=>g.people);
    v.order=people.map(p=>p.id);
    const sel=v.sel||new Set();
    const subs=people.map(p=>chatPersonSub(p,meId,act));
    const sig=chatPeopleSig(people,subs,sel);
    if(sig===v.peopleSig) return;
    v.peopleSig=sig;
    const head=domEl('div','chat-sub-h',t('chat.people'));
    head.append(UIKit.button({icon:'x',title:TIP_CHAT_PEOPLE_CLOSE,kind:'ghost',size:'sm',cls:'chat-people-close',onClick:()=>this._chatPeopleSheet(v,false)}));
    const els=[head];
    for(const g of groups){
      if(groups.length>1) els.push(domEl('div','chat-people-node',g.name));
      for(const p of g.people) els.push(this._chatPersonRow(v,p,meId,subs[people.indexOf(p)],sel));
    }
    chatKeepFocus(v.people,'pid',()=>v.people.replaceChildren(...els));
  }

  /** FR-UXS-31: 모바일 참가자 시트를 열고 닫는다. Esc 로도 닫힌다. */
  _chatPeopleSheet(v,open){
    v.root.classList.toggle('people-open',open);
    if(!v.peopleEsc) v.peopleEsc={active:()=>v.root.classList.contains('people-open'),close:()=>this._chatPeopleSheet(v,false)};
    if(open) EscapeStack.push(v.peopleEsc); else EscapeStack.remove(v.peopleEsc);
  }

  _chatPersonRow(v,p,meId,sub,sel){
    const name=chatName(p.label,p.id,meId);
    const row=domEl('div','chat-person'+(p.online?'':' off')+(p.kind==='user'?' human':'')+(sel.has(p.id)?' sel':''));
    row.title=p.label+' · '+chatShortId(p.id);
    row.dataset.pid=p.id;
    if(p.id!==meId&&p.online) chatRowKeys(row);
    row.style.setProperty('--chat-c','var('+chatColorVar(p.id,meId)+')');
    const main=domEl('div','chat-person-main');
    main.append(domEl('span','chat-row-name',name),domEl('span','chat-row-sub',sub));
    if(p.card){ const card=domEl('span','chat-person-card',p.card); card.title=p.card; main.append(card) }
    row.append(domEl('span','chat-avatar',chatInitial(name)),main);
    if(p.forked){ const f=domEl('span','chat-forked ui-badge',t('chat.forked')); f.title=t('chat.forked_tip'); row.append(f) }
    row.addEventListener('click',e=>{
      if(this.app.chat.human._chatPeoplePick(v,p.id,e)) return;
      if(p.id!==meId&&p.online) this.app.chat._chatPersonMenu(p,{x:e.clientX,y:e.clientY});
    });
    row.addEventListener('contextmenu',e=>this.app.chat.human._chatPersonCtx(v,p,e));
    return row;
  }

  /** 그린 글 뒤에 새 글만 붙인다. 앞이 잘렸으면(방별 상한) 다시 그린다. */
  _chatLogPaint(v,meId){
    const list=this.app.chat._chatS().list(v.roomId);
    const r=this.app.chat._chatRoom(v.roomId),people=(r&&r.people)||[];
    const same=v.drawn.length<=list.length&&v.drawn.every((m,i)=>m===list[i]);
    const atEnd=chatAtEnd(v.log),keep=same||atEnd?null:this._chatLogMark(v);
    if(!same){ v.log.replaceChildren(); v.drawn=[]; v.els=[] }
    if(!list.length){ if(!this._chatLogEmpty(v).isConnected) v.log.appendChild(v.logEmpty) }
    else if(v.logEmpty) v.logEmpty.remove();
    v.quoteWant=[];
    for(let i=v.drawn.length;i<list.length;i++){
      const m=list[i],place=chatMsgPlace(v.drawn[i-1]||null,m);
      if(place.day) v.log.appendChild(domEl('div','chat-day',chatDayLabel(m.at)));
      const el=this._chatMsgEl(v,m,meId,place,people);
      v.log.appendChild(el);
      v.drawn.push(m);
      v.els.push(el);
    }
    if(keep) v.log.scrollTop=chatResumeTop(v.drawn,keep,i=>this._chatLogTops(v)(i)[0]);
    else if(atEnd||!same) v.log.scrollTop=v.log.scrollHeight;
    this._chatFresh(v);
    if(v.quoteWant.length) this._chatQuoteLoad(v.roomId,v.quoteWant).then(ok=>{ if(ok) this._chatQuoteRefresh(v,meId) });
  }

  _chatLogEmpty(v){
    return v.logEmpty||(v.logEmpty=domEl('div','ui-empty chat-log-empty',t('chat.log_empty')));
  }

  _chatMsgEl(v,m,meId,place,people){
    const mine=m.from&&m.from===meId,human=m.fromKind==='user';
    const d=domEl('div','chat-msg'+(mine?' mine':'')+(human?' human':'')+(place.head?' head':'')+(m.called?' called':''));
    if(place.head){
      const label=chatName(m.fromLabel,m.from,meId);
      const who=domEl('div','chat-msg-who');
      const name=domEl('span','chat-msg-name',label);
      name.title=(m.fromLabel||label)+' · '+chatShortId(m.from);
      d.style.setProperty('--chat-c','var('+chatColorVar(m.from,meId)+')');
      if(!mine) name.addEventListener('contextmenu',e=>this.app.chat.human._chatAuthorCtx(m,e));
      who.append(domEl('span','chat-avatar',chatInitial(label)),name,
        domEl('span','chat-msg-kind ui-badge',t(human?'chat.human':'chat.agent')),domEl('span','chat-msg-meta',chatClock(m.at)));
      d.append(who);
    }
    if(m.reply) d.append(this._chatQuoteEl(v,m.reply,meId));
    const tags=chatCallTags(m,meId,people);
    if(tags.length) d.append(domEl('div','chat-msg-call',tags.join(' ')));
    const imgs=m.images&&m.images.length?m.images:null;
    if(imgs) d.append(chatImgGrid(imgs));
    if(!imgs||m.text){
      const body=domEl('div','chat-msg-text');
      if(chatMdReady()){ body.classList.add('chat-md'); body.append(chatMdFragment(m.text)) }
      else body.textContent=m.text||'';
      d.append(body);
    }
    d.append(chatMsgActs(m,mine?null:()=>this._chatReply(v,m)));
    return d;
  }

  _chatReplySet(v,m){
    v.reply=m||null;
    v.replyBar.hidden=!m;
    if(!m) return;
    const me=this.app.chat._chatMe();
    v.replyText.textContent=t('chat.reply_to',{name:chatName(m.fromLabel,m.from,me&&me.id)})+' — '+(chatSnippet(m.text)||t('chat.reply_image'));
  }

  _chatQuotes(roomId){
    if(!this._chatQuoteMap) this._chatQuoteMap=new Map();
    let c=this._chatQuoteMap.get(roomId);
    if(!c) this._chatQuoteMap.set(roomId,c=new Map());
    return c;
  }

  _chatQuoteEl(v,id,meId){
    const el=domEl('div','chat-msg-quote');
    el.dataset.reply=id;
    if(!this._chatQuoteFill(el,id,v.roomId,meId)) v.quoteWant.push(id);
    return el;
  }

  _chatQuoteFill(el,id,roomId,meId){
    const q=chatQuoteOf(id,this.app.chat._chatS().list(roomId),this._chatQuotes(roomId));
    el.classList.toggle('wait',!q);
    el.classList.toggle('gone',q===CHAT_QUOTE_GONE);
    if(!q) el.textContent='…';
    else if(q===CHAT_QUOTE_GONE) el.textContent=t('chat.reply_gone');
    else el.replaceChildren(domEl('span','chat-quote-who',chatName(q.fromLabel,q.from,meId)),domEl('span','chat-quote-text',chatSnippet(q.text)||t('chat.reply_image')));
    return !!q;
  }

  _chatQuoteRefresh(v,meId){
    for(const el of v.log.querySelectorAll('.chat-msg-quote.wait')) this._chatQuoteFill(el,el.dataset.reply,v.roomId,meId);
  }

  async _chatQuoteLoad(roomId,ids){
    const cache=this._chatQuotes(roomId);
    if(!this._chatQuoteAsked) this._chatQuoteAsked=new Set();
    const want=[...new Set(ids)].filter(id=>!cache.has(id)&&!this._chatQuoteAsked.has(id)).slice(0,CHAT_HISTORY_PAGE);
    if(!want.length) return false;
    for(const id of want) this._chatQuoteAsked.add(id);
    const r=await apiPost('/api/chat/history',{room:roomId,ids:want});
    if(!r.ok){ for(const id of want) this._chatQuoteAsked.delete(id); return false }
    for(const x of (r.data&&r.data.messages)||[]) if(x&&x.id) cache.set(x.id,x);
    for(const id of (r.data&&r.data.gone)||[]) cache.set(id,CHAT_QUOTE_GONE);
    return true;
  }

  _chatOlderDone(roomId){ return !!(this._chatOlderEnd&&this._chatOlderEnd.has(roomId)) }

  async _chatOlder(roomId){
    if(!this._chatOlderEnd) this._chatOlderEnd=new Set();
    if(!this._chatOlderBusy) this._chatOlderBusy=new Set();
    if(this._chatOlderEnd.has(roomId)||this._chatOlderBusy.has(roomId)) return false;
    const s=this.app.chat._chatS(),before=chatOlderCursor(s.list(roomId));
    if(!before){ this._chatOlderEnd.add(roomId); return false }
    this._chatOlderBusy.add(roomId);
    const r=await apiPost('/api/chat/history',{room:roomId,before,limit:CHAT_HISTORY_PAGE});
    this._chatOlderBusy.delete(roomId);
    if(!r.ok) return false;
    const got=(r.data&&r.data.messages)||[],me=this.app.chat._chatMe();
    const added=s.merge(roomId,got,me&&me.id);
    if(chatPageFull(got.length,s.list(roomId).length)) this._chatOlderEnd.add(roomId);
    return added;
  }

  async _chatOlderView(v){
    const h=v.log.scrollHeight,top=v.log.scrollTop;
    if(!(await this._chatOlder(v.roomId))) return;
    this._chatViewsPaint(v.roomId);
    v.log.scrollTop=v.log.scrollHeight-h+top;
  }
}
