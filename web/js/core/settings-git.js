const GIT_ACCT_FIELDS=[
  {key:'label',label:'gacct.set.label',required:true},
  {key:'email',label:'gacct.set.email',required:true},
  {key:'name',label:'gacct.set.name',more:true,hint:'gacct.set.name_ph'},
  {key:'username',label:'gacct.set.username',more:true},
  {key:'hosts',label:'gacct.set.hosts',more:true,ph:'github.com'},
];
const GIT_ACCT_SECRETS=[
  {key:'password',kind:'password',has:'hasPassword',label:'gacct.set.password'},
  {key:'ghToken',kind:'gh',has:'hasGhToken',label:'gacct.set.gh_token'},
];

function gitAcctValue(key,text){
  const v=String(text||'').trim();
  return key==='hosts'?v.split(',').map(h=>h.trim()).filter(Boolean):v;
}

function gitAcctDraft(values){
  const out={};
  for(const f of GIT_ACCT_FIELDS){
    const v=gitAcctValue(f.key,values[f.key]);
    if(v.length) out[f.key]=v;
    else if(f.required) return null;
  }
  for(const k of ['key','password','ghToken']) if(String(values[k]||'').trim()) out[k]=values[k];
  return out;
}

function gitAcctAccess(a){
  return [a.publicKey&&'SSH',a.hasPassword&&t('gacct.set.password'),a.hasGhToken&&'gh'].filter(Boolean).join(' · ')||t('gacct.set.no_access');
}

class GitAccountsSection extends ClaudeSection {
  constructor(app){ super(app,'git') }

  _rootId(){ return 'gacct-set' }

  _desk(){ return {_acctUrl:act=>'/api/git-accounts/'+act} }

  follow(){ if(this._cacctPanelShown()) this._cacctRefreshSoft() }

  async _loadClaudePanel(){
    const r=await apiGet('/api/git-accounts');
    const own=(r.ok&&r.data)||{};
    this._cacctSet={off:r.status===503,defaultId:own.defaultId,accounts:gitAcctRows(own.accounts),folders:gitAcctLinks(own.folders)};
    this._cacctPaint();
    return r;
  }

  _send(method,act,body){ return this._cacctDo(method,this._desk()._acctUrl(act),body,t('gacct.set.title')) }

  async _put(method,act,body){
    const r=await apiSend(method,this._desk()._acctUrl(act),body);
    if(!r.ok) Toast.show(apiErrText(r,t('gacct.set.title')),'err');
    return r;
  }

  _cacctBody(root,s){
    const top=root.appendChild(domEl('div','gacct-top'));
    top.appendChild(domEl('div','ds-sec',t('gacct.set.title')));
    top.appendChild(UIKit.button({label:t('gacct.set.add'),size:'sm',icon:'plus',cls:'gacct-open-add',onClick:()=>this._dialog(null)}));
    root.appendChild(domEl('div','ds-hint',t(s.accounts.length?'gacct.set.rule_on':'gacct.set.rule_off')));
    const list=root.appendChild(domEl('div','gacct-list'));
    for(const a of s.accounts) this._accountEl(list,a,a.id===s.defaultId);
    if(!s.accounts.length) return;
    this._cacctFoldersEl(root,s);
    root.appendChild(domEl('div','ds-hint',t('gacct.set.folder_hint')));
  }

  _accountEl(list,a,isDefault){
    const row=list.appendChild(domEl('div','gacct-row'));
    row.dataset.id=a.id;
    row.appendChild(domEl('span','cacct-dot')).style.background='var(--'+claudeAcctColorOf(a)+')';
    const who=row.appendChild(domEl('div','gacct-who'));
    who.appendChild(domEl('div','cacct-set-name',a.label));
    who.appendChild(domEl('div','cacct-set-meta',a.email+' · '+gitAcctAccess(a)));
    if(isDefault) row.appendChild(domEl('span','gacct-default-mark',t('gacct.set.default')));
    else row.appendChild(UIKit.button({label:t('gacct.set.make_default'),kind:'ghost',size:'sm',cls:'gacct-default',
      onClick:()=>this._send('POST','default',{id:a.id})}));
    row.appendChild(UIKit.button({label:t('gacct.set.edit'),size:'sm',cls:'gacct-edit',onClick:()=>this._dialog(a)}));
  }

  _field(box,f,value,tag='input'){
    const lab=box.appendChild(domEl('label','gacct-field'));
    lab.appendChild(domEl('span','ui-field-label',t(f.label)));
    const inp=lab.appendChild(domEl(tag,'ui-input'));
    inp.value=value;
    inp.spellcheck=false;
    inp.autocomplete='off';
    inp.dataset.key=f.key;
    if(f.ph||f.hint) inp.placeholder=f.ph||t(f.hint);
    return inp;
  }

