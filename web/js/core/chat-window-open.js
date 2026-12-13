/**
 * Otterminal — 채팅 방 탭 (CHAT_WINDOW_SRS FR-CW-12·31, WINDOW_UNIFY_SRS FR-WSU-40·41, PERF 3.4.12.10). `chat` 묶음이다.
 *
 * 부팅의 `ChatWindow`(`chat-window.js`) 원형에 방 탭 열고 닫기를 바꿔 단다. 부팅 껍데기의 자리표시는 이
 * 묶음을 실은 뒤 여기로 넘긴다(`Screens.call`). 채팅 목록 그리기는 부팅에 남는다.
 */
Object.assign(ChatWindow.prototype,{

  _chatOpenTab(id){
    const r=this.app.chat._chatRoom(id),me=this.app.chat._chatMe();
    const found=findTabWhere(this.app.ws.windows,tab=>tab.type===TAB_TYPE_CHAT&&tab.roomId===id);
    if(found) this.app.layout.tabAdd._revealTab(found);
    else{
      const at=this.app.editor.pane.edTarget();
      if(!at) return;
      const pn=findPane(at.w.layout,at.rid);
      this.app.layout.tabAdd._pushTab(at.w,pn,{id:newEntityId(),name:clampEntityName(r?chatRoomTitle(r,me&&me.id):'Chat'),type:TAB_TYPE_CHAT,roomId:id},true);
      this.app.mobile.mobileShowPane(at.rid);
    }
    this.app.render();
    this.app.wsSave.save();
    if(this.app.mobile.nav.actSheetLeave) this.app.mobile.nav.actSheetLeave();
    if(this.app.isMobile&&this.app.drawerOpen) this.app.mobile._toggleDrawer(false);
  },

  _chatCloseRoomTabs(roomId){
    for(const w of this.app.ws.windows){
      if(!w||!w.layout) continue;
      for(const p of panesOf(w.layout).slice())
        for(const tab of (p.tabs||[]).slice())
          if(tab.type===TAB_TYPE_CHAT&&tab.roomId===roomId) this.app.layout.tabOps.closeTab(p.id,tab.id,w.id);
    }
  },
});
