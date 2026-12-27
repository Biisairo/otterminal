const SAVE_FAIL_WHY={
  permission_denied:t('editor.save_why_denied'),
  file_name_too_long:t('editor.save_why_name'),
  no_space:t('editor.save_why_space'),
  not_found:t('editor.save_why_folder'),
  io_failed:t('editor.save_why_io'),
};

function saveFailText(r,what){
  if(!r) return what;
  if(r.status===0) return t('editor.save_offline',{what});
  const code=r.headers&&r.headers.get('X-Error-Code');
  return what+' — '+(SAVE_FAIL_WHY[code]||apiErrText(r,what));
}

function saveEolText(eol){
  return t('editor.eol_unified',{eol:eol==='\r\n'?'CRLF':'LF'});
}

function saveReadOnlyAsk(filePath){
  const body=document.createElement('div');
  const nm=document.createElement('div');
  nm.className='fe-conflict-path';
  nm.textContent=pathBase(filePath);
  nm.title=filePath;
  const msg=document.createElement('div');
  msg.className='fe-conflict-msg';
  msg.textContent=t('editor.readonly_msg');
  body.append(nm,msg);
  return UIKit.ask({cls:'fe-readonly',body,labelledBy:msg,escValue:false,actions:[
    {label:FILE_CONFLICT_CANCEL,kind:'ghost',cls:'fe-readonly-cancel',value:false},
    {label:t('editor.readonly_go'),kind:'danger',cls:'fe-readonly-go',value:true,default:true},
  ]});
}
