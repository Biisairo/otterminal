/**
 * 채팅 — Chats 탭과 사람 참가자의 동작 (PEER_CHAT_SRS §3.11, FR-PCH-80~85).
 *
 * 채팅은 데몬에 있다. 화면은 `GET /api/chat` 로 나·온라인 목록·방 목록을 읽고, 바뀌면 서버가
 * `chat_changed` 로 다시 읽게 한다. 사람에게 온 글은 `chat_message` 로 오고 `ChatStore` 에만 남는다.
 *
 * 망에서 온 문자열(이름·목적·표시 이름·본문)은 모두 `textContent` 로만 그린다. 사람과 에이전트는
 * 표시 이름이 아니라 참가자의 `kind`·글의 `fromKind` 로 가린다 (§3.11).
 *
 * `ChatController` 가 목록 읽기·Chats 탭 항목·사람 참가자의 동작을 진다. App 은 이것을 `chat` 으로 든다
 * (REFACTOR3_FE_APPCTL_SRS 9c). 부품 셋 — 채팅 창 `ChatWindow`(`chat-window.js`) `.window` · 사람 명령 `ChatHuman`
 * (`chat-human.js`) `.human` · 채팅 탭의 뷰 `ChatViews`(`chat-views.js`, 옛 `ui/chat-view.js`) `.views`. 읽은 상태 `_chat` 은
 * App 에 남는다 — 시험이 갈아 끼운다. 뷰는 `chat` 화면 묶음이고 처음 채팅 탭을 그릴 때 실린다 (PERF 3.4.9). 사람 명령과 채팅 창
 * 열기의 본체(`chat-window-open.js`), 망 그림 계산(`edges-mesh.js`)도 그 묶음이다 — 채팅 목록을 처음 그리거나 채팅 창을 처음 열
 * 때 실린다 (PERF 3.4.12.10).
 *
 * 로드 순서 계약: `chat-store.js` 뒤, `activity-list.js` 뒤, `core/screens.js` 뒤(끝에서 화면을 등록한다).
 */

/** 화면이 아는 실패. 코드 → 안내 문구 키. 없으면 `chat.unavailable` 이다. */
const CHAT_DOWN_KEYS=Object.freeze({
  chat_daemon_restart:'chat.need_restart',
});

/** 사람 참가자의 알림 단계 (ISSUE_TREE_CHAT_SRS FR-CAL-5, 와이어 `chatwire::NOTIFY_*`). */
const CHAT_NOTIFY_ALL='all';
const CHAT_NOTIFY_CALLED='called';

class ChatController extends Controller {
  constructor(app){
    super(app);
    this.window=new ChatWindow(app);
    this._human=null;
    this._views=null;
    this.seen=null;
  }

  /**
   * 사람 명령 `ChatHuman` — `chat` 묶음에 있다 (PERF 3.4.12.10, D-47). 묶음이 실리기 전에는 null 이다. 부르는 자리(방 행·
   * 참가자 행)는 채팅 목록·채팅 탭에만 있고, 둘 다 묶음이 실린 뒤에 그려진다(`ChatWindow.chatPanelRender`·렌더러).
   */
  get human(){
    if(!this._human&&Screens.ready('chat')) this._human=new ChatHuman(this.app);
    return this._human;
  }

  /**
   * 채팅 탭의 뷰 `ChatViews` — `chat` 화면 묶음에 있다 (PERF 3.4.9, D-30). 묶음이 실리기 전에는 null 이다.
   * 뷰는 렌더러가 묶음을 기다린 뒤에야 생기므로, 그 전에는 다시 그릴 뷰도 보이는 방도 없다.
   */
  get views(){
    if(!this._views&&Screens.ready('chat')) this._views=new ChatViews(this.app);
    return this._views;
  }

  _chatS(){
    if(!this._chatStore) this._chatStore=new ChatStore();
    return this._chatStore;
  }

