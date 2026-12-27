/**
 * FormRow — 설정 탭의 단순한 행 하나 (REFACTOR3_FE_SETTINGS_SRS FR-FES-2).
 *
 * 선언 `{key, id, kind, after?, guard?}` 하나가 리스너와 칠하기를 정한다. 종전에는 체크박스 8행과 숫자 6행이 같은
 * 모양을 `_init*` 마다 손으로 되풀이했다. 값의 읽기·쓰기는 `SETTINGS_ACCESS[key]` 의 get/set 이 하고(D-FES-1),
 * 자르는 것은 `clampSetting` 한 자리다.
 *
 *   check   바꾸면 set → after → 곧바로 저장
 *   number  치는 동안에는 적용도 저장도 하지 않는다. `change`(Enter·포커스를 옮김·화살표)에 자른 값으로 set → after →
 *           곧바로 저장한다(FR-UQF-129·144). 범위 밖이어서 맞췄으면 행 안에 알린다. `blur` 에 입력란을 쓰이는 값으로 고친다.
 *
 * confirm: (새 값, 지금 값) 을 받아 물어야 하면 약속을, 아니면 null 을 준다. 거절되면 값을 바꾸지 않는다. 기본값 단추도 지난다.
 * after: 행마다 다른 뒤처리(섹션이 `this`). guard: 포커스를 쥔 입력란은 칠하지 않는다 — 저장의 메아리나 다른 창의
 * 방송이 치는 중인 글자를 덮지 않게. 숫자 행 모두가 단다(REFACTOR3_FE_FIX_SRS FR-FFX-7).
 *   이전: 탭 폭 행만 가드가 있었다(D-FES-2) — 나머지 다섯은 입력 중에 방송을 받으면 글자가 쓰이는 값으로 바뀌었다(실측)
 *   새:   여섯 모두 가드. 포커스가 떠날 때(`blur`) 쓰이는 값으로 고친다
 */
function settingsStdMount(section,row,el){
  const line=el.closest('.ds-row,.set-row');
  if(!line||!line.firstElementChild) return null;
  const box=document.createElement('span');
  box.className='std';
  box.hidden=true;
  const mod=document.createElement('span');
  mod.className='std-mod';
  mod.textContent=t('settings.modified');
  const btn=document.createElement('button');
  btn.type='button';
  btn.className='ui-btn ui-btn-sm std-reset';
  btn.textContent=t('settings.reset_default');
  btn.title=t('settings.reset_default');
  box.append(mod,btn);
  line.firstElementChild.after(box);
  section.listen(btn,'click',()=>settingsStdReset(section,row));
  return box;
}

function settingsCommit(section,row,v,done){
  const d=row.decl;
  const put=()=>{
    SETTINGS_ACCESS[d.key].set.call(row.app,v);
    if(d.after) d.after.call(section);
    done(true);
  };
  const asked=d.confirm?d.confirm.call(section,v,row.value()):null;
  if(!asked) return put();
  asked.then(ok=>ok?put():done(false));
}

function settingsStdReset(section,row){
  const d=row.decl, app=row.app;
  settingsCommit(section,row,SETTINGS_BY_KEY[d.key].def,ok=>{
    if(ok) app.settings.apply.saveSettings();
    app.settings.paint();
    if(ok&&d.confirm) row.el.focus();
  });
}

function settingsStdPaint(row){
  if(row.std) row.std.hidden=!settingModified(row.decl.key,row.value());
}

class FormRow {
  constructor(decl){
    this.decl=decl;
    this.el=null;
    this.app=null;
    this.std=null;
    this.note=null;
  }

  bind(section){
    const d=this.decl;
    this.app=section.app;
    this.el=document.getElementById(d.id);
    const el=this.el;
    if(!el) return this;
    this.std=settingsStdMount(section,this,el);
    const app=this.app;
    const set=v=>SETTINGS_ACCESS[d.key].set.call(app,v);
    const after=()=>{ if(d.after) d.after.call(section) };
    if(d.kind==='check'){
      section.listen(el,'change',()=>{
        set(el.checked);
        after();
        settingsStdPaint(this);
        app.settings.apply.saveSettings();
      });
    }else if(d.kind==='number'){
      this.note=this._mountNote();
      section.listen(el,'input',()=>this._noteClamped(false));
      section.listen(el,'change',()=>this._commit(section));
      section.listen(el,'blur',()=>{
        // 잘린 사실이 **보여야** 사용자가 왜 그 값인지 안다 (FR-TBW-4).
        el.value=String(this.value());
      });
    }
    return this;
  }

  _mountNote(){
    const line=this.el.closest('.ds-row');
    if(!line) return null;
    const note=document.createElement('span');
    note.className='set-note';
    note.setAttribute('role','status');
    this.el.before(note);
    return note;
  }

  _noteClamped(on){
    if(!this.note) return;
    const {min,max}=SETTINGS_BY_KEY[this.decl.key];
    this.note.textContent=on?t('settings.clamped',{min,max}):'';
  }

  _commit(section){
    const d=this.decl, el=this.el, raw=el.value, v=clampSetting(d.key,raw);
    const clamped=raw!==''&&Math.round(Number(raw))!==v;
    settingsCommit(section,this,v,ok=>{
      el.value=String(this.value());
      settingsStdPaint(this);
      this._noteClamped(ok&&clamped);
      if(ok) this.app.settings.apply._saveSettingsNow(d.id);
    });
  }

  /** 지금 쓰이는 값. 블롭에 한 번도 실리지 않은 키는 표의 기본값이다. */
  value(){
    const v=SETTINGS_ACCESS[this.decl.key].get.call(this.app);
    return v??SETTINGS_BY_KEY[this.decl.key].def;
  }

  paint(){
    const el=this.el;
    if(!el) return;
    if(this.decl.kind==='check') el.checked=!!this.value();
    else if(!(this.decl.guard&&el===document.activeElement)){
      el.value=String(this.value());
      this._noteClamped(false);
    }
    settingsStdPaint(this);
  }
}
