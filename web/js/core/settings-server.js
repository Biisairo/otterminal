/**
 * Otterminal — 설정창의 **Server 구역** (HOT_REBIND_SRS FR-HRB-40·43·44).
 *
 * 포트와 expose 를 서버를 끄지 않고 바꾼다. 바꾸기는 루프백 화면에서만 된다 (FR-HRB-21) —
 * 같은 망의 화면은 값을 볼 수만 있다. 포트가 바뀌면 이 화면은 새 주소로 이사하고(FR-HRB-26),
 * 새 주소의 화면이 새 값을 보인다 (FR-HRB-44).
 *
 * REFACTOR3_FE_SETTINGS_SRS 8c: 읽은 값(`_srv`)은 이 섹션이 든다. 이사(`_onServerMoving`, 채널 `cmd` 의 `server_moving` 포함)는 설정 창을
 * 열지 않아도 가야 하므로 부팅의 `SettingsController` 가 진다 (PERF D-41).
 */

/** server.json 값의 출처(`GET /api/server/bind` 의 source) → 문구 키. */
const SRV_SOURCE_KEY={file:'srv.src_file',default:'srv.src_default'};

const SRV_INSTALL_WHY={build_dir:'srv.why_build_dir',no_asset:'srv.why_no_asset',not_writable:'srv.why_not_writable',
  appimage_unknown:'srv.why_appimage_unknown'};
const SRV_RESTART_WHY={kills_daemon:'srv.why_kills_daemon',supervisor_unknown:'srv.why_supervisor_unknown'};
const SRV_DEV_VERSION='dev';
const SRV_GO_ACCESS='access';

function srvUpdateState(u){
  const i=u.install||{};
  if(i.busy) return {text:t('srv.upd_installing')};
  if(i.error) return {text:t('srv.upd_install_fail',{error:i.error}),bad:true};
  if(i.installed) return {text:t('srv.upd_installed',{version:i.installed})};
  if(u.checking) return {text:t('srv.upd_checking')};
  if(u.blocked) return {text:t('srv.upd_blocked')};
  if(u.failed) return {text:t('srv.upd_check_fail',{error:u.error||''}),bad:true};
  if(!u.latest) return {text:''};
  if(u.current===SRV_DEV_VERSION) return {text:t('srv.upd_dev',{version:u.latest})};
  return {text:t(u.newer?'srv.upd_newer':'srv.upd_latest',{version:u.latest})};
}

class ServerSection extends SettingsSection {
  constructor(app){ super(app,'server') }

  _srvPaint(v=this._srv){
    if(!v||!document.getElementById('srv-now')) return;
    const h=v.host.includes(':')?'['+v.host+']':v.host;
    document.getElementById('srv-now').textContent=h+':'+v.port;
    const src=v.source||{};
    const srcText=(k)=>t(SRV_SOURCE_KEY[k]||SRV_SOURCE_KEY.default);
    document.getElementById('srv-source').textContent=t('srv.source',{host:srcText(src.host),port:srcText(src.port)});
    document.getElementById('srv-port').value=String(v.port);
    document.getElementById('srv-expose').checked=!!v.expose;
    document.getElementById('srv-local').hidden=!!v.local;
    this._srvApplyPaint();
  }

  _srvApplyPaint(){
    const v=this._srv, btn=document.getElementById('srv-apply');
    if(!v||!btn) return;
    const on=!!v.local&&!!this._srvChanges();
    btn.disabled=!on;
    btn.classList.toggle('ui-btn-primary',on);
    this.app.settings.saveState._saveBtnsPaint();
  }

  _loadServerPanel(){
    return statusRun(document.getElementById('srv-status'),{fail:t('srv.read_fail')},async()=>{
      const r=await apiGet('/api/server/bind');
      if(r.ok&&r.data){ this._srv=r.data; this._srvPaint() }
      return r;
    });
  }

