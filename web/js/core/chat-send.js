function chatSendWire(v,{onSend,onJoin,onClose}){
  v.send=UIKit.button({label:t('chat.send'),title:TIP_CHAT_SEND,kind:'primary',size:'sm',cls:'chat-send',
    onClick:e=>{ e.stopPropagation(); onSend() }});
  v.send.addEventListener('mousedown',e=>e.preventDefault());
  v.noteText=domEl('span','chat-note-text');
  v.join=UIKit.button({label:t('chat.join'),title:TIP_CHAT_JOIN,kind:'primary',size:'sm',cls:'chat-join',
    onClick:e=>{ e.stopPropagation(); onJoin() }});
  v.close=UIKit.button({label:t('core.tab_menu_close'),title:TAB_CLOSE_TITLE,kind:'ghost',size:'sm',cls:'chat-close',
    onClick:e=>{ e.stopPropagation(); onClose() }});
  v.note.append(v.noteText,v.join,v.close);
}

function chatSendPaint(v,r,mobile,gone){
  const why=!r?t('chat.gone'):!r.joined?t('chat.not_joined'):'';
  v.noteText.textContent=why;
  v.note.hidden=!why;
  v.join.hidden=!r||r.joined;
  v.close.hidden=!gone;
  v.input.placeholder=t(mobile?'chat.input_ph_mobile':'chat.input_ph');
  v.input.disabled=!!why;
  v.attach.disabled=v.send.disabled=!!why||!!v.busy;
}