  /** 등록부의 restore. 실패면 코드를 남겨 Chats 탭이 까닭을 말하게 한다. */
  _chatRestore(src){
    const flight=this.app.wsSync._restoreBegin('chat');
    return stateFetch(src,'/api/chat').then(r=>{
      if(!this.app.wsSync._restoreLive('chat',flight)) return;
      if(r.ok&&r.data) this.app._chat=r.data;
      else if(r.status) this.app._chat={down:(r.data&&r.data.code)||'chat_unavailable'};
      this.app.wsSync._restoreEnd('chat',flight);
      this._chatHistories();
      if(this.app.chat.window._chatRepaint) this.app.chat.window._chatRepaint(); // CHAT_WINDOW_SRS FR-CW-21: 목록은 메인 패널이다
      this.app.chat.views?._chatViewsPaint();
    });
  }

  _onChatChanged(){ return this._chatRestore() }

  _chatResume(){
    this._chatHistDone=null;
    this._chatHistories();
  }

  _chatHistories(){ for(const r of this._chatRooms()) if(r.joined) this._chatHistory(r.id) }

  async _chatHistory(roomId){
    const done=this._chatHistDone||(this._chatHistDone=new Set());
    if(done.has(roomId)) return;
    done.add(roomId);
    const ok=await this._chatCatchUp(roomId).catch(e=>{ ErrorLog.push('chat',String(e)) });
    if(!ok) done.delete(roomId);
  }

  async _chatCatchUp(roomId){
    await Screens.load('chatseen');
    if(!this.seen) this.seen=new ChatSeen(this.app);
    return this.seen.catchUp(roomId);
  }

  _chatShown(id){ return !!this.views?._chatRoomShown(id)||!!this.app.popout?.roomShown(id) }

  /**
   * FR-PCH-85: 사람에게 온 글. 그 방의 탭이 보이지 않으면 안 읽은 수가 는다.
   * ISSUE_TREE_CHAT_SRS FR-CAL-15: 그때 내 단계에 걸리는 글이면 방에 알람을 걸고 소리·OS 알림을 낸다. 낼지는 서버가
   * 글 id 로 컴퓨터마다 한 번 승낙한다(결정 I-3).
   */
  _onChatMessage(a){
    const m=a&&a.msg;
    if(!m||!m.room) return;
    // ISSUE_TREE_CHAT_SRS FR-TGT-9: 텔레그램 토픽에서 쓴 내 글도 온다 — 읽은 글로 넣고 알람을 울리지 않는다.
    const me=this._chatMe();
    const mine=!!(me&&me.id&&m.from===me.id);
    const open=this._chatShown(m.room),shown=mine||open;
    if(!this._chatS().add(m.room,m,shown)) return;
    if(open) this.seen?.mark(m.room);
    if(!shown&&this._chatWakes(m)){
      this._chatS().alarm(m.room);
      this.app.attn?.claim?._attnAnnounceChat(m.id,()=>this._chatBanner(m));
      this.app.render?.(); // 방 탭의 알람 표식은 칸을 그릴 때 선다
    }
    if(this.app.chat.window._chatRepaint) this.app.chat.window._chatRepaint();
    this.app.chat.views?._chatViewsPaint(m.room);
  }

  /** FR-CAL-5·7: 사람 참가자의 그 방 단계에 걸리는 글인가. 단계가 없으면 called 다(A-1). CHAT_COLLAB_SRS FR-CCB-43: called 는 나를 부른 글과 아무도 부르지 않은 글이다. */
  _chatWakes(m){
    const r=this._chatRoom(m.room);
    const level=(r&&r.notify)||CHAT_NOTIFY_CALLED;
    return level===CHAT_NOTIFY_ALL||(level===CHAT_NOTIFY_CALLED&&(!!m.called||(!(m.call&&m.call.length)&&!m.reply)));
  }

  /** FR-CAL-15: OS 알림. 에이전트 알람과 같은 설정을 따른다. 본문은 방 이름이다. */
  _chatBanner(m){
    const a=this.app;
    if(!a.attnDesktop||a.attnDesktopBlocked||typeof Notification==='undefined'||Notification.permission!=='granted') return;
    const me=this._chatMe();
    const body=chatRoomTitle(this._chatRoom(m.room),me&&me.id);
    ErrorLog.quiet('notify',()=>{const n=new Notification(t('chat.attn_head'),{body});n.onclick=()=>{window.focus();this._chatOpenRoom(m.room);n.close()}});
  }