  /** 바뀐 값만 담는다. 바뀐 것이 없으면 null. */
  _srvChanges(){
    const v=this._srv;
    if(!v) return null;
    const body={};
    const port=document.getElementById('srv-port').value.trim();
    if(port!==String(v.port)) body.port=Number(port||NaN);
    const expose=document.getElementById('srv-expose').checked;
    if(expose!==!!v.expose) body.expose=expose;
    return Object.keys(body).length?body:null;
  }

  _srvPortRefused(body){
    if(!('port' in body)) return false;
    const el=document.getElementById('srv-port'), min=Number(el.min), max=Number(el.max);
    const bad=!(Number.isInteger(body.port)&&body.port>=min&&body.port<=max);
    settingsBad(el,bad);
    if(bad) statusRun(document.getElementById('srv-status'),{},async()=>settingsRefuse(t('srv.port_bad',{min,max})));
    return bad;
  }

  async _srvAsk(body,aclOn){
    const parts=[];
    if('port' in body) parts.push(t('srv.confirm_move',{port:body.port}));
    if(body.expose===false) parts.push(t('srv.confirm_expose_off'));
    if(!body.expose) return this._srvConfirm(parts.join('\n\n'),t('srv.apply'),t('srv.apply_tip'));
    parts.push(t(aclOn?'srv.confirm_expose_acl':'srv.confirm_expose_open'));
    const go=await this._srvConfirm(parts.join('\n\n'),t('srv.apply'),t('srv.apply_tip'),
      aclOn?[]:[{label:t('srv.open_access'),tip:t('srv.open_access_tip'),value:SRV_GO_ACCESS}]);
    if(go!==SRV_GO_ACCESS) return go;
    this.app.settings.view.box.querySelector('.mtab[data-tab="access"]').click();
    return false;
  }

  async _srvAclOn(){
    const r=await apiGet('/api/access');
    return !!(r.ok&&r.data&&r.data.enabled);
  }

  async _srvApply(){
    const v=this._srv;
    const body=this._srvChanges();
    if(!v||!v.local||!body||this._srvPortRefused(body)) return;
    const aclOn=body.expose?await this._srvAclOn():false;
    if(!await this._srvAsk(body,aclOn)) return;
    const st=document.getElementById('srv-status');
    const done=await statusRun(st,{pending:t('srv.applying'),ok:t('core.saved'),fail:t('srv.apply_fail')},async()=>{
      const r=await apiPost('/api/server/bind',body);
      if(!r.ok||!r.data) return r;
      if(String(r.data.port)!==String(v.port)){ this.app.settings._onServerMoving({port:r.data.port}); return r }
      this._srv={...v,warning:'',...r.data};
      this._srvPaint();
      return r;
    });
    if(done&&this._srv.warning) st.textContent=t(aclOn?'srv.exposed_acl':'srv.exposed_open');
  }

  _updPaint(){
    const u=this.app._update;
    const $=(id)=>document.getElementById(id);
    if(!$('srv-version')) return;
    $('srv-version-row').hidden=!u;
    $('srv-upd-row').hidden=!u;
    $('srv-restart-row').hidden=!(u&&u.restart);
    this._srvWhy('srv-upd-why',SRV_INSTALL_WHY,u&&u.install);
    this._srvWhy('srv-restart-why',SRV_RESTART_WHY,u&&u.restart);
    if(!u) return;
    const i=u.install, busy=!!((i&&i.busy)||(u.restart&&u.restart.busy));
    $('srv-version').textContent=u.current===SRV_DEV_VERSION?t('srv.version_dev'):u.current;
    this._srvSay('srv-upd-state',srvUpdateState(u));
    $('srv-upd-check').disabled=busy||!!u.checking||!!u.blocked;
    const wanted=!!u.latest&&(u.newer||u.current===SRV_DEV_VERSION)&&(i&&i.installed)!==u.latest;
    $('srv-upd-install').hidden=!i||!wanted;
    $('srv-upd-install').textContent=t('srv.upd_install',{version:u.latest||''});
    $('srv-upd-again').hidden=!i;
    for(const id of ['srv-upd-install','srv-upd-again']) $(id).disabled=busy||!(i&&i.ok);
    if(u.restart) this._restartPaint(u.restart,busy);
  }

