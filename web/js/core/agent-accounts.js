const AGENT_ACCT_KINDS=Object.freeze({
  codex:{label:'Codex',limits:true,name:'aacct.title_codex',menu:'aacct.menu_codex',unlink:'aacct.unlink_codex'},
  pi:{label:'pi',limits:false,name:'aacct.title_pi',menu:'aacct.menu_pi',unlink:'aacct.unlink_pi'},
});
const AGENT_ACCT_ADDED='added';
const AGENT_ACCT_LONG_NOTE=Object.freeze({cls:'toast-long'});

function agentAcctLabel(agent){ return AGENT_ACCT_KINDS[agent]?AGENT_ACCT_KINDS[agent].label:agent }

function agentAcctUrl(agent,act,query){
  return '/api/agent-accounts'+(act?'/'+act:'')+'?agent='+agent+(query?'&'+query:'');
}

function agentAcctUnknown(a){
  const u=a.usage||{},w=u.windows||{};
  if(w.fiveHour||w.sevenDay||(w.scoped&&w.scoped.length)) return false;
  return u.status==='ok'||u.status==='unavailable';
}

class AgentMaps extends ClaudeMaps {
  constructor(app,desk){
    super(app);
    this.desk=desk;
    this._table=null;
  }

  get table(){ return this._table }
  set table(v){ this._table=v }

  get accts(){ return this.desk._acctList() }

  _url(act){ return agentAcctUrl(this.desk.agent,act) }

  _askNorm(p){ return apiGet('/api/agent-accounts/resolve',{query:{agent:this.desk.agent,cwd:p}}) }

  _note(){ return t('aacct.map_note',{agent:this.desk.agent}) }

  _tabTitle(p){ return t('aacct.tab_title',{agent:this.desk.kind.label,...p}) }

  _saveWhat(){ return this.desk._acctTitle() }
}

class AgentAccountDesk extends ClaudeAccountsController {
  constructor(app,agent){
    super(app);
    this.agent=agent;
    this.kind=AGENT_ACCT_KINDS[agent];
    this.maps=new AgentMaps(app,this);
  }

  _body(){ return this.app.agentAccts.body[this.agent]||{} }

  _acctList(){ return this._body().accounts||[] }

  _acctTitle(){ return t(this.kind.name) }

  _acctUrl(act,query){ return agentAcctUrl(this.agent,act,query) }

  _claudeAcctRestore(){ return this.app.agentAccts.restore() }

  foot(){
    const accounts=this._acctList();
    if(!this.kind.limits||!accounts.length) return [];
    const views=claudeAcctFootViews(accounts,this._claudeAcctFold(),this.app._claudeAcctPopId);
    views.forEach((v,i)=>{
      if(agentAcctUnknown(accounts[i])) v.status=t('aacct.unknown');
      const m=v.more;
      if(!m) return;
      m.resetsUnknown=false;
      m.signIn=!!m.relogin;
      if(m.signIn){ m.relogin=t('aacct.relogin_how'); m.canSwitch=false }
    });
    return [{agent:this.agent,accounts:views,next:views.length>1,auto:claudeAcctAutoView(this._body().autoswitch)}];
  }

  _claudeAcctPinnedToast(r){
    const d=r&&r.ok&&r.data;
    if(!d||d.noop) return r;
    const lines=[d.outgoing===AGENT_ACCT_ADDED?t('aacct.switch_added'):'',t('aacct.switch_note'),d.pinnedRunning?t('aacct.switch_running'):''];
    Toast.show(lines.filter(Boolean).join(' '),'',TOAST_ERR_MS,AGENT_ACCT_LONG_NOTE);
    return r;
  }

  tabItem(tab,at){
    const it=this._acctList().length?this.maps.claudeTabMenuItem(tab,at):null;
    return it?[{...it,id:'acct-'+this.agent,label:t(this.kind.menu)}]:[];
  }

  folderItem(root,path,at){
    const m=this._acctList().length?this.maps.claudeFolderMenu(root,path,at):null;
    return m?[{id:'link-'+this.agent,label:t(this.kind.menu),why:m.linkWhy,run:m.link},
      {id:'unlink-'+this.agent,label:t(this.kind.unlink),why:m.unlinkWhy,run:m.unlink}]:[];
  }

  async signIn(id){
    const cmd='otterctl account login --agent '+this.agent+(id?' '+id:'');
    const wins=this.app.git.plainWindows().filter(w=>w.layout&&!w.sandbox);
    const w=wins.find(x=>x.id===this.app._lastPlainWindow)||wins[0];
    const tab=w&&await this.app.layout.tabAdd.addTab(this.app.git._gitPaneOf(w),TAB_TYPE_TERMINAL,{windowId:w.id});
    const r=tab&&await apiPost('/api/tools/input',{id:tab.toolId,text:cmd,execute:true});
    if(!r||!r.ok) Toast.show(t('aacct.sign_in_self',{cmd}),'err',TOAST_ERR_MS,AGENT_ACCT_LONG_NOTE);
  }
}

Object.assign(AgentAccountsController.prototype,{
  _spread(){
    if(!this.desks.length) this.desks=Object.keys(this.body).filter(a=>AGENT_ACCT_KINDS[a]).sort().map(a=>new AgentAccountDesk(this.app,a));
    this.app.agents.agentsRender();
    return Promise.all(this.desks.map(d=>{
      if(d._acctList().length) return d.maps._claudeMapsLoad();
      if(d.maps.table){ d.maps.table=null; d.maps._claudeMapsRepaint() }
    }));
  },

  _tint(tab){
    const all=[{agent:'claude',tint:this.app.claude.maps.claudeTabTint(tab)},
      ...this.desks.map(d=>({agent:d.agent,tint:d.maps.claudeTabTint(tab)}))];
    const pins=all.filter(p=>p.tint);
    const live=this.app._activity.get(tab.toolId);
    const running=live&&all.find(p=>p.agent===live.agent);
    const pick=running||pins[0];
    return {tint:pick?pick.tint:null,title:pins.map(p=>p.tint.title).join('\n')};
  },

  _seen(){
    const now=[...this.app._activity].map(([id,a])=>id+' '+(a.agent||'')).sort().join('\n');
    if(now===this._seenKey) return;
    this._seenKey=now;
    if(this.desks.some(d=>d._acctList().length)) this.app.render();
  },
});
