function saveFailText(r,what){
  if(!r) return what;
  if(r.status===0) return t('editor.save_offline',{what});
  return what+' — '+apiErrText(r,what);
}
