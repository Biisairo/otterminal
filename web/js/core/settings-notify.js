/**
 * NotifySection — Settings ▸ Notify (REFACTOR3_FE_SETTINGS_SRS 8b).
 *
 * 데스크톱 알림·소리 두 스위치는 기기별 값이고(`attnDesktop`·`attnSound`), 판 확인은 **이 행만 `/api/update` 로
 * 간다**(UPDATE_NOTICE_SRS D-UPD-2). 저장 경로가 다른 세 행이라 `FormRow` 로 맞추지 않는다(FR-FES-4). 알림 센터의
 * 배지·해제 입구는 설정이 아니므로 `initAttn` 에 남는다.
 */
const ALARM_KINDS=[
  ['done',()=>t('tg.kind_done')],
  ['error',()=>t('tg.kind_error')],
  ['question',()=>t('tg.kind_question')],
  ['permission',()=>t('tg.kind_permission')],
  ['waiting',()=>t('tg.kind_waiting')],
];

function alarmKindRows(section,box,prefix,onPick){
  return ALARM_KINDS.map(([key,label])=>{
    const sw=domEl('input','ui-switch');
    sw.type='checkbox'; sw.id=prefix+key;
    const row=domEl('label','ds-row');
    row.append(domEl('span','',label()),sw);
    box.append(row);
    section.listen(sw,'change',()=>onPick(key,sw.checked));
    return {key,sw};
  });
}

class NotifySection extends SettingsSection {
  constructor(app){ super(app,'notify') }

  init(){
    const app=this.app;
    const dt=document.getElementById('attn-desktop');
    if(dt){
      this.listen(dt,'change',()=>{
        if(dt.checked&&this._desktopDenied()){ this._paintDesktop(); return }
        if(dt.checked&&typeof Notification!=='undefined'&&Notification.permission==='default'){
          Notification.requestPermission().then(p=>{
            if(p!=='granted') app.attnDesktop=false;
            this._paintDesktop();
          });
        }
        app.attnDesktop=dt.checked;
        this._paintDesktop();
      });
    }
    // TLS-1: 동작할 수 없는 환경이면 **끄고 사유를 말한다.**
    app.attn._attnSecurityNotice();
    const body=document.getElementById('attn-detail');
    if(body){
      body.checked=app.attnDetail;
      this.listen(body,'change',()=>{app.attnDetail=body.checked});
    }
    const sd=document.getElementById('attn-sound');
    if(sd){
      sd.checked=app.attnSound;
      this.listen(sd,'change',()=>{app.attnSound=sd.checked; this._paintKinds()});
    }
    this._mountKinds();
    this._mountCmdAlarm(sd);
    this.bindRows([{key:'cmdAlarmSec',id:'ds-cmdalarm',kind:'number',guard:true}]);
    this.paint();
    this._initUpdateCheck();
  }

  onTab(){ this._paintDesktop() }

  paint(){
    super.paint();
    this._paintDesktop();
  }

  _desktopDenied(){
    return !this.app.attnDesktopBlocked&&typeof Notification!=='undefined'&&Notification.permission==='denied';
  }

  _paintDesktop(){
    const dt=document.getElementById('attn-desktop'), why=document.getElementById('attn-denied');
    if(!dt) return;
    const denied=this._desktopDenied();
    dt.checked=this.app.attnDesktop&&!denied&&!this.app.attnDesktopBlocked;
    this._paintKinds();
    if(!why) return;
    why.hidden=!denied;
    why.textContent=denied?t('settings.notify_denied'):'';
  }

  _mountKinds(){
    const box=document.getElementById('attn-kinds'), hint=document.getElementById('attn-kinds-hint');
    if(hint) hint.textContent=t('settings.attn_kinds_hint');
    if(!box) return;
    this._kinds=alarmKindRows(this,box,'attn-kind-',(key,on)=>{
      const off=this.app.attnKindsOff.filter(k=>k!==key);
      this.app.attnKindsOff=on?off:[...off,key];
    });
  }

  _paintKinds(){
    if(!this._kinds) return;
    const off=this.app.attnKindsOff;
    const silent=!['attn-desktop','attn-sound'].some(id=>document.getElementById(id)?.checked);
    for(const {key,sw} of this._kinds){ sw.checked=!off.includes(key); sw.disabled=silent }
  }

  _mountCmdAlarm(sound){
    const above=sound&&sound.closest('.ds-row');
    if(!above) return;
    const {min,max}=SETTINGS_BY_KEY.cmdAlarmSec;
    const row=domEl('div','ds-row');
    const input=domEl('input','ds-num');
    Object.assign(input,{type:'number',id:'ds-cmdalarm',min,max});
    input.setAttribute('aria-label',t('settings.cmd_alarm'));
    row.append(domEl('span','',t('settings.cmd_alarm')),input);
    above.after(row,domEl('div','ds-hint',t('settings.cmd_alarm_hint')));
  }

  /**
   * FR-UPD-15: 판 확인 체크박스. **이 값만 `/api/settings` 가 아니라 `/api/update` 로 간다** (D-UPD-2) — 서버가
   * 읽어야 하는 값이고, 설정 블롭은 서버가 해석하지 않는다 (D-CFG-1).
   *
   * 판 확인이 없는 서버(503)에서는 행을 감춘다 — 감추고 칠하는 것은 `_updateRender` 다. 누를 수 없는 것을
   * 보여 주는 것은 고장으로 읽힌다.
   */
  _initUpdateCheck(){
    const cb=document.getElementById('ds-update-check');
    if(!cb) return;
    const app=this.app;
    this.listen(cb,'change',()=>{
      const on=cb.checked;
      apiPut('/api/update',{enabled:on}).then(r=>{
        if(r.ok&&r.data){ app._update=r.data; app.update._updateRender(); return }
        // 서버가 받지 못했다. 화면만 바뀐 채로 두면 껐다고 믿게 된다 —
        // 그것이 §1.2 가 막으려는 거짓말이다.
        cb.checked=!on;
      });
    });
  }
}
