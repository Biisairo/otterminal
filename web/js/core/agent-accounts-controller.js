class AgentAccountsController extends Controller {
  constructor(app){
    super(app);
    this.body={};
    this.desks=[];
    this.git=new GitAccountsController(app);
  }

  restore(src){
    const flight=this.app.wsSync._restoreBegin('agentAccounts');
    return stateFetch(src,'/api/agent-accounts').then(r=>{
      if(!this.app.wsSync._restoreLive('agentAccounts',flight)) return;
      if(r.ok&&r.data) this.body=r.data;
      else if(r.status===503) this.body={};
      this.app.wsSync._restoreEnd('agentAccounts',flight);
      if(!this.desks.length&&!Object.values(this.body).some(b=>b.accounts.length)) return;
      return Screens.load('cacct').then(()=>this._spread(),()=>{});
    });
  }

  changed(src){
    for(const s of this.app.settings.all()) if(s.agent) s.follow();
    return this.restore(src);
  }

  tint(tab){
    if(this.desks.length) return this._tint(tab);
    const tint=this.app.claude.maps.claudeTabTint(tab);
    return {tint,title:tint?tint.title:''};
  }

  seen(){ if(this.desks.length) this._seen() }

  onCwd(){ for(const d of this.desks) d.maps.claudeOnCwd() }

  tabItems(tab,at){ return [...this.desks.flatMap(d=>d.tabItem(tab,at)),...this.git.tabItems(tab,at)] }

  folderItems(root,path,at){ return [...this.desks.flatMap(d=>d.folderItem(root,path,at)),...this.git.folderItems(root,path,at)] }

  foots(){ return this.desks.flatMap(d=>d.foot()) }
}
