class AgentsMenu extends Controller {
  open(toolId,at){
    UIKit.menu(this.items(toolId),{at,cls:'row-menu'});
  }

  moreEl(toolId){
    const more=document.createElement('span');
    more.className='ag-more';
    more.setAttribute('aria-hidden','true');
    more.title=t('sidebar.menu_more');
    more.appendChild(UIKit.icon('ellipsis',{size:'sm'}));
    more.addEventListener('click',e=>{
      e.stopPropagation();
      const b=more.getBoundingClientRect();
      this.open(toolId,{x:b.left,y:b.bottom});
    });
    return more;
  }

  items(toolId){
    const app=this.app;
    const loc=app.tool.life.findToolLocation(toolId);
    const noTab=loc?false:t('activity.menu_no_tab');
    const noBg=noTab||(toolBackgroundCapable(loc.tab.type)?false:t('activity.menu_background_no'));
    const close=opts=>app.layout.tabOps.closeTab(loc.pane.id,loc.tab.id,loc.win.id,opts);
    return [
      {id:'goto',label:t('activity.menu_goto'),disabled:noTab,onClick:()=>app.attn.jumpToTool(toolId)},
      {id:'attn-clear',label:t('activity.menu_attn_clear'),disabled:app.attn.attnHas(toolId)?false:t('activity.menu_attn_none'),
        onClick:()=>app.attn._attnClear(toolId,false)},
      {id:'copy-path',label:t('sidebar.menu_copy_path'),onClick:()=>this.copyCwd(toolId)},
      app.todos.menuItem(toolId,false),
      {sep:true},
      {id:'background',label:t('activity.menu_background'),disabled:noBg,onClick:()=>close({keepTool:true})},
      {id:'close',label:TAB_MENU_CLOSE,danger:true,disabled:noTab,onClick:()=>close({})},
    ];
  }

  async copyCwd(toolId){
    const r=await apiGet('/api/cwd',{query:{tool:toolId}});
    const cwd=r.data&&r.data.cwd;
    if(cwd) ClipboardWriter.copyWithToast(cwd);
  }
}
