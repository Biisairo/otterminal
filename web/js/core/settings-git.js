const GIT_ACCT_FIELDS=[
  {key:'label',label:'gacct.set.label',required:true},
  {key:'email',label:'gacct.set.email',required:true},
  {key:'name',label:'gacct.set.name',more:true,hint:'gacct.set.name_ph'},
  {key:'username',label:'gacct.set.username',way:'https',hint:'gacct.set.username_ph'},
  {key:'hosts',label:'gacct.set.hosts',more:true},
];
const GIT_ACCT_SECRETS=[
  {key:'password',kind:'password',has:'hasPassword',label:'gacct.set.password',way:'https'},
  {key:'ghToken',kind:'gh',has:'hasGhToken',label:'gacct.set.gh_token'},
];
const GIT_ACCT_HOST='github.com';
const GIT_ACCT_WAYS=[
  {id:'ssh',label:'gacct.set.way_ssh',hint:'gacct.set.way_ssh_hint'},
  {id:'https',label:'gacct.set.way_https',hint:'gacct.set.way_https_hint'},
];

function gitAcctWay(a){ return a&&!a.publicKey&&a.hasPassword?'https':'ssh' }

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
    this._cacctSet={off:r.status===503,defaultId:own.defaultId,defaultHost:own.defaultHost||'',accounts:gitAcctRows(own.accounts),folders:gitAcctLinks(own.folders)};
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
    this._hostEl(root,s);
    if(!s.accounts.length) return;
    this._cacctFoldersEl(root,s);
    root.appendChild(domEl('div','ds-hint',t('gacct.set.folder_hint')));
  }

  _hostEl(root,s){
    const box=root.appendChild(domEl('div','gacct-form gacct-host'));
    const inp=this._field(box,{key:'defaultHost',label:'gacct.set.default_host',ph:GIT_ACCT_HOST},s.defaultHost);
    inp.addEventListener('change',()=>this._send('PUT','default-host',{host:inp.value.trim()}));
    box.appendChild(domEl('div','ds-hint',t('gacct.set.default_host_hint')));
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

  _secretField(box,s,a){
    const inp=this._field(box,{...s,ph:a&&a[s.has]?t('gacct.set.kept'):''},'');
    inp.type='password';
    return inp;
  }

  _wayFields(form,a,inputs){
    const pick=form.appendChild(domEl('div','gacct-field'));
    pick.appendChild(domEl('span','ui-field-label',t('gacct.set.way')));
    const seg=pick.appendChild(domEl('span','ui-segment gacct-way'));
    seg.setAttribute('role','radiogroup');
    seg.setAttribute('aria-label',t('gacct.set.way'));
    const hint=pick.appendChild(domEl('span','ds-hint'));
    const panes={},buttons={};
    let now='';
    const show=id=>{
      now=id;
      for(const w of GIT_ACCT_WAYS){
        const on=w.id===id;
        panes[w.id].hidden=!on;
        buttons[w.id].classList.toggle('active',on);
        buttons[w.id].setAttribute('aria-checked',String(on));
        if(on) hint.textContent=t(w.hint);
      }
    };
    for(const w of GIT_ACCT_WAYS){
      const b=buttons[w.id]=seg.appendChild(UIKit.button({label:t(w.label),size:'sm',onClick:()=>show(w.id)}));
      b.dataset.way=w.id;
      b.setAttribute('role','radio');
      panes[w.id]=form.appendChild(domEl('div','gacct-form'));
    }
    inputs.key=this._keyField(panes.ssh,a);
    for(const f of GIT_ACCT_FIELDS) if(f.way) inputs[f.key]=this._field(panes[f.way],f,a?this._shown(a,f):'');
    for(const s of GIT_ACCT_SECRETS) if(s.way) inputs[s.key]=this._secretField(panes[s.way],s,a);
    panes.https.appendChild(domEl('div','ds-hint',t('gacct.set.token_hint')));
    show(gitAcctWay(a));
    return ()=>now;
  }

  _moreFields(box,a,inputs,colorPick){
    const more=box.appendChild(domEl('details','gacct-more'));
    more.appendChild(domEl('summary','',t('gacct.set.more')));
    const inner=more.appendChild(domEl('div','gacct-form'));
    for(const s of GIT_ACCT_SECRETS) if(!s.way) inputs[s.key]=this._secretField(inner,s,a);
    for(const f of GIT_ACCT_FIELDS) if(f.more) inputs[f.key]=this._field(inner,f.key==='hosts'?{...f,ph:this._cacctSet.defaultHost||GIT_ACCT_HOST}:f,a?this._shown(a,f):'');
    if(a) this._swatchesEl(inner,a.color,colorPick);
  }

  _shown(a,f){ return f.key==='hosts'?a.hosts.join(', '):a[f.key] }

  _dialog(a){
    const form=domEl('div','gacct-form');
    const inputs={};
    for(const f of GIT_ACCT_FIELDS) if(f.required) inputs[f.key]=this._field(form,f,a?this._shown(a,f):'');
    const way=this._wayFields(form,a,inputs);
    let m=null;
    this._moreFields(form,a,inputs,async color=>{ if((await this._send('PUT','item',{id:a.id,color})).ok) m.close() });
    const values=()=>Object.fromEntries(Object.entries(inputs).map(([k,inp])=>[k,inp.value]));
    const save=async()=>{
      const ssh=way()==='ssh';
      const draft=gitAcctDraft({...values(),...(ssh?{password:'',username:''}:{key:''})});
      if(!draft) return Toast.show(t('gacct.set.need'),'err');
      if(!ssh&&!draft.password&&!(a&&a.hasPassword)) return Toast.show(t('gacct.set.need_password'),'err');
      const made=await (a?this._save(a,draft,ssh):this._add(draft));
      if(!made) return;
      m.close();
      if(ssh&&!draft.key&&!(a&&a.publicKey)) return this._makeKey(made);
    };
    const drop={label:t('cacct.set.remove'),kind:'danger',cls:'gacct-remove',onClick:()=>this._cacctAsk(t('cacct.set.remove_title'),
      t('gacct.set.remove_body',{name:a&&a.label}),t('cacct.set.remove'),()=>this._send('POST','remove',{id:a.id}))};
    m=UIKit.modal({title:t(a?'gacct.set.edit_title':'gacct.set.add_title'),cls:'gacct-dialog',boxCls:'ui-modal-md',body:form,focus:inputs.label,
      actions:[...(a?[drop]:[]),{label:t('core.cancel')},
        {label:t(a?'cacct.set.save':'gacct.set.add_ok'),kind:'primary',cls:'gacct-save',keepOpen:true,onClick:save}]});
    document.body.appendChild(m.el);
  }

  async _makeKey(id){
    const r=await this._put('POST','key',{id,action:'make'});
    await this._loadClaudePanel();
    if(r.ok) this._dialog({...r.data,alias:r.data.label});
  }

  async _add(draft){
    const r=await this._put('POST','add',draft);
    if(!r.ok) return '';
    await this._loadClaudePanel();
    return r.data.id;
  }

  async _save(a,draft,ssh){
    const {key,password,ghToken,...item}=draft;
    const steps=[['PUT','item',{name:'',hosts:[],...(ssh?{}:{username:''}),...item,id:a.id}]];
    if(key) steps.push(['POST','key',{id:a.id,action:'import',key}]);
    if(password) steps.push(['PUT','secret',{id:a.id,kind:'password',value:password}]);
    if(ghToken) steps.push(['PUT','secret',{id:a.id,kind:'gh',value:ghToken}]);
    let ok=true;
    for(const step of steps) ok=ok&&(await this._put(...step)).ok;
    await this._loadClaudePanel();
    return ok?a.id:'';
  }
}
