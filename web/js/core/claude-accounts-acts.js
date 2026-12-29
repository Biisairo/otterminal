Object.assign(ClaudeAccountsController.prototype,{
  _acctList(){ return this.app._claudeAccts },

  _acctTitle(){ return t('cacct.title') },

  _acctUrl(act,query){ return '/api/claude-accounts/'+act+(query?'?'+query:'') },

  /** FR-CAC-100a: 서버의 계정 알림. 자동 전환은 알림(ok), 나머지는 주의(err) 토스트다. */
  _onClaudeAccountAlert(a){
    const text=claudeAcctAlertText(a);
    if(text) Toast.show(text,a.kind==='autoswitch'?'ok':'err');
  },

  _claudeAcctFoldToggle(id){
    const f=this._claudeAcctFold();
    const a=(this._acctList()||[]).find(x=>x.id===id);
    const wide=typeof f[id]==='boolean'?f[id]:!!(a&&a.active);
    f[id]=!wide;
    PrefStore.local.setJson(STORE_KEYS.claudeAcctFold,f);
    this.app.agents.agentsRender();
  },

  /**
   * FR-CAC-91: 요약 오버레이. 한 번에 하나이고 기억하지 않는다. 바깥 누름은 `_claudeAcctPopDismiss` 가, Esc 는
   * EscapeStack 캡처 층 항목이 닫는다(REFACTOR3_FE_ESC_SRS FR-FEE-7).
   */
  _claudeAcctPopToggle(id){
    const opening=this.app._claudeAcctPopId!==id;
    this.app._claudeAcctPopId=opening?id:null;
    if(opening&&!this._claudeAcctPopWired){
      this._claudeAcctPopWired=true;
      document.addEventListener('pointerdown',e=>this._claudeAcctPopDismiss(e),true);
    }
    if(!this._claudeAcctPopEsc) this._claudeAcctPopEsc={active:()=>!!this.app._claudeAcctPopId,close:()=>this._claudeAcctPopClose()};
    if(opening) EscapeStack.push(this._claudeAcctPopEsc); else EscapeStack.remove(this._claudeAcctPopEsc);
    this.app.agents.agentsRender();
  },

  /** 칸 누름은 칸의 처리기(`_claudeAcctPopToggle`)가 맡는다 — 여기서 닫으면 같은 칸이 다시 연다. */
  _claudeAcctPopDismiss(e){
    if(!this.app._claudeAcctPopId) return;
    if(e.target&&e.target.closest&&e.target.closest('.cacct-pop,.cacct')) return;
    this._claudeAcctPopClose();
  },

  _claudeAcctPopClose(){
    if(this._claudeAcctPopEsc) EscapeStack.remove(this._claudeAcctPopEsc);
    this.app._claudeAcctPopId=null;
    this.app.agents.agentsRender();
  },

  /** FR-CAC-62·63: 확인을 받은 뒤의 사용. 결과는 언제나 알리고, 목록을 다시 받는다. */
  async _claudeAcctReset(id,item){
    const body={id,program:item.program};
    if(item.grantId) body.grantId=item.grantId;
    const r=await apiPost('/api/claude-accounts/reset',body);
    if(!r.ok){ Toast.show(apiErrText(r,t('cacct.rs.use')),'err'); return r }
    const res=r.data&&r.data.result;
    Toast.show(t('cacct.rs.r.'+res),res==='reset'?'ok':'err');
    await this._claudeAcctRestore();
    return r;
  },

  /** FR-CAC-62: 확인 대화상자. "사용" 을 골라야만 보낸다 — 한정된 자원을 되돌릴 수 없게 쓴다 (D-CAC-4). */
  _claudeAcctResetAsk(v,item){
    const body=document.createElement('div');
    for(const line of [v.name+' — '+item.name,item.confirm.clears,item.confirm.left,item.confirm.ends,item.confirm.weekly,t('cacct.rs.irreversible')]){
      if(!line) continue;
      const p=document.createElement('p');
      p.textContent=line;
      body.appendChild(p);
    }
    const m=UIKit.modal({
      title:t('cacct.rs.confirm_title'),
      cls:'cacct-reset-confirm',
      boxCls:'ui-modal-sm',
      body,
      actions:[
        {label:t('core.cancel')},
        {label:t('cacct.rs.confirm_use'),kind:'primary',onClick:()=>this._claudeAcctReset(v.id,item)},
      ],
    });
    document.body.appendChild(m.el);
  },

  /** 동작 하나. 실패는 알리고, 성공하면 목록을 다시 받는다 (방송도 오지만 이 탭이 먼저 본다). */
  async _claudeAcctAct(path,body,what){
    const r=await apiPost(path,body);
    if(!r.ok){ Toast.show(apiErrText(r,what),'err'); return r }
    await this._claudeAcctRestore();
    return r;
  },

  /** FR-CAC-36: 떠나는 계정이 고정 실행 중이면 막지 않고 알린다 (D-CAC-28). */
  _claudeAcctPinnedToast(r){
    const s=r&&r.ok?claudeAcctPinnedNotice(r.data):'';
    if(s) Toast.show(s,'');
    return r;
  },

  async _claudeAcctSwitch(id){
    return this._claudeAcctPinnedToast(await this._claudeAcctAct(this._acctUrl('switch'),{id},t('cacct.switch')));
  },

  /** FR-CAC-31·31a·92: 스마트 전환. `best` 가 머물면 서버가 준 이유를 알린다. */
  async _claudeAcctSmart(strategy){
    const r=await this._claudeAcctAct(this._acctUrl('switch'),{strategy},t(claudeAcctKey('cacct.smart.',strategy)));
    if(r.ok&&r.data&&r.data.reason) Toast.show(t(claudeAcctKey('cacct.reason.',r.data.reason)),'');
    return this._claudeAcctPinnedToast(r);
  },

  /** FR-CAC-92: "전환 ▾" 의 세 항목 메뉴. */
  _claudeAcctSmartMenu(at){
    UIKit.menu(['next','next-available','best'].map(s=>({id:s,label:t(claudeAcctKey('cacct.smart.',s)),onClick:()=>this._claudeAcctSmart(s)})),
      {at,cls:'cacct-smart-menu'});
  },

  /** FR-CAC-111: 최근 50건의 전환 기록 대화상자. 설정의 "기록" 이 연다. */
  async _claudeAcctHistory(){
    const r=await apiGet(this._acctUrl('history','limit='+CLAUDE_ACCT_HISTORY_LIMIT));
    if(!r.ok){ Toast.show(apiErrText(r,t('cacct.hist.open')),'err'); return r }
    const rows=claudeAcctHistoryRows(r.data&&r.data.entries,this._acctList());
    const body=document.createElement('div');
    body.className='cacct-hist ui-scroll-sm';
    if(!rows.length) body.appendChild(domEl('p','cacct-hist-empty',t('cacct.hist.empty')));
    for(const x of rows){
      const row=body.appendChild(domEl('div','cacct-hist-row'));
      row.appendChild(domEl('span','cacct-hist-time',x.time));
      row.appendChild(domEl('span','cacct-hist-move',x.from+' → '+x.to));
      row.appendChild(domEl('span','cacct-hist-meta',x.trigger+' · '+x.by));
    }
    const m=UIKit.modal({title:t('cacct.hist.title'),cls:'cacct-history',boxCls:'ui-modal-lg',body,actions:[{label:t('core.close')}]});
    document.body.appendChild(m.el);
    return r;
  },

  /** FR-CAC-58: 1분 안에 조회했거나 물러나는 중이면 서버가 409 로 다음 가능 시각을 알린다. */
  _claudeAcctRefresh(id){ return this._claudeAcctAct(this._acctUrl('refresh'),{id},t('cacct.refresh')) },

  /** FR-CAC-91: 오버레이를 패널 옆에 놓는다. 그린 뒤 한 프레임 뒤에 잰다 — 붙기 전에는 크기가 없다. */
  _claudeAcctPopPlaceEl(box,pop){
    if(!box.isConnected) return;
    const panel=box.closest('#agents-panel')||box;
    const p=claudeAcctPopPlace(box.getBoundingClientRect(),panel.getBoundingClientRect(),
      pop.offsetWidth,pop.offsetHeight,window.innerWidth,window.innerHeight);
    pop.style.left=p.left+'px';
    pop.style.top=p.top+'px';
    pop.style.width=p.width+'px';
    pop.dataset.side=p.side;
    pop.style.visibility='';
  },

  _claudeAcctFootFill(foot,view){
    const head=foot.appendChild(domEl('div','act-usage-head'));
    head.appendChild(domEl('span','act-usage-name',this._acctTitle()));
    head.appendChild(domEl('span','cacct-auto'+(view.auto.on?' on':''),view.auto.text));
    // UX_AUDIT_FIX_SRS FR-UXF-100: 메뉴를 여는 꺾쇠는 라벨 뒤의 아이콘이다(이전 카탈로그 글자 `▾`).
    if(view.next) head.appendChild(UIKit.button({label:t('cacct.smart.menu'),kind:'ghost',size:'sm',cls:'cacct-smart',
      onClick:e=>{e.stopPropagation();const r=e.currentTarget.getBoundingClientRect();this._claudeAcctSmartMenu({x:r.left,y:r.bottom})}}))
      .appendChild(UIKit.icon('ellipsis',{size:'sm'}));
    for(const a of view.accounts) foot.appendChild(this._claudeAcctEl(a));
  },

  /** FR-ASV-41: 창 블록 — 이름과 사용률 / 막대 / 남은 시간. */
  _claudeAcctWinEl(parent,w){
    const win=parent.appendChild(domEl('div','act-usage-win'+(w.level==='warn'||w.level==='critical'?' lv-'+w.level:'')));
    win.title=w.title;
    const top=win.appendChild(domEl('div','act-usage-top'));
    top.appendChild(domEl('span','act-usage-label',w.label));
    top.appendChild(domEl('span','act-usage-used',w.used));
    const track=win.appendChild(domEl('div','act-usage-track'));
    track.appendChild(domEl('div','act-usage-fill')).style.width=w.fill+'%';
    if(w.reset) win.appendChild(domEl('div','act-usage-reset',w.reset));
    return win;
  },

  /** FR-CAC-91: 계정 묶음 — 색 바(모양 바꾸기) / 머리(색 점·이름·활성·상태·n분 전) / 넓으면 막대, 좁으면 머리에 작은 막대 / 오버레이. 색 바 밖을 누르면 오버레이. */
  _claudeAcctEl(v){
    const box=document.createElement('div');
    box.className='cacct'+(v.active?' active':'')+(v.wide?' wide':'')+(v.pop?' pop':'');
    box.dataset.id=v.id;
    const bar=box.appendChild(domEl('div','cacct-bar'));
    bar.style.background='var(--'+v.color+')';
    bar.addEventListener('click',e=>{e.stopPropagation();this._claudeAcctFoldToggle(v.id)});
    box.addEventListener('click',()=>this._claudeAcctPopToggle(v.id));
    const head=box.appendChild(domEl('div','cacct-head'));
    head.title=v.title;
    const who=head.appendChild(domEl('span','cacct-who'));
    who.appendChild(domEl('span','cacct-dot')).style.background='var(--'+v.color+')';
    who.appendChild(domEl('span','cacct-name',v.name));
    if(v.active) who.appendChild(domEl('span','cacct-active',t('cacct.active')));
    if(v.status) who.appendChild(domEl('span','cacct-st',v.status)).title=v.status;
    if(v.age) who.appendChild(domEl('span','cacct-age',v.age));
    if(!v.wide) this.app.agents.list._actCellsEl(head,v.mini);
    if(v.wide) for(const b of v.bars) this._claudeAcctWinEl(box,b);
    const m=v.more;
    if(!m) return box;
    const more=box.appendChild(document.createElement('div'));
    more.className='cacct-pop ui-scroll-sm';
    more.style.visibility='hidden';
    more.addEventListener('click',e=>e.stopPropagation());
    TIMERS.frame(()=>this._claudeAcctPopPlaceEl(box,more),{owner:this.app,label:'cacct-pop'});
    const ph=more.appendChild(domEl('div','cacct-pop-head'));
    const top=ph.appendChild(domEl('div','cacct-pop-top'));
    top.appendChild(domEl('span','cacct-dot')).style.background='var(--'+v.color+')';
    top.appendChild(domEl('span','cacct-pop-name',v.name));
    if(v.active) top.appendChild(domEl('span','cacct-active',t('cacct.active')));
    if(v.title&&v.title!==v.name) ph.appendChild(domEl('div','cacct-pop-title',v.title));
    if(m.status) ph.appendChild(domEl('div','cacct-pop-st',m.status));
    if(m.relogin) ph.appendChild(domEl('div','cacct-relogin',m.relogin));
    const usage=domEl('div','cacct-pop-sec');
    for(const b of v.bars) this._claudeAcctWinEl(usage,b);
    for(const b of m.scoped) this._claudeAcctWinEl(usage,b);
    if(v.bars.length||m.scoped.length||m.pace) more.appendChild(usage);
    if(m.pace) usage.appendChild(domEl('div','cacct-pace'+(m.pace.warn?' warn':''),m.pace.text));
    if(m.spend||m.login){
      const info=more.appendChild(domEl('div','cacct-pop-sec'));
      if(m.spend) info.appendChild(domEl('div','cacct-spend',m.spend));
      if(m.login) info.appendChild(domEl('div','cacct-login'+(m.login.warn?' warn':''),m.login.text));
    }
    if(m.resets.length||m.resetsUnknown){
      const sec=more.appendChild(domEl('div','cacct-pop-sec cacct-resets'));
      const rh=sec.appendChild(domEl('div','cacct-resets-h',t('cacct.rs.title')));
      if(m.resetsAge) rh.appendChild(domEl('span','cacct-resets-age',m.resetsAge));
      if(m.resetsUnknown) sec.appendChild(domEl('div','cacct-resets-unknown',t('cacct.rs.unknown')));
      for(const it of m.resets){
        const row=sec.appendChild(domEl('div','cacct-rs'));
        const txt=row.appendChild(domEl('div','cacct-rs-txt'));
        txt.appendChild(domEl('span','cacct-rs-name',it.name));
        if(it.detail) txt.appendChild(domEl('span','cacct-rs-detail',it.detail));
        if(it.usable) row.appendChild(UIKit.button({label:t('cacct.rs.use'),size:'sm',cls:'cacct-rs-use',
          onClick:e=>{e.stopPropagation();this._claudeAcctResetAsk(v,it)}}));
      }
    }
    const acts=more.appendChild(domEl('div','cacct-acts'));
    acts.appendChild(UIKit.button({label:t('cacct.refresh'),kind:'ghost',size:'sm',cls:'cacct-refresh',
      onClick:e=>{e.stopPropagation();this._claudeAcctRefresh(v.id)}}));
    if(m.canSwitch) acts.appendChild(UIKit.button({label:t('cacct.switch'),kind:m.relogin?'ghost':'primary',size:'sm',cls:'cacct-switch',
      onClick:e=>{e.stopPropagation();this.app._claudeAcctPopId=null;this._claudeAcctSwitch(v.id)}}));
    if(m.signIn) acts.appendChild(UIKit.button({label:t('aacct.sign_in'),kind:'primary',size:'sm',cls:'cacct-sign-in',
      onClick:e=>{e.stopPropagation();this._claudeAcctPopClose();this.signIn(v.id)}}));
    return box;
  },
});
