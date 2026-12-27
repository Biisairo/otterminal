/**
 * ShortcutsSection — Settings ▸ Shortcuts (REFACTOR3_FE_SETTINGS_SRS 8d, 옛 `app-settings-keys.js`).
 *
 * 목록을 그리고, 한 줄을 누르면 새 조합의 **녹화**에 들어간다. 입력 바인딩(`ui/input-binding.js`)은 녹화 중인 키를
 * 가로채 `recordKey` 로 넘기기만 한다 — 녹화 중인 동작 이름은 그쪽이 읽으므로 App 의 `recording` 에 둔다.
 * 녹화는 단추가 포커스를 잃으면 끝난다(FR-UQF-130).
 */
const SC_FKEY_RE=/^F\d{1,2}$/;
const SC_TERM_CTRL_RE=/^(Key[A-Z]|Bracket(Left|Right)|Backslash|Space)$/;
const SC_BROWSER_RE=/^Key[TNW]$/;

class ShortcutsSection extends SettingsSection {
  constructor(app){
    super(app,'shortcuts');
    this._keys=new Map();
  }

  /** 설정을 열 때 — 목록을 지금 값으로 다시 그린다. */
  onOpen(){ this._renderShortcutList() }

  _renderShortcutList(){
    const el=document.getElementById('sc-list');if(!el)return;
    this._cancelRecording();
    el.innerHTML='';
    this._keys.clear();
    const groups=[
      {label:t('keys.group_window'),keys:['windowNext','windowPrev','newWindow','closeWindow']},
      // FR-M9-25: 보던 자리 오가기. 창 묶음 바로 아래다 — 창을 넘나드는 일이다.
      {label:t('keys.group_focus_nav'),keys:['focusBack','focusForward']},
      {label:t('keys.group_tab'),keys:['tabNext','tabPrev','newTab','closeTab','tabReopen']},
      {label:t('keys.group_pane'),keys:['paneUp','paneDown','paneLeft','paneRight']},
      // FR-WSL-51: 창 **안**의 분할과 창 **밖**의 슬롯은 다른 것이다 (§7 R-3).
      // 같은 그룹에 두되 라벨이 그 차이를 말한다.
      {label:t('keys.group_split'),keys:['splitH','splitV','slotAdd','slotRemove','slotPrev','slotNext']},
      // PANEL_SHORTCUTS_SRS FR-PSC-5: 작업 패널의 진입점.
      {label:t('keys.group_panel'),keys:['bgToggle','agentsToggle','sidebarToggle','panelFocus','attnNext']},
      {label:t('keys.group_term'),keys:['cmdPrev','cmdNext','termClear']},
      {label:t('keys.group_reload'),keys:['softReload']},
      {label:t('keys.group_help'),keys:['shortcutsHelp','commandPalette']},
      // EDITOR_GIT_UX_SRS FR-EKB-5: 편집기의 검색 셋. 좁은 것부터 넓은 것으로
      // 늘어놓는다 — 파일 안 → 파일 이름 → 파일 내용 전체.
      {label:t('keys.group_ed_search'),keys:['edFindInFile','edQuickOpen','edGrep']},
      // `DOC-3` (M5): 이 넷은 기본값이 있는데 **어느 그룹에도 없었다.** 그래서
      // Settings ▸ Shortcuts 에 뜨지 않았고, 뜨지 않으면 바꿀 수 없다 —
      // `shortcuts.md` 첫 줄의 "모든 앱 단축키는 커스터마이징 가능합니다" 가
      // 그 순간 거짓이 된다. `scripts/check-shortcuts-docs.sh` 가 재발을 막는다.
      {label:t('keys.group_ed_nav'),keys:['edGotoDef','edFindRefs','edGotoLine']},
      {label:t('keys.group_ed_edit'),keys:['edSave','edSaveAll']},
      // FR-SBT-21·30: 직행 키는 서술자 배열에서 파생한다 — 탭이 늘어도 이 목록을
      // 손으로 늘리지 않는다.
      {label:t('keys.group_sidebar_tabs'),keys:SB_TAB_DEFS.slice(0,SB_JUMP_MAX).map((d,i)=>sbTabAction(i))},
    ];
    for(const g of groups){
      const title=document.createElement('div');title.className='sc-group-title';title.textContent=g.label;
      el.appendChild(title);
      for(const k of g.keys){
        this._keys.set(k,this._mountRow(el,k));
      }
    }
    this._paintKeys();
  }

