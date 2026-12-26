const POPOUT_REPO='repo';
const POPOUT_CHAT='chat';
const POPOUT_DROP_KEYS=['slots','sidebarCollapsed'];

function popoutTargetOf(search){
  const q=new URLSearchParams(search||'');
  const kind=q.get('popout');
  if(kind===POPOUT_CHAT) return {kind};
  const root=q.get('root');
  return kind===POPOUT_REPO&&root?{kind,root}:null;
}

const POPOUT_SELF=popoutTargetOf(location.search);
if(POPOUT_SELF){
  document.documentElement.dataset.popout=POPOUT_SELF.kind;
  try{ for(const k of POPOUT_DROP_KEYS) sessionStorage.removeItem(k) }
  catch(e){ console.warn('[popout] 저장소를 쓸 수 없어 복사된 배치를 지우지 못했습니다',e) }
}
