class SettingsView {
  constructor(hooks){
    this.hooks=hooks||{};
    this.box=null;
  }

  init(){
    this.box=document.getElementById('modal');
    this._tabsAria();
    for(const tab of this.tabs()) tab.addEventListener('click',()=>this.select(tab));
    UIKit.fadeWatch(this.box.querySelector('.modal-body'));
    return this;
  }

  tabs(){ return [...this.box.querySelectorAll('.mtab')] }

  _tabsAria(){
    this.box.querySelector('.modal-tabs').setAttribute('role','tablist');
    for(const tab of this.tabs()){
      const id='panel-'+tab.dataset.tab;
      tab.setAttribute('role','tab');
      tab.setAttribute('aria-controls',id);
      tab.setAttribute('aria-selected',String(tab.classList.contains('active')));
      const pn=document.getElementById(id);
      if(pn){
        pn.setAttribute('role','tabpanel');
        if(!tab.id) tab.id='mtab-'+tab.dataset.tab;
        pn.setAttribute('aria-labelledby',tab.id);
      }
    }
  }

  paintDirty(unsaved){
    for(const tab of this.tabs()){
      const on=unsaved(tab.dataset.tab);
      tab.classList.toggle('mtab-dirty',on);
      if(on) tab.setAttribute('aria-description',t('settings.unsaved')); else tab.removeAttribute('aria-description');
    }
  }

  current(){
    const tab=this.box.querySelector('.mtab.active');
    return tab?tab.dataset.tab:null;
  }

  showPanel(name){
    for(const p of this.box.querySelectorAll('.mpanel')) p.hidden=p.id!=='panel-'+name;
  }

  select(tab){
    for(const x of this.tabs()){
      x.classList.toggle('active',x===tab);
      x.setAttribute('aria-selected',String(x===tab));
    }
    this.showPanel(tab.dataset.tab);
    if(this.hooks.onTab) this.hooks.onTab(tab.dataset.tab);
  }
}
