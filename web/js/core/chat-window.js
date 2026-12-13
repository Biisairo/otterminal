/**
 * Otterminal — 채팅 (CHAT_WINDOW_SRS FR-CW-1~31, 사용자 결정 D-7·D-CW-1~6).
 *
 * `ChatWindow` 는 `ChatController` 의 부품이다(`chat.window`, REFACTOR3_FE_APPCTL_SRS 9c).
 *
 * PERF 3.4.12.10 (D-47): 이 파일은 부팅 껍데기다. 채팅 목록
 * 그리기는 여기 있고, 방 탭의 본체는 `chat` 묶음의 `chat-window-open.js` 가 이 원형에 바꿔 단다. 채팅 목록은 묶음이
 * 실린 뒤에 그린다 — 목록의 행이 사람 명령(`ChatHuman`, 같은 묶음)을 동기로 부른다.
 *
 * 로드 순서 계약: `chat-controller.js` 뒤.
 */

class ChatWindow extends Controller {
  // ── 메인 패널의 `채팅` 탭 (FR-CW-21) ──────────────────────────

  /** 채팅 목록과 탭 배지를 다시 그린다. 채팅 상태가 바뀌는 자리가 부른다. */
  _chatRepaint(){
    this.chatPanelRender();
    if(this.app._sbUpdateBadges) this.app._sbUpdateBadges();
  }

  chatPanelRender(){
    const host=document.getElementById('chat-list');
    const panel=document.getElementById(CHAT_PANEL_ID);
    if(!host||!panel||panel.hidden) return;
    if(!Screens.ready('chat')){ Screens.load('chat').then(()=>this.chatPanelRender(),()=>{}); return }
    const items=this.app.chat._chatItems();
    if(!items.length) items.push({id:'empty',el:domEl('div','ui-empty chat-none',t('chat.empty'))});
    reconcileList(host,items,{key:it=>it.id,sig:it=>it.el.outerHTML,build:it=>it.el});
  }

  _chatOpenTab(...a){ return Screens.call('chat',this,'_chatOpenTab',a) }
  _chatCloseRoomTabs(...a){ return Screens.call('chat',this,'_chatCloseRoomTabs',a) }
}
