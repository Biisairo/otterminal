const TERM_MENU_COPY=t('core.term_menu_copy');
const TERM_MENU_PASTE=t('core.term_menu_paste');
const TERM_MENU_SELECT_ALL=t('core.term_menu_select_all');
const TERM_MENU_FIND=t('core.term_menu_find');
const TERM_MENU_COPY_NO=t('core.term_menu_copy_no');
const TERM_MENU_PASTE_NO=t('core.term_menu_paste_no');
const TERM_MENU_PASTE_DENIED=t('core.term_menu_paste_denied');
const TERM_CLEAR_API='/api/tools/clear';

Object.assign(TerminalTool.prototype, {
  /**
   * CONTEXT_MENU_UNIFY_SRS FR-CMU-10 (`FUI-17`): 본문의 컨텍스트 메뉴. 복사는
   * `ClipboardWriter.copyWithToast`(세 단 폴백), 붙여넣기는 `pasteText`. 못 하는 것은
   * 감추지 않고 사유를 든다 — 권한이 없는 붙여넣기는 조용히 실패하지 않는다
   * (D-CMU-3).
   */
  _openMenu(at){
    if(!this.term||this._exited) return;
    const sel=this._selText(), view=this.history.view||this.term;
    const canRead=!!(navigator.clipboard&&navigator.clipboard.readText);
    UIKit.menu([
      {id:'copy',label:TERM_MENU_COPY,disabled:sel?false:TERM_MENU_COPY_NO,onClick:()=>ClipboardWriter.copyWithToast(sel)},
      {id:'paste',label:TERM_MENU_PASTE,disabled:canRead?false:TERM_MENU_PASTE_NO,onClick:()=>{
        navigator.clipboard.readText().then(text=>{if(text)this.pasteText(text)},()=>Toast.show(TERM_MENU_PASTE_DENIED,'err'));
      }},
      {id:'selectAll',label:TERM_MENU_SELECT_ALL,onClick:()=>view.selectAll()},
      {sep:true},
      {id:'find',label:TERM_MENU_FIND,onClick:()=>{if(window.app&&app.tool?.search.toggleSearch)app.tool.search.toggleSearch()}},
      {id:'clear',label:t('term.menu_clear'),onClick:()=>this.clearScreen()},
      {id:'newTab',label:TAB_MENU_NEW,onClick:()=>{if(window.app&&app.layout?.tabOps.addTabFocused)app.layout.tabOps.addTabFocused()}},
    ],{at,cls:'term-menu'});
  },

  osc52TooBig(){ Toast.show(t('term.osc52_too_big'),'err',TOAST_ERR_MS) },

  async clearScreen(){
    if(!this.term||this._exited) return;
    const r=await apiPost(TERM_CLEAR_API,{id:this.id});
    if(!r.ok){ Toast.show(t(r.status===409?'term.clear_busy':'term.clear_fail'),'err',TOAST_ERR_MS); return }
    if(this.history.view) this.history.close();
    this.focus();
  },

  _wireDown(){
    const b=UIKit.button({icon:'arrow-down',title:t('term.to_bottom'),cls:'tp-down',onClick:()=>{ this.term.scrollToBottom(); this.focus() }});
    b.hidden=!this._isUp();
    b.addEventListener('mousedown',e=>e.preventDefault());
    this.el.appendChild(b);
    this.term.onRender(()=>{ if(b.hidden===this._isUp()){ b.hidden=!b.hidden; b.classList.remove('new') } });
    this.term.onWriteParsed(()=>{ if(!b.hidden) b.classList.add('new') });
  },

  _openLink(uri){
    if(!/^https?:/i.test(uri)){ Toast.show(t('term.link_unsupported',{url:uri}),'err',TOAST_ERR_MS); return }
    const body=document.createElement('div');
    body.className='openurl-ask';
    const lead=document.createElement('div'); lead.className='openurl-lead'; lead.textContent=t('term.link_lead');
    const addr=document.createElement('div'); addr.className='openurl-addr'; addr.textContent=uri;
    body.append(lead,addr);
    const m=UIKit.modal({title:t('term.link_title'),boxCls:'ui-modal-lg',body,actions:[
      {label:t('core.cancel')},
      {label:t('term.link_open'),kind:'primary',onClick:()=>window.open(uri,'_blank','noopener')},
    ]});
    document.body.appendChild(m.el);
  },
});