  chatRoomAlarmed(id){ return this._chatS().alarmed(id) }

  /** 메인 패널 `채팅` 탭의 알람 — 지금 있는 방 가운데 알람이 걸린 방이 있는가. */
  chatAlarmAny(){ return this._chatRooms().some(r=>this._chatS().alarmed(r.id)) }

  _chatRooms(){ return (this.app._chat&&Array.isArray(this.app._chat.rooms))?this.app._chat.rooms:[] }
  _chatMe(){ return (this.app._chat&&this.app._chat.me)||null }
  _chatRoom(id){ return this._chatRooms().find(r=>r.id===id)||null }

  /** FR-PCH-81 → CHAT_WINDOW_SRS FR-CW-20: 메인 패널 `채팅` 탭의 배지 — 지금 있는 방의 안 읽은 수의 합이다. */
  chatUnreadTotal(){
    const s=this._chatS();
    return this._chatRooms().reduce((n,r)=>n+s.unread(r.id),0);
  }

  // ── 채팅 목록 (FR-PCH-83 → CHAT_WINDOW_SRS FR-CW-21: 메인 패널의 `채팅` 탭) ──

  /** 새 글이 온 방 먼저, 글이 없는 방은 이름 순이다 (UX_RUN_TELEGRAM_SRS FR-URT-85). */
  _chatItems(){
    const c=this.app._chat;
    if(!c) return [];
    if(c.down) return [{t:'row',sec:'chats',id:'down',el:domEl('div','ui-empty chat-down',t(CHAT_DOWN_KEYS[c.down]||'chat.unavailable'))}];
    const me=this._chatMe(),meId=me&&me.id;
    const out=[{t:'row',sec:'chats',id:'act',el:this._chatActEl()},
      {t:'row',sec:'chats',id:'h-rooms',el:domEl('div','chat-sub-h',t('chat.rooms'))}];
    const on=c.online||{};
    const nodes=new Set((on.nodes||[]).map(n=>n.fp));
    const people=(on.participants||[]).filter(p=>nodes.has(p.node));
    const groups=chatListGroups(this._chatRooms(),meId,id=>this._chatLastAt(id),people);
    this._chatRoomOrder=groups.open.map(r=>r.id).concat(groups.mine.filter(r=>r.kind==='direct').map(r=>r.id));
    if(!groups.open.length) out.push({t:'row',sec:'chats',id:'no-rooms',el:domEl('div','ui-empty chat-none',t('chat.no_rooms'))});
    for(const r of groups.open) out.push({t:'row',sec:'chats',id:'room:'+r.id,el:this._chatRoomRowEl(r,meId)});
    out.push({t:'row',sec:'chats',id:'h-online',el:domEl('div','chat-sub-h',t('chat.online'))});
    if(!(on.nodes||[]).length) out.push({t:'row',sec:'chats',id:'no-online',el:domEl('div','ui-empty chat-none',t('chat.no_online'))});
    for(const n of on.nodes||[]){
      out.push({t:'row',sec:'chats',id:'node:'+n.fp,el:this._chatNodeEl(n)});
      for(const p of people.filter(x=>x.node===n.fp)){
        out.push({t:'row',sec:'chats',id:'p:'+p.id,el:this._chatPersonEl(p,meId)});
      }
    }
    out.push({t:'row',sec:'chats',id:'h-mine',el:domEl('div','chat-sub-h',t('chat.mine'))});
    if(!groups.mine.length) out.push({t:'row',sec:'chats',id:'no-mine',el:domEl('div','ui-empty chat-none',t('chat.no_mine'))});
    for(const r of groups.mine) out.push({t:'row',sec:'chats',id:'mine:'+r.id,el:this._chatRoomRowEl(r,meId,true)});
    return out;
  }

  _chatLastAt(id){ return this._chatS().last(id)?.at||0 }

