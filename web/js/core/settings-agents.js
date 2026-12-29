class AgentAccountsSection extends ClaudeSection {
  constructor(app,agent){
    super(app,agent);
    this.agent=agent;
    this._own=null;
  }

  _rootId(){ return 'cacct-set-'+this.agent }

  _desk(){ return this._own||(this._own=new AgentAccountDesk(this.app,this.agent)) }

  _hintId(key){ return this.agent+'-'+super._hintId(key) }

  _ranked(){ return this._desk().kind.limits }

  init(){ this._show(this._desk()._acctList().length>0) }

  onOpen(){
    super.onOpen();
    return this._look();
  }

  async _look(){
    const has=this._desk()._acctList().length>0;
    if(has) return this._show(true);
    const r=await apiGet('/api/agent-accounts/installed');
    this._show(!!(r.ok&&r.data&&r.data[this.agent]));
  }

  _show(on){ document.getElementById('mtab-'+this.agent).hidden=!on }

  follow(){ if(this._cacctPanelShown()) this._cacctRefreshSoft() }

  async _loadClaudePanel(){
    const {limits}=this._desk().kind;
    const [list,maps,auto]=await Promise.all([apiGet(this._desk()._acctUrl('')),apiGet(this._desk()._acctUrl('mappings')),
      limits?apiGet(this._desk()._acctUrl('autoswitch')):null]);
    const own=list.ok&&list.data;
    this._cacctSet={
      off:list.status===503,
      accounts:own?own.accounts:[],
      ranges:own?own.ranges:null,
      auto:auto&&auto.ok?auto.data:null,
      folders:maps.ok&&maps.data?maps.data.folders||{}:{},
    };
    this._cacctPaint();
    return list;
  }

  _removeText(r){
    const live=this._cacctSet.accounts.some(a=>a.id===r.id&&a.active);
    return t(live?'aacct.set.remove_active':'aacct.set.remove_kept',{name:r.name});
  }

  _rowMore(f,r){
    if(this._desk().kind.limits&&r.relogin) f.appendChild(UIKit.button({label:t('aacct.set.sign_in'),size:'sm',cls:'cacct-set-sign-in',
      onClick:()=>this._desk().signIn(r.id)}));
  }

  _cacctBody(root,s){
    const {limits,name}=this._desk().kind;
    root.appendChild(domEl('div','ds-sec',t(name)));
    if(limits) this._addLoginEl(root); else this._addBundleEl(root,s);
    const lost=new Set(s.accounts.filter(a=>a.usage&&CLAUDE_ACCT_LOGIN_STATES.includes(a.usage.status)).map(a=>a.id));
    this._cacctRowsEl(root,cacctSetRows(s.accounts).map(r=>({...r,login:{text:'',warn:false},relogin:lost.has(r.id)})));
    if(limits) this._cacctAutoEl(root,s.auto);
    this._cacctFoldersEl(root,s);
    if(limits) this._cacctHistoryEl(root);
  }

  _addLoginEl(root){
    const row=root.appendChild(domEl('div','ds-row cacct-set-adds'));
    row.appendChild(UIKit.button({label:t('aacct.set.add_current'),size:'sm',cls:'cacct-set-add',onClick:()=>this._cacctAdd()}));
    row.appendChild(UIKit.button({label:t('aacct.set.add_other'),size:'sm',cls:'cacct-set-login-new',onClick:()=>this._desk().signIn()}));
    root.appendChild(domEl('div','ds-hint',t('aacct.set.add_login_hint')));
  }

  _addBundleEl(root,s){
    const row=root.appendChild(domEl('div','set-row cacct-set-link'));
    const box=row.appendChild(domEl('input','sbx-input'));
    box.placeholder=t('aacct.set.bundle_ph');
    box.setAttribute('aria-label',t('aacct.set.bundle_ph'));
    cacctRangeApply(box,s.ranges,'alias');
    row.appendChild(UIKit.button({label:t('aacct.set.add_bundle'),size:'sm',cls:'cacct-set-add',onClick:()=>{
      const alias=box.value.trim();
      if(alias) this._cacctDo('POST',this._desk()._acctUrl('add'),{alias},t('aacct.set.add_bundle'));
    }}));
    root.appendChild(domEl('div','ds-hint',t('aacct.set.add_bundle_hint')));
  }

  _autoSave(body){
    if(!body.enabled) return super._autoSave(body);
    this._cacctAsk(t('aacct.set.risk_title'),t('aacct.set.risk_body'),t('aacct.set.risk_ok'),()=>super._autoSave(body));
  }
}

class CodexAccountsSection extends AgentAccountsSection {
  constructor(app){ super(app,'codex') }
}

class PiLoginsSection extends AgentAccountsSection {
  constructor(app){ super(app,'pi') }
}
