const TERM_MENU_COPY=t('core.term_menu_copy');
const TERM_MENU_PASTE=t('core.term_menu_paste');
const TERM_MENU_SELECT_ALL=t('core.term_menu_select_all');
const TERM_MENU_FIND=t('core.term_menu_find');
const TERM_MENU_COPY_NO=t('core.term_menu_copy_no');
const TERM_MENU_PASTE_NO=t('core.term_menu_paste_no');
const TERM_MENU_PASTE_DENIED=t('core.term_menu_paste_denied');

Object.assign(TerminalTool.prototype, {
  /**
   * CONTEXT_MENU_UNIFY_SRS FR-CMU-10 (`FUI-17`): 본문의 컨텍스트 메뉴. 복사는
   * `TermClipboard.write`(세 단 폴백), 붙여넣기는 xterm 의 `paste`. 못 하는 것은
   * 감추지 않고 사유를 든다 — 권한이 없는 붙여넣기는 조용히 실패하지 않는다
   * (D-CMU-3).
   */
  _openMenu(at){
    if(!this.term||this._exited) return;
    const sel=this.term.hasSelection()?this.term.getSelection():'';
    const canRead=!!(navigator.clipboard&&navigator.clipboard.readText);
    UIKit.menu([
      {id:'copy',label:TERM_MENU_COPY,disabled:sel?false:TERM_MENU_COPY_NO,onClick:()=>TermClipboard.write(sel,this.id)},
      {id:'paste',label:TERM_MENU_PASTE,disabled:canRead?false:TERM_MENU_PASTE_NO,onClick:()=>{
        navigator.clipboard.readText().then(text=>{if(text)this.term.paste(text)},()=>Toast.show(TERM_MENU_PASTE_DENIED,'err'));
      }},
      {id:'selectAll',label:TERM_MENU_SELECT_ALL,onClick:()=>this.term.selectAll()},
      {sep:true},
      {id:'find',label:TERM_MENU_FIND,onClick:()=>{if(window.app&&app.tool?.search.toggleSearch)app.tool.search.toggleSearch()}},
      {id:'newTab',label:TAB_MENU_NEW,onClick:()=>{if(window.app&&app.layout?.tabOps.addTabFocused)app.layout.tabOps.addTabFocused()}},
    ],{at,cls:'term-menu'});
  },
});