  _chatActEl(){
    const d=domEl('div','chat-act');
    d.appendChild(UIKit.button({icon:'plus',label:t('chat.new_group'),kind:'ghost',size:'sm',cls:'chat-new',
      title:TIP_CHAT_NEW_GROUP,onClick:e=>{e.stopPropagation();this.human._chatCreateAsk()}}));
    return d;
  }

  _chatRoomRowEl(r,meId,mine){
    const sel=this._chatRoomsSel&&this._chatRoomsSel.sel.has(r.id);
    const row=domEl('div','chat-row chat-room'+(mine?' chat-mine':'')+(r.joined?' joined':'')+(sel?' sel':'')+(this._chatS().alarmed(r.id)?' attn':''));
    row.dataset.room=r.id;
    row.title=this.human._chatRowTip(r,meId);
    row.appendChild(UIKit.icon(r.kind==='direct'?'message-square':'hash',{cls:'chat-row-icon'}));
    this._chatRowFill(row,chatRoomName(r,meId),r);
    row.addEventListener('click',e=>{ if(!this.human._chatRoomPick(r.id,e)) this._chatOpenRoom(r.id) });
    chatRowKeys(row);
    row.addEventListener('contextmenu',e=>this.human._chatRoomCtx(r.id,e));
    return row;
  }

  _chatRowFill(row,name,r){
    const main=domEl('div','chat-row-main'),last=r&&this.human._chatRowLast(r.id);
    main.appendChild(domEl('span','chat-row-name',name));
    if(last) main.appendChild(last);
    row.appendChild(main);
    if(!r) return;
    const n=this._chatS().unread(r.id);
    if(n) row.appendChild(domEl('span','chat-row-n ui-badge',String(n)));
    // CHAT_WINDOW_SRS FR-CW-23 (D-22): 들어간 방의 행에는 `⋯` 가 선다 — 나가기가 여기서도 된다.
    if(r.joined) row.appendChild(UIKit.button({icon:'ellipsis',kind:'ghost',size:'sm',cls:'chat-row-more',
      title:TIP_CHAT_ROOM_MORE,onClick:e=>{e.stopPropagation();const b=e.currentTarget.getBoundingClientRect();this.human._chatRoomMenu(r.id,{x:b.left,y:b.bottom})}}));
  }

  _chatNodeEl(n){
    const d=domEl('div','chat-node'+(n.online?'':' off')+(n.chatLow?' low':''));
    d.appendChild(domEl('span','chat-node-name',n.name||'?'));
    if(n.chatLow) d.appendChild(domEl('span','chat-node-low ui-badge',t('chat.node_low')));
    d.title=t(n.online?'chat.online':'chat.node_off')+' · '+String(n.fp||'');
    return d;
  }

  /** 참가자의 행이 그 참가자와의 개인채팅이다 (ALARM_CONTINUE_TOGGLE_SRS FR-TCN-61). 나에게는 걸 수 없다. */
  _chatPersonEl(p,meId){
    const r=p.id===meId?null:chatDirectOf(this._chatRooms(),p.id,id=>this._chatLastAt(id));
    const row=domEl('div','chat-row chat-person'+(p.online?'':' off')+(p.kind==='user'?' human':'')+(r&&this._chatS().alarmed(r.id)?' attn':''));
    row.title=p.label+' · '+chatShortId(p.id);
    this._chatRowFill(row,chatName(p.label,p.id,meId),r);
    if(p.kind==='user') row.firstChild.after(domEl('span','chat-row-sub',t('chat.human')+(p.id===meId?' · '+t('chat.me'):'')));
    if(r){
      row.dataset.room=r.id;
      row.addEventListener('contextmenu',e=>this.human._chatRoomCtx(r.id,e));
    }
    if(p.id!==meId&&(r||p.online)){
      row.addEventListener('click',()=>r?this._chatOpenRoom(r.id):this._chatDirect(p.id));
      chatRowKeys(row);
    }
    return row;
  }

  _chatPersonMenu(p,at){
    UIKit.menu([{id:'direct',icon:'message-square',label:t('chat.direct_open'),onClick:()=>this._chatDirect(p.id)}],{at,cls:'chat-menu'});
  }

  // ── 동작 ──────────────────────────────────────────────────────

