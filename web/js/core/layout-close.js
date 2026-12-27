Object.assign(LayoutTabOps.prototype,{
  async closeTabs(rid,list,sid,opts={}){
    const s=this.app.ws.windows.find(x=>x.id===sid); if(!s) return;
    const plan=new Map();
    for(const tab of list.filter(x=>!x.toolId)){
      const ask=await this._closeTabAsk(s,tab,opts);
      if(!ask) return;
      plan.set(tab.id,ask);
    }
    const terms=list.filter(x=>x.toolId);
    const busyMap=terms.length?await this.app.tool._toolsBusy(terms.map(x=>x.toolId)):{};
    const busy=terms.filter(x=>!!busyMap[x.toolId]);
    if(busy.length){
      const names=busy.map(x=>this.app.renderer._tabDisplayName(x)).join(', ');
      const r=await this.app.tool._confirmClose(tn('core.q_close_tabs',busy.length,{names,total:list.length}),
        {bgBtn:busy.every(x=>toolBackgroundCapable(x.type)),bgLabel:t('core.bg_running_only')});
      if(!r) return;
      if(r==='background') for(const x of busy) plan.set(x.id,{...opts,keepTool:true});
    }
    for(const x of list) await this.closeTab(rid,x.id,sid,{...opts,...plan.get(x.id),force:true});
  },
});

Object.assign(LayoutController.prototype,{
  _nameCutToast(n){ Toast.show(t('core.name_cut',{n}),'',TOAST_ERR_MS) },

  _goneToast({win,index,seats}){
    const {life}=this.app.tool;
    const pids=allPids(win.layout);
    const back=pids.length>0&&pids.every(id=>this.app.toolIds.has(id));
    const h=Toast.show(t('core.window_closed_elsewhere',{name:win.name||''}),'',WINDOW_CLOSED_ELSEWHERE_MS,{
      id:'win-gone', cls:'win-undo-toast',
      actions:back?[{label:WINDOW_CLOSE_UNDO_LABEL,title:WINDOW_CLOSE_UNDO_TITLE,onClick:async()=>{
        h.close();
        const ok=await Promise.all(pids.map(id=>life._setToolBackground(id,false)));
        if(!ok.some(Boolean)){ Toast.show(BG_RESTORE_FAIL,'err'); return }
        this.app.focus.release();
        this._winRestore({win,index,pids,seats});
      }}]:[],
    });
  },
});
