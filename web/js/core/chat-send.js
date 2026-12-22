function chatSendWire(v,{onSend,onJoin}){
  v.send=UIKit.button({label:t('chat.send'),title:TIP_CHAT_SEND,kind:'primary',size:'sm',cls:'chat-send',
    onClick:e=>{ e.stopPropagation(); onSend() }});
  v.send.addEventListener('mousedown',e=>e.preventDefault());
  v.noteText=domEl('span','chat-note-text');
  v.join=UIKit.button({label:t('chat.join'),title:TIP_CHAT_JOIN,kind:'primary',size:'sm',cls:'chat-join',
    onClick:e=>{ e.stopPropagation(); onJoin() }});
  v.note.append(v.noteText,v.join);
}

function chatSendPaint(v,r,mobile){
  const why=!r?t('chat.gone'):!r.joined?t('chat.not_joined'):'';
  v.noteText.textContent=why;
  v.note.hidden=!why;
  v.join.hidden=!r||r.joined;
  v.input.placeholder=t(mobile?'chat.input_ph_mobile':'chat.input_ph');
  v.input.disabled=!!why;
  v.attach.disabled=v.send.disabled=!!why||!!v.busy;
}
