class GitAccountsController extends Controller {
  constructor(app){
    super(app);
    this.body={};
    this.maps=null;
  }

  list(){ return this.body.accounts||[] }

  restore(src){
    const flight=this.app.wsSync._restoreBegin('gitAccounts');
    return stateFetch(src,'/api/git-accounts').then(r=>{
      if(!this.app.wsSync._restoreLive('gitAccounts',flight)) return;
      if(r.ok&&r.data) this.body=r.data;
      else if(r.status===503) this.body={};
      this.app.wsSync._restoreEnd('gitAccounts',flight);
      if(!this.list().length) return;
      return Screens.load('cacct').then(()=>this._ready(),()=>{});
    });
  }

  changed(src){
    this.app.settings.section('git')?.follow();
    return this.restore(src);
  }

  tabItems(tab,at){ return this.maps?this.maps.tabItems(tab,at):[] }

  folderItems(root,path,at){ return this.maps?this.maps.folderItems(root,path,at):[] }
}