  /** 실패는 토스트로 알리고 null 이다. */
  async _chatPost(op,body,what){
    const r=await apiPost('/api/chat/'+op,body);
    if(!r.ok){ Toast.show(apiErrText(r,what),'err'); return null }
    return r.data;
  }

  /** FR-PCH-83: 들어가지 않은 방이면 들어간 뒤 채팅 탭을 연다. 같은 방의 탭이 있으면 그리로 간다. */
  async _chatOpenRoom(id){
    const r=this._chatRoom(id);
    if(r&&!r.joined&&!(await this._chatPost('join',{room:id},t('chat.err_join')))) return;
    if(r&&!r.joined) await this._chatRestore();
    this.window._chatOpenTab(id);
  }

  /**
   * PEER_CHAT_SRS FR-PCH-83: 채팅 탭. `TAB_OPENERS` 가 부른다. run 탭과 같은 비-PTY 경로이며 `opts.roomId` 를 요구한다.
   * 같은 방의 탭이 이미 있으면 그리로 옮긴다. 탭을 닫아도 방에서 나가지 않는다 (§3.11).
   */
  _addChatTab(s, pn, opts) {
    if (!opts.roomId) { console.warn('[addTab] chat tab requires roomId'); return }
    const existing = findTabWhere(this.app.ws.windows, tab => tab.type === TAB_TYPE_CHAT && tab.roomId === opts.roomId);
    if (existing) {
      this.app.layout.tabAdd._revealTab(existing);
      this.app.render();
      this.app.wsSave.save();
      return;
    }
    const id = newEntityId();
    this.app.layout.tabAdd._pushTab(s, pn, { id, name: clampEntityName(opts.name || 'Chat'), type: TAB_TYPE_CHAT, roomId: opts.roomId }, true);
    this.app.render();
    this.app.wsSave.save();
    return { uuid: id };
  }

  // `_chatOpenTab` 은 `ChatWindow`(`chat-window.js`) 다 — 탭은 채팅 창에만 선다 (CHAT_WINDOW_SRS FR-CW-12).

  async _chatDirect(pid){
    const d=await this._chatPost('direct',{participant:pid},t('chat.err_direct'));
    if(!d||!d.room) return;
    await this._chatRestore();
    this.window._chatOpenTab(d.room.id);
  }

  /** FR-PCH-85: 보낸 글은 보낸 순간 대화에 넣는다. CHAT_COLLAB_SRS FR-CCB-54: send 가 돌려준 그 글이며, 같은 글의 방송은 id 로 겹치지 않는다. */
  /** ISSUE_TREE_CHAT_SRS FR-CUX-13: `call` 은 부른 상대의 참가자 id 들이다. 비면 싣지 않는다. */
  async _chatSend(roomId,text,call,images,reply){
    const refs=images||[];
    if(!text.trim()&&!refs.length) return false;
    const body={room:roomId,text};
    if(call&&call.length) body.call=call;
    if(refs.length) body.images=refs.map(x=>x.id);
    if(reply) body.reply=reply;
    const d=await this._chatPost('send',body,t('chat.err_send'));
    if(!d) return false;
    if(d.msg&&d.msg.id&&this._chatS().add(roomId,d.msg,true)){
      this.window._chatRepaint();
      this.app.chat.views?._chatViewsPaint(roomId);
    }
    return true;
  }

  async _chatLeave(roomId){
    if(!(await this._chatPost('leave',{room:roomId},t('chat.err_leave')))) return;
    this._chatHistDone?.delete(roomId);
    // CHAT_WINDOW_SRS FR-CW-31 (D-CW-4): 나가면 그 방의 탭도 닫힌다.
    if(this.window._chatCloseRoomTabs) this.window._chatCloseRoomTabs(roomId);
    await this._chatRestore();
  }
}

// PERF 3.4.9 (D-30): 채팅 탭의 본문은 `chat` 묶음이 그린다. 렌더러는 묶음이 실릴 때까지 자리표시를 둔다.
Screens.register('chatseen');
Screens.register('chat', { css: true, needs: ['mdlib', 'hljs'], i18n: true, tab: (at) => at.type === TAB_TYPE_CHAT });
