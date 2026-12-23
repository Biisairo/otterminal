function chatMsgActs(m,{onReply}){
  const d=domEl('div','chat-msg-acts');
  if(onReply) d.append(UIKit.button({icon:'corner-down-right',title:TIP_CHAT_REPLY,kind:'ghost',size:'sm',cls:'chat-msg-reply',
    onClick:e=>{ e.stopPropagation(); onReply() }}));
  return d;
}
