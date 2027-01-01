const GIT_ACCT_API='/api/git-accounts/';

function gitAcctLinks(links){
  return Object.fromEntries(Object.entries(links||{}).map(([at,accountId])=>[at,{accountId}]));
}

function gitAcctRows(accounts){ return (accounts||[]).map(a=>({...a,alias:a.label})) }

class GitMaps extends ClaudeMaps {
  get table(){
    const {folders,tabs}=this.app.agentAccts.git.body;
    return {folders:gitAcctLinks(folders),tabs:gitAcctLinks(tabs)};
  }
  set table(v){ this.app.agentAccts.git.body=v }

  get accts(){ return gitAcctRows(this.app.agentAccts.git.list()) }

  _url(act){ return GIT_ACCT_API+act }

  _note(){ return t('gacct.map_note') }

  _saveWhat(){ return t('gacct.title') }

  _claudeFolderNorm(root,path){ return super._claudeFolderNorm(root,path)||path }

  tabItems(tab,at){
    if(!this.accts.length) return [];
    return [{...this.claudeTabMenuItem(tab,at),id:'acct-git',label:t('gacct.menu')}];
  }

  folderItems(root,path,at){
    if(!this.accts.length) return [];
    const m=this.claudeFolderMenu(root,path,at);
    return [{id:'link-git',label:t('gacct.menu'),why:m.linkWhy,run:m.link},
      {id:'unlink-git',label:t('gacct.unlink'),why:m.unlinkWhy,run:m.unlink}];
  }
}

Object.assign(GitAccountsController.prototype,{
  _ready(){ if(!this.maps) this.maps=new GitMaps(this.app) },
});
