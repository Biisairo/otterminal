const CLOSE_DETAIL_MAX=5;

function closeDetailLines(app,toolIds){
  const todos=new Map((app.todos&&app.todos.all||[]).map(a=>[a.toolId,a.total-a.done]));
  const lines=toolIds.slice(0,CLOSE_DETAIL_MAX).map(id=>{
    const loc=app.tool.life.findToolLocation(id);
    const name=loc?tabName(loc.tab,app.fgNames):DEFAULT_TOOL_NAME;
    const fg=app.fgNames&&app.fgNames.get(id);
    const act=app._activity.get(id);
    const left=todos.get(id)||0;
    return [name,fg&&fg!==name?fg:'',act?AGENT_STATE_LABEL[agentStateOf(act)]:'',left?t('close.todo_left',{n:left}):''].filter(Boolean).join(' · ');
  });
  const more=toolIds.length-CLOSE_DETAIL_MAX;
  if(more>0) lines.push(t('close.more',{n:more}));
  return lines;
}

function closeDetailBody(app,msg,toolIds){
  const body=domEl('div','confirm-msg');
  const list=domEl('ul','confirm-tools');
  for(const line of closeDetailLines(app,toolIds)) list.appendChild(domEl('li','',line));
  body.append(domEl('div','',msg),list,domEl('div','confirm-loss',t('close.loss',{n:toolIds.length})));
  return body;
}
