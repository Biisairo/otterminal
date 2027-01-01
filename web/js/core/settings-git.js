const GIT_ACCT_FIELDS=[
  {key:'label',label:'gacct.set.label',add:true},
  {key:'name',label:'gacct.set.name',add:true,required:true},
  {key:'email',label:'gacct.set.email',add:true,required:true},
  {key:'username',label:'gacct.set.username',add:true},
  {key:'hosts',label:'gacct.set.hosts',add:true,ph:'github.com'},
];
const GIT_ACCT_SECRETS=[
  {kind:'password',add:'password',has:'hasPassword',label:'gacct.set.password'},
  {kind:'gh',add:'ghToken',has:'hasGhToken',label:'gacct.set.gh_token'},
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

  _cacctBody(root,s){
    root.appendChild(domEl('div','ds-sec',t('gacct.set.title')));
    root.appendChild(domEl('div','ds-hint',t(s.accounts.length?'gacct.set.rule_on':'gacct.set.rule_off')));
    const list=root.appendChild(domEl('div','cacct-set-list'));
    for(const a of s.accounts) this._accountEl(list,a,a.id===s.defaultId);
    this._addEl(root);
    this._cacctFoldersEl(root,s);
    root.appendChild(domEl('div','ds-hint',t('gacct.set.folder_hint')));
  }

  _field(box,f,value,onChange){
    const lab=box.appendChild(domEl('label','cacct-set-field',t(f.label)));
    const inp=lab.appendChild(domEl('input','sbx-input'));
    inp.type='text';
    inp.value=value;
    inp.spellcheck=false;
    inp.dataset.key=f.key;
    if(f.ph) inp.placeholder=f.ph;
    if(onChange) inp.addEventListener('change',()=>onChange(inp.value));
    return inp;
  }

  _accountEl(list,a,isDefault){
    const row=list.appendChild(domEl('div','cacct-set-row'));
    row.dataset.id=a.id;
    const head=row.appendChild(domEl('div','cacct-set-head'));
    head.appendChild(domEl('span','cacct-dot')).style.background='var(--'+claudeAcctColorOf(a)+')';
    head.appendChild(domEl('span','cacct-set-name',a.label));
    head.appendChild(domEl('span','cacct-set-meta',a.email));
    if(isDefault) head.appendChild(domEl('span','cacct-st',t('gacct.set.default')));
    const fields=row.appendChild(domEl('div','cacct-set-fields'));
    this._swatchesEl(fields,a.color,color=>this._send('PUT','item',{id:a.id,color}));
    for(const f of GIT_ACCT_FIELDS){
      const now=f.key==='hosts'?a.hosts.join(', '):a[f.key];
      this._field(fields,f,now,v=>this._send('PUT','item',{id:a.id,[f.key]:gitAcctValue(f.key,v)}));
    }
    for(const s of GIT_ACCT_SECRETS) this._secretEl(row,a,s);
    this._keyEl(row,a);
    const acts=row.appendChild(domEl('div','cacct-set-fields'));
    if(!isDefault) acts.appendChild(UIKit.button({label:t('gacct.set.make_default'),size:'sm',cls:'gacct-default',
      onClick:()=>this._send('POST','default',{id:a.id})}));
    acts.appendChild(UIKit.button({label:t('cacct.set.remove'),kind:'danger',size:'sm',cls:'cacct-set-remove',
      onClick:()=>this._cacctAsk(t('cacct.set.remove_title'),t('gacct.set.remove_body',{name:a.label}),t('cacct.set.remove'),
        ()=>this._send('POST','remove',{id:a.id}))}));
  }

  _secretField(box,f){
    const inp=this._field(box,f,'');
    inp.type='password';
    inp.autocomplete='off';
    return inp;
  }

  _secretEl(row,a,s){
    const box=row.appendChild(domEl('div','cacct-set-fields'));
    const inp=this._secretField(box,{key:s.kind,label:s.label,ph:t(a[s.has]?'gacct.set.kept':'gacct.set.empty')});
    const put=value=>this._send('PUT','secret',{id:a.id,kind:s.kind,value});
    box.appendChild(UIKit.button({label:t('cacct.set.save'),size:'sm',cls:'gacct-secret-save',onClick:()=>{ if(inp.value) return put(inp.value) }}));
    if(a[s.has]) box.appendChild(UIKit.button({label:t('gacct.set.clear'),kind:'ghost',size:'sm',cls:'gacct-secret-clear',onClick:()=>put('')}));
  }

  _keyField(box){
    const lab=box.appendChild(domEl('label','cacct-set-field gacct-key',t('gacct.set.ssh_key')));
    const area=lab.appendChild(domEl('textarea','sbx-input'));
    area.rows=2;
    area.spellcheck=false;
    area.autocomplete='off';
    area.placeholder=t('gacct.set.key_paste');
    const file=box.appendChild(domEl('input'));
    file.type='file';
    file.hidden=true;
    file.addEventListener('change',async()=>{ if(file.files[0]) area.value=await file.files[0].text(); file.value='' });
    box.appendChild(UIKit.button({label:t('gacct.set.key_file'),size:'sm',cls:'gacct-key-file',onClick:()=>file.click()}));
    return area;
  }

  _keyEl(row,a){
    const box=row.appendChild(domEl('div','cacct-set-fields'));
    const send=(action,key)=>this._send('POST','key',{id:a.id,action,...(key?{key}:{})});
    if(a.publicKey){
      const pub=this._field(box,{key:'publicKey',label:'gacct.set.public_key'},a.publicKey);
      pub.readOnly=true;
      box.appendChild(UIKit.button({label:t('gacct.set.copy'),size:'sm',cls:'gacct-key-copy',onClick:()=>ClipboardWriter.write(a.publicKey)}));
      box.appendChild(UIKit.button({label:t('gacct.set.key_remove'),kind:'ghost',size:'sm',cls:'gacct-key-remove',
        onClick:()=>this._cacctAsk(t('gacct.set.key_remove_title'),t('gacct.set.key_remove_body',{name:a.label}),t('gacct.set.key_remove'),()=>send('remove'))}));
      return;
    }
    const key=this._keyField(box);
    box.appendChild(UIKit.button({label:t('gacct.set.key_import'),size:'sm',cls:'gacct-key-import',
      onClick:()=>{ if(key.value.trim()) return send('import',key.value) }}));
    box.appendChild(UIKit.button({label:t('gacct.set.key_make'),size:'sm',cls:'gacct-key-make',onClick:()=>send('make')}));
  }

  async _add(draft){
    const r=await apiPost(this._desk()._acctUrl('add'),draft);
    if(!r.ok){ Toast.show(apiErrText(r,t('gacct.set.add')),'err'); return r }
    return this._loadClaudePanel();
  }

  _addEl(root){
    root.appendChild(domEl('div','ds-sec',t('gacct.set.add_title')));
    const box=root.appendChild(domEl('div','cacct-set-fields gacct-add'));
    const inputs={};
    for(const f of GIT_ACCT_FIELDS) if(f.add) inputs[f.key]=this._field(box,f,'');
    inputs.key=this._keyField(box);
    for(const s of GIT_ACCT_SECRETS) inputs[s.add]=this._secretField(box,{key:s.add,label:s.label});
    box.appendChild(UIKit.button({label:t('gacct.set.add'),size:'sm',cls:'cacct-set-add',onClick:()=>{
      const draft=gitAcctDraft(Object.fromEntries(Object.entries(inputs).map(([k,inp])=>[k,inp.value])));
      if(!draft){ Toast.show(t('gacct.set.need'),'err'); return }
      return this._add(draft);
    }}));
    root.appendChild(domEl('div','ds-hint',t('gacct.set.add_hint')));
  }
}
