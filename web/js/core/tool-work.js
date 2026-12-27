/**
 * Otterminal — 작업 중 표식 (UX_AUDIT_FIX_SRS FR-UXF-60~64, 진단 X6·O2, 사용자 결정 D-18).
 *
 * 도구의 활동 보고가 `working` 이면 칸의 탭·사이드바 창 행·작업 패널의 에이전트 탭이 표식을 가진다.
 * 사이드바 창 행은 점 대신 선택 점을 두르는 링이다 (FR-UXF-129, D-44).
 * 주의(`_attn`) 표식이 있는 자리에는 점을 두지 않는다 — 사람이 손대야 하는 것이 앞선다.
 *
 * `ToolController` 의 부품 `.work` 다(REFACTOR3_FE_APPCTL_SRS 9j, 옛 `app-work.js`). 마지막으로 칠한 표식 `_workSig` 는 이 부품의
 * 것이다(§2.2 SH-4).
 */
const STATE_ICON_CLASS='state-icon';
function stateIconOrder(){ return [ACTIVITY_STATE.WAITING,AGENT_STATE_FAILED,ACTIVITY_STATE.WORKING,ACTIVITY_STATE.DONE] }

function stateIconSync(el,state,before){
  const cur=el.querySelector(':scope > .'+STATE_ICON_CLASS);
  if(cur&&cur.dataset.state===state) return;
  if(cur&&before===cur) before=cur.nextSibling;
  if(cur) cur.remove();
  if(!state) return;
  const d=document.createElement('span');
  d.className=STATE_ICON_CLASS+' '+state;
  d.dataset.state=state;
  d.setAttribute('aria-hidden','true');
  d.appendChild(UIKit.icon(AGENT_STATE_ICON[state],{size:'sm'}));
  el.insertBefore(d,before||null);
}

function stateLabelSync(el,state){
  const lines=String(el.title||'').split('\n');
  const prev=el.dataset.stateLabel;
  if(prev&&lines[0].endsWith(TIP_STATE_SEP+prev)) lines[0]=lines[0].slice(0,-(TIP_STATE_SEP+prev).length);
  const word=state?(AGENT_STATE_LABEL[state]||''):'';
  if(word) lines[0]+=TIP_STATE_SEP+word;
  el.title=lines.join('\n');
  if(!word){ delete el.dataset.stateLabel; el.removeAttribute('aria-label'); return }
  el.dataset.stateLabel=word;
  const name=Array.from(el.children).filter(c=>c.getAttribute('aria-hidden')!=='true')
    .map(c=>(c.textContent||'').trim()).filter(Boolean).join(' ');
  el.setAttribute('aria-label',name+TIP_STATE_SEP+word);
}

class ToolWork extends Controller {
  /** FR-UXF-60: 도구가 작업 중인가. */
  toolWorking(toolId){
    const a=toolId&&this.app._activity.get(toolId);
    return !!a&&a.state===ACTIVITY_STATE.WORKING;
  }

  /** 작업 중이고 창에 자리가 있는 도구 — 모바일 작업 단추·에이전트 탭 배지의 수가 이것이다. */
  workingToolIds(){
    const out=new Set();
    for(const id of this.app._activity.keys()) if(this.toolWorking(id)&&this.app.tool.life.findToolLocation(id)) out.add(id);
    return out;
  }

  tabState(toolId){
    const st=agentStateOf(toolId&&this.app._activity.get(toolId));
    return stateIconOrder().includes(st)?st:null;
  }

  windowState(s){
    if(!s||!s.layout||!this.app._activity.size) return null;
    const seen=new Set();
    const walk=(node)=>{
      if(!node) return;
      if(node.type==='pane') for(const tab of node.tabs||[]){ const st=this.tabState(tab.toolId); if(st) seen.add(st) }
      if(node.children) node.children.forEach(walk);
    };
    walk(s.layout);
    return stateIconOrder().find(st=>seen.has(st))||null;
  }

  /** FR-UXF-64: 작업 중 모임이 바뀌었을 때만 표식을 고친다. */
  _workSync(){
    const sig=Array.from(this.app._activity.keys()).map(id=>id+':'+(this.tabState(id)||'')).sort().join(',');
    if(sig===this._workSig) return;
    this._workSig=sig;
    this._workRefresh();
  }

  /** 전체 render() 없이 표식만 고친다 — `_attnRefresh` 와 같은 이유(포커스 플리커). */
  _workRefresh(){
    document.querySelectorAll('#area .pn-tab[data-toolid]').forEach(el=>{
      const st=this.tabState(el.dataset.toolid);
      stateIconSync(el,st,el.querySelector('.pn-tab-x'));
      stateLabelSync(el,st);
    });
    document.querySelectorAll('#windows .si[data-sid]').forEach(el=>{
      const s=this.app.ws.windows.find(x=>x.id===el.dataset.sid);
      const st=s?this.windowState(s):null;
      const name=el.querySelector(':scope > .sbl-name');
      stateIconSync(el,st,name?name.nextSibling:null);
      stateLabelSync(el,st);
    });
  }
}