  _keyField(box,a){
    if(a&&a.publicKey){
      const pub=this._field(box,{key:'publicKey',label:'gacct.set.public_key'},a.publicKey);
      pub.readOnly=true;
      const line=box.appendChild(domEl('div','gacct-line'));
      line.appendChild(UIKit.button({label:t('gacct.set.copy'),size:'sm',cls:'gacct-key-copy',onClick:()=>ClipboardWriter.write(a.publicKey)}));
      line.appendChild(domEl('span','ds-hint',t('gacct.set.public_hint')));
    }
    const ph=t(a&&a.publicKey?'gacct.set.key_replace':'gacct.set.key_paste');
    const area=this._field(box,{key:'key',label:'gacct.set.ssh_key',ph},'','textarea');
    area.rows=4;
    const file=box.appendChild(domEl('input'));
    file.type='file';
    file.hidden=true;
    file.addEventListener('change',async()=>{ if(file.files[0]) area.value=await file.files[0].text(); file.value='' });
    const line=box.appendChild(domEl('div','gacct-line'));
    line.appendChild(UIKit.button({label:t('gacct.set.key_file'),size:'sm',cls:'gacct-key-file',onClick:()=>file.click()}));
    if(!a) line.appendChild(domEl('span','ds-hint',t('gacct.set.key_auto')));
    return area;
  }

  _moreFields(box,a,inputs,colorPick){
    const more=box.appendChild(domEl('details','gacct-more'));
    more.appendChild(domEl('summary','',t('gacct.set.more')));
    const inner=more.appendChild(domEl('div','gacct-form'));
    for(const s of GIT_ACCT_SECRETS){
      inputs[s.key]=this._field(inner,{...s,ph:a&&a[s.has]?t('gacct.set.kept'):''},'');
      inputs[s.key].type='password';
    }
    for(const f of GIT_ACCT_FIELDS) if(f.more) inputs[f.key]=this._field(inner,f,a?this._shown(a,f):'');
    if(a) this._swatchesEl(inner,a.color,colorPick);
  }

  _shown(a,f){ return f.key==='hosts'?a.hosts.join(', '):a[f.key] }

  _dialog(a){
    const form=domEl('div','gacct-form');
    const inputs={};
    for(const f of GIT_ACCT_FIELDS) if(!f.more) inputs[f.key]=this._field(form,f,a?this._shown(a,f):'');
    inputs.key=this._keyField(form,a);
    let m=null;
    this._moreFields(form,a,inputs,async color=>{ if((await this._send('PUT','item',{id:a.id,color})).ok) m.close() });
    const values=()=>Object.fromEntries(Object.entries(inputs).map(([k,inp])=>[k,inp.value]));
    const save=async()=>{
      const draft=gitAcctDraft(values());
      if(!draft) return Toast.show(t('gacct.set.need'),'err');
      if(await (a?this._save(a,draft):this._add(draft))) m.close();
    };
    const drop={label:t('cacct.set.remove'),kind:'danger',cls:'gacct-remove',onClick:()=>this._cacctAsk(t('cacct.set.remove_title'),
      t('gacct.set.remove_body',{name:a&&a.label}),t('cacct.set.remove'),()=>this._send('POST','remove',{id:a.id}))};
    m=UIKit.modal({title:t(a?'gacct.set.edit_title':'gacct.set.add_title'),cls:'gacct-dialog',boxCls:'ui-modal-md',body:form,focus:inputs.label,
      actions:[...(a?[drop]:[]),{label:t('core.cancel')},
        {label:t(a?'cacct.set.save':'gacct.set.add_ok'),kind:'primary',cls:'gacct-save',keepOpen:true,onClick:save}]});
    document.body.appendChild(m.el);
  }

  async _add(draft){
    const r=await this._put('POST','add',draft);
    if(!r.ok) return false;
    const bare=!draft.key&&!draft.password&&!draft.ghToken;
    const made=bare?await this._put('POST','key',{id:r.data.id,action:'make'}):null;
    await this._loadClaudePanel();
    if(made&&made.ok) TIMERS.defer(()=>this._dialog({...made.data,alias:made.data.label}),{label:'gacct-made'});
    return true;
  }

  async _save(a,draft){
    const {key,password,ghToken,...item}=draft;
    const steps=[['PUT','item',{name:'',username:'',...item,id:a.id}]];
    if(key) steps.push(['POST','key',{id:a.id,action:'import',key}]);
    if(password) steps.push(['PUT','secret',{id:a.id,kind:'password',value:password}]);
    if(ghToken) steps.push(['PUT','secret',{id:a.id,kind:'gh',value:ghToken}]);
    let ok=true;
    for(const step of steps) ok=ok&&(await this._put(...step)).ok;
    await this._loadClaudePanel();
    return ok;
  }
}
