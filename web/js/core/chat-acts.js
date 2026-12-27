function chatMsgActs(m,onReply){
  const d=domEl('div','chat-msg-acts');
  if(onReply) d.append(UIKit.button({icon:'corner-down-right',title:TIP_CHAT_REPLY,kind:'ghost',size:'sm',cls:'chat-msg-reply',
    onClick:e=>{ e.stopPropagation(); onReply() }}));
  if(m.text) d.append(UIKit.button({icon:'copy',title:TIP_CHAT_COPY,kind:'ghost',size:'sm',cls:'chat-msg-copy',
    onClick:e=>{ e.stopPropagation(); ClipboardWriter.copyWithToast(m.text) }}));
  return d;
}

function chatAtEnd(log){ return log.scrollHeight-log.scrollTop-log.clientHeight<CHAT_END_PX }

function chatFreshWire(v){
  v.fresh=UIKit.button({icon:'arrow-down',label:t('chat.fresh_n',{n:0}),title:TIP_CHAT_FRESH,kind:'primary',size:'sm',cls:'chat-fresh',
    onClick:e=>{ e.stopPropagation(); v.log.scrollTop=v.log.scrollHeight }});
  v.fresh.hidden=true;
  const box=domEl('div','chat-log-box');
  box.append(v.log,v.fresh);
  let h=0;
  v.logRo=new ResizeObserver(()=>{
    const was=h;
    h=v.log.clientHeight;
    if(was&&h&&v.atEnd) v.log.scrollTop=v.log.scrollHeight;
  });
  v.logRo.observe(v.log);
  v.unmount=()=>v.logRo.disconnect();
  return box;
}

function chatFreshPaint(v,store,meId){
  if(!v.log.clientHeight) return;
  v.atEnd=chatAtEnd(v.log);
  if(v.atEnd) store.see(v.roomId);
  const n=store.fresh(v.roomId,meId);
  v.fresh.hidden=!n;
  if(n) v.fresh.querySelector('.ui-btn-label').textContent=t('chat.fresh_n',{n});
}
