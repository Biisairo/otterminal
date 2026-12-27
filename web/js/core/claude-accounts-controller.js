/**
 * Otterminal — Claude 다중 계정의 Activity 하단 묶음 (CLAUDE_ACCOUNTS_SRS FR-CAC-90~92 · FR-CAC-122).
 *
 * 목록은 `GET /api/claude-accounts` 의 본문이다. 서버가 상태가 바뀌면 채널 `claude.accounts` 토픽으로
 * 민다(등록부 `state-registry.js` 의 `claude.accounts`). 주기로 다시 받지 않는다 (PERF M1).
 * 사용률의 등급과 남은 시간은 서버가 셈한 값만 쓴다 (D-ASV-10).
 *
 * `ClaudeAccountsController` 가 목록 읽기·하단 묶음·팝오버·전환을 진다. App 은 이것을 `claude` 로 든다
 * (REFACTOR3_FE_APPCTL_SRS 9b). 부품 `ClaudeMaps`(`claude-maps.js`) `.maps` 가 탭 틴트·칩·계정 메뉴를 진다. 목록
 * `_claudeAccts` 와 시험·활동 패널이 읽는 펼침·팝오버 필드는 App 에 남는다. 화면 값의 순수 함수는
 * `claude-accounts-view.js`, 묶음과 팝오버를 그리고 전환하는 본체는 `claude-accounts-acts.js` 다 — 둘은 등록 계정이나 statusLine 값이
 * 있을 때 싣는 지연 묶음 `cacct` 다 (D-UQF-5).
 *
 * 로드 순서 계약: `app.js` 뒤.
 */

class ClaudeAccountsController extends Controller {
  constructor(app){
    super(app);
    this.maps=new ClaudeMaps(app);
  }

  _claudeAcctRestore(src){
    const flight=this.app.wsSync._restoreBegin('claudeAccounts');
    return stateFetch(src,'/api/claude-accounts').then(r=>{
      if(!this.app.wsSync._restoreLive('claudeAccounts',flight)) return;
      // 503 은 계정 기능이 없는 서버다(데이터 폴더 없음). 망 실패는 마지막 값을 지우지 않는다.
      if(r.ok&&r.data){
        this.app._claudeAccts=Array.isArray(r.data.accounts)?r.data.accounts:[];
        this._claudeAcctActiveSeen(this.app._claudeAccts);
        this.app._claudeAcctAuto=r.data.autoswitch||null;
        this.app._claudeAcctOtherSl=Array.isArray(r.data.otherStatusLines)?r.data.otherStatusLines:[];
      }else if(r.status===503){
        this.app._claudeAccts=[];
        this.app._claudeAcctAuto=null;
        this.app._claudeAcctOtherSl=[];
      }
      this.app.wsSync._restoreEnd('claudeAccounts',flight);
      this.app.agents.agentsRender();
      this._claudeAcctScreen();
      // FR-CAC-95a: 매핑은 탭·Repo·Explorer 가 쓴다. 계정 기능이 없는 서버면 받지 않는다.
      if(r.status===503){ if(this.app._claudeMaps){this.app._claudeMaps=null;this.maps._claudeMapsRepaint()} }
      else if(r.ok) return this.maps._claudeMapsLoad();
    });
  }

  _claudeAcctScreen(){
    const {_claudeAccts:own,_claudeAcctOtherSl:other}=this.app;
    if(Screens.ready('cacct')||!((own&&own.length)||(other&&other.length))) return;
    Screens.load('cacct').then(()=>this.app.agents.agentsRender(),()=>{});
  }

  _onClaudeAccountAlert(a){ return Screens.call('cacct',this,'_onClaudeAccountAlert',[a]) }

  /** FR-CAC-94a: 설정의 Claude 계정 패널이 열려 있으면 그것도 다시 받는다. */
  _onClaudeAccountsChanged(src){
    if(this.app.settings.section('claude')?._cacctPanelShown()) this.app.settings.section('claude')?._cacctRefreshSoft();
    return this._claudeAcctRestore(src);
  }

  /** FR-CAC-91: 계정별로 기억한 모양(`id → 넓음`). 기기의 취향이므로 local 에 둔다. */
  _claudeAcctFold(){
    const f=PrefStore.local.json(STORE_KEYS.claudeAcctFold,{});
    return f&&typeof f==='object'&&!Array.isArray(f)?f:{};
  }

  /** FR-CAC-91: 활성 계정이 바뀌면(어떤 경로든) 이전·새 활성 계정의 기억한 모양을 지워 기본값으로 그린다. */
  _claudeAcctActiveSeen(accounts){
    const cur=(accounts.find(a=>a.active)||{}).id||'';
    const prev=this._claudeAcctActiveId;
    this._claudeAcctActiveId=cur;
    if(prev===undefined||prev===cur) return;
    const f=this._claudeAcctFold();
    if(!(prev in f)&&!(cur in f)) return;
    delete f[prev]; delete f[cur];
    PrefStore.local.setJson(STORE_KEYS.claudeAcctFold,f);
  }
}