  _mountRow(el,k){
    const row=domEl('div','sc-row');
    const btn=document.createElement('button');btn.className='ui-key sc-key';
    btn.dataset.action=k;
    // FR-TIP-1: 키 조합이 라벨이므로 **누르면 무슨 일이 나는지**는 라벨에 없다.
    btn.title=t('tip.shortcut_rebind');
    btn.addEventListener('click',()=>this._record(k));
    btn.addEventListener('blur',()=>this._cancelRecording());
    const clr=UIKit.button({icon:'x',title:t('keys.clear'),kind:'ghost',size:'sm'});
    clr.classList.add('sc-clear');
    clr.addEventListener('click',()=>this._assign(k,''));
    const rst=UIKit.button({icon:'list-restart',title:t('tip.shortcut_reset'),kind:'ghost',size:'sm'});
    rst.classList.add('sc-reset');rst.dataset.action=k;
    rst.addEventListener('click',()=>this._assign(k,SHORTCUT_DEFAULTS[k]||''));
    const btns=domEl('div','sc-btns');
    btns.append(btn,clr,rst);
    const note=domEl('div','sc-note');
    note.setAttribute('role','status');
    row.append(domEl('span','',SHORTCUT_LABELS[k]),btns,note);
    el.appendChild(row);
    return {btn,clr,rst,note};
  }

  paint(){
    super.paint();
    if(!this.app.recording) this._paintKeys();
  }

  _paintKeys(){
    for(const [k,r] of this._keys){
      const s=shortcuts[k]||'', twins=this._overlaps(k,s);
      r.btn.classList.remove('recording');
      r.btn.textContent=keyLabel(s);
      r.clr.disabled=!s;
      r.rst.disabled=s===(SHORTCUT_DEFAULTS[k]||'');
      r.note.textContent=twins.length?t('keys.overlap',{names:this._names(twins)}):'';
    }
  }

  _names(actions){ return actions.map(a=>SHORTCUT_LABELS[a]).join(', ') }

  _overlaps(k,s){
    if(!s) return [];
    const p=parseShortcut(s), base={altKey:p.alt,shiftKey:p.shift,code:p.code};
    const presses=p.mod?[{...base,ctrlKey:true,metaKey:false},{...base,ctrlKey:false,metaKey:true}]
      :[{...base,ctrlKey:p.ctrl,metaKey:p.meta}];
    return Object.keys(SHORTCUT_LABELS).filter(a=>a!==k&&presses.some(e=>matchShortcut(e,shortcuts[a])));
  }

  _record(k){
    this._cancelRecording();
    const {btn,note}=this._keys.get(k);
    btn.focus();
    this.app.recording=k;
    btn.textContent=t('keys.press_key');
    btn.classList.add('recording');
    note.textContent='';
  }

  recordKey(e){
    const k=this.app.recording;
    if(e.code==='Escape') return this._cancelRecording();
    if(MOD_CODES.has(e.code)) return;
    const mod=e.ctrlKey||e.altKey||e.metaKey;
    if(!mod&&!SC_FKEY_RE.test(e.code)){
      this._keys.get(k).note.textContent=t('keys.need_mod');
      return;
    }
    this._cancelRecording();
    const warn=[];
    if(e.ctrlKey&&!e.altKey&&!e.metaKey&&!e.shiftKey&&SC_TERM_CTRL_RE.test(e.code)) warn.push(t('keys.warn_term'));
    if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&SC_BROWSER_RE.test(e.code)) warn.push(t('keys.warn_browser'));
    this._assign(k,fmtShortcut(e),warn);
  }

  async _assign(k,s,warn=[]){
    const twins=s===shortcuts[k]?[]:this._overlaps(k,s);
    if((warn.length&&s!==shortcuts[k])||twins.length){
      const msg=[twins.length?t('keys.taken',{key:keyLabel(s),names:this._names(twins),action:SHORTCUT_LABELS[k]}):'',
        ...warn.map(w=>keyLabel(s)+' — '+w)].filter(Boolean).join('\n');
      const ok=await UIKit.ask({msg,escValue:false,actions:[
        {label:t(twins.length?'keys.replace':'keys.assign_anyway'),kind:'danger',cls:'confirm-ok',tip:t('keys.assign_tip'),value:true,default:true},
        {label:t('core.cancel'),cls:'confirm-cancel',tip:t('srv.cancel_tip'),value:false},
      ]});
      if(!ok) return;
      for(const a of this._overlaps(k,s)) shortcuts[a]='';
    }
    shortcuts[k]=s;
    this._paintKeys();
    I18N.applyShortcuts(document);
    this.app.settings.apply.saveSettings();
  }

  _cancelRecording(){
    if(!this.app.recording) return;
    this.app.recording=null;
    this._paintKeys();
  }
}