  _srvSay(id,{text,bad}){
    const el=document.getElementById(id);
    el.textContent=text;
    el.classList.toggle('err',!!bad);
  }

  _srvWhy(id,table,can){
    const el=document.getElementById(id);
    const key=can&&!can.ok?table[can.reason]:null;
    el.hidden=!key;
    el.textContent=key?t(key):'';
  }

  _restartPaint(r,busy){
    document.getElementById('srv-restart').disabled=busy||!r.ok;
    if(r.busy){
      this._srvSay('srv-restart-state',{text:t('srv.restarting')});
      this._restartTimer??=this.app.timers.after(SRV_RESTART_WAIT_MS,()=>{
        this._srvSay('srv-restart-state',{text:t('srv.restart_late',{log:r.log}),bad:true});
      });
      return;
    }
    const waited=this._restartTimer!=null;
    if(waited){ TIMERS.cancel(this._restartTimer); this._restartTimer=null }
    if(r.error) this._srvSay('srv-restart-state',{text:t('srv.restart_fail',{error:r.error,log:r.log}),bad:true});
    else if(waited) this._srvSay('srv-restart-state',{text:t('srv.restarted')});
  }

  _updCheck(){
    return statusRun(document.getElementById('srv-upd-state'),{pending:t('srv.upd_checking'),fail:t('srv.upd_ask_fail')},
      ()=>apiPost('/api/update/check',{}));
  }

  async _updInstall(msg,label){
    if(!await this._srvConfirm(msg,label,t('srv.upd_install_tip'))) return;
    await statusRun(document.getElementById('srv-upd-state'),{pending:t('srv.upd_installing'),fail:t('srv.upd_ask_fail')},
      ()=>apiPost('/api/update/install',{}));
  }

  async _srvRestart(){
    if(!await this._srvConfirm(t('srv.confirm_restart'),t('srv.restart'),t('srv.restart_tip'))) return;
    await statusRun(document.getElementById('srv-restart-state'),{pending:t('srv.restarting'),fail:t('srv.restart_ask_fail')},
      ()=>apiPost('/api/server/restart',{}));
  }

  _srvConfirm(msg,label,tip,more=[]){
    return UIKit.ask({msg,escValue:false,actions:[
      {label,kind:'danger',cls:'confirm-ok',tip,value:true,default:true},
      ...more,
      {label:t('core.cancel'),cls:'confirm-cancel',tip:t('srv.cancel_tip'),value:false},
    ]});
  }

  init(){
    const on=(id,fn)=>{ const el=document.getElementById(id); if(el) this.listen(el,'click',fn) };
    on('srv-apply',()=>this._srvApply());
    if(this.el) this.listen(this.el,'input',()=>this._srvApplyPaint());
    on('srv-upd-check',()=>this._updCheck());
    on('srv-upd-install',()=>{
      const version=(this.app._update&&this.app._update.latest)||'';
      return this._updInstall(t('srv.confirm_install',{version}),t('srv.upd_install',{version}));
    });
    on('srv-upd-again',()=>this._updInstall(t('srv.confirm_again'),t('srv.upd_again')));
    on('srv-restart',()=>this._srvRestart());
  }

  onTab(){ this._updPaint(); return this._loadServerPanel() }

  /** REFACTOR3_FE_FIX_SRS FR-FFX-10: 포트·노출을 바꾸고 적용하지 않았다 — 저장 단추가 없는 패널이라 판정이 여기 있다. */
  dirty(){ return !!this._srvChanges() }
}
