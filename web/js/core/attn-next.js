class AttnNext extends Controller {
  order(){
    const focused=this.app.attn._agFocusedTool();
    const rank=([id,info])=>{
      const reason=(info&&info.reason)||'';
      const act=this.app._activity&&this.app._activity.get(id);
      if(id===focused) return 3;
      if(reason==='waiting'||(act&&act.state==='waiting')) return 0;
      return /^(cmd_failed:|(todo_stalled|turn_failed)$)/.test(reason)?1:2;
    };
    return [...this.app._attn].map(e=>({id:e[0],r:rank(e)})).sort((a,b)=>a.r-b.r).map(x=>x.id);
  }

  go(){
    const id=this.order()[0];
    if(id) this.app.attn.jumpToTool(id);
    else Toast.show(t('attn.none'));
  }
}
