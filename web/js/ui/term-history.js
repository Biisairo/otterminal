/**
 * 위로 스크롤 받기 (PERF FR-TRM-5, D-20 · `perf/M2_DESIGN.md` §2.7).
 *
 * 실시간 xterm 의 기록 맨 위에서 더 올리면 데몬 줄 저장소에서 그 위 구간을 받아, 같은 칸 위에 덮은 읽기 전용
 * xterm(기록 보기)에 그린다. 실시간 버퍼는 건드리지 않고, 기록 보기가 떠 있는 동안에도 출력은 실시간 xterm 으로,
 * 입력은 서버로 그대로 간다. 기록 보기 맨 위에 닿으면 다음 구간을 받아 위에 붙인다(xterm 은 위에 끼울 수 없어
 * 다시 그리고 보던 자리를 지킨다). 맨 아래에서 더 내리거나 Esc 를 누르거나 입력하면 닫힌다.
 *
 * 줄 번호: 스냅숏 `SEQ` 꼬리의 첫 기록 줄 번호가 버퍼 0행의 번호다. 그 행에 표지(marker)를 달고, 맨 윗줄 번호는
 * 표지 위의 논리 줄 수를 빼서 센다. 표지가 위로 밀려 사라지기 전에 아래로 옮긴다. 데몬(alacritty)은 ED2 때
 * 화면을 기록으로 밀어 올리고 xterm.js 는 그러지 않아 번호가 어긋날 수 있다 — 그래서 요청은 맨 윗줄까지 함께
 * 받아 글자를 맞춰 보고, 어긋났거나 번호를 잃었으면(ED3·재생) 한 번 다시 깨워 스냅숏으로 번호를 새로 세운다.
 */

/** 행 `[a, b)` 에서 시작하는 논리 줄 수(감싼 이음 행은 세지 않는다). */
function termHistStarts(buf,a,b){
  let n=0;
  for(let i=a;i<b;i++){ const l=buf.getLine(i); if(l&&!l.isWrapped) n++ }
  return n;
}

class TermHistory {
  constructor(pane){
    this.pane=pane;
    this.mk=null; this.mkNo=0;          // 표지와 그 행에서 시작하는 줄의 번호
    this.view=null; this.el=null;       // 기록 보기
    this.lines=[]; this.from=0; this.top=0;
    this.asking=false;                  // 답을 기다리는 중 — 두 벌로 묻지 않는다
    this.want=-1;                       // 다시 깨운 뒤 이어서 열 `before`(-1 은 없음)
    this.resynced=false;                // 이번 열기에서 이미 한 번 다시 깨웠다
    this.verify=null;                   // 답의 마지막 줄과 맞춰 볼 맨 윗줄 글자
    this.kept=null; this.gest=null;
    this.hit=-1; this.hitDeco=null;
  }

  _buf(){ const xt=this.pane.term; return xt&&xt.buffer&&xt.buffer.active }

  /** 스냅숏 `SEQ` 의 첫 기록 줄 번호. 스냅숏을 다 그린 뒤 0행에 표지를 단다. */
  base(no,marks){
    const xt=this.pane.term;
    if(!xt) return;
    // 스냅숏 글자는 아직 출력 묶음(`_doFlush` 대기)에 있을 수 있다 — 먼저 xterm 에 넣어야 0행이 스냅숏 첫 줄이다.
    if(this.pane._flushScheduled) this.pane.output._doFlush();
    xt.write('',()=>{
      this._drop();
      this.pane.marks.push([null]); if(marks) this.pane.marksOn().catch(()=>{});
      const b=this._buf();
      if(!b||b.type!=='normal') return;
      this._mark(0,no);
      if(this.kept) this._restore();
      if(this.want>=0){ const w=this.want; this.want=-1; this._ask(w===Infinity?this.topNo():w,true) }
    });
  }

  _drop(){ if(this.mk){ const m=this.mk; this.mk=null; try{m.dispose()}catch{} } }

  _mark(row,no){
    const xt=this.pane.term, b=this._buf();
    const m=xt.registerMarker(row-(b.baseY+b.cursorY));
    if(!m) return;
    this.mk=m; this.mkNo=no;
    m.onDispose(()=>{ if(this.mk===m) this.mk=null });
  }

  /** 출력을 그린 뒤마다: 표지가 위쪽 가장자리에 가까우면 화면 바로 위의 줄 시작 행으로 옮긴다. */
  track(){
    const b=this._buf();
    if(!this.mk||!b||b.type!=='normal'||this.mk.line>=TERM_HISTORY_REANCHOR_ROWS) return;
    let row=b.baseY-1;   // 기록 행은 바뀌지 않는다(화면 행은 앱이 고쳐 쓴다)
    while(row>this.mk.line&&b.getLine(row)&&b.getLine(row).isWrapped) row--;
    if(row<=this.mk.line) return;
    const no=this.mkNo+termHistStarts(b,this.mk.line,row);
    this._drop();
    this._mark(row,no);
  }

  /** 버퍼 맨 윗줄의 번호. 번호를 모르면 -1. */
  topNo(){
    const b=this._buf();
    if(!this.mk||!b) return -1;
    return this.mkNo-termHistStarts(b,0,this.mk.line);
  }

  _later(key,...a){
    const g=this.gest={};
    const mine=()=>{ if(this.gest!==g) return false; this.gest=null; return !!this.pane.term };
    Screens.load('uiact').then(()=>{ if(mine()) this[key](...a) },mine);
  }

  enter(){ if(!this.gest) this._later('enter') }

  openAt(no){ this._later('openAt',no) }

  /**
   * 실시간 xterm 에 키가 왔다. Esc 는 닫고 삼킨다(true). 선택의 복사와 Shift+PageUp·PageDown 은 기록 보기가 받는다(true). 수식 키만 누른 것 말고 다른 키는 기록 보기를 닫고 그대로
   * 터미널로 보낸다(false) — 입력은 막히지 않는다. Shift+PageUp 은 맨 위에서 기록 보기를 연다.
   */
  onKey(e){
    if(e.type!=='keydown') return false;
    if(!this.view){
      if(e.shiftKey&&e.key==='PageUp') this.onUp();
      // 답을 기다리는 동안 입력했으면 답이 와도 열지 않는다.
      else if(!TERM_HISTORY_KEEP_KEYS.has(e.key)){ this.asking=false; this.verify=null; this.want=-1; this.gest=null }
      return false;
    }
    if(!this._viewKey(e)) return false;
    e.preventDefault?.();
    return true;
  }

  /** 잠들거나 다시 깨울 때: 표지를 버리고 기록 보기를 닫는다. 이어서 열 요청(`want`)은 남긴다. */
  sleep(){ this._drop(); this.asking=false; this.verify=null; this.gest=null; if(this.view) this._close(false) }

  /** 실시간 xterm 의 휠·Shift+PageUp: 맨 위에서 더 올리면 연다. */
  onUp(){
    const b=this._buf();
    if(!b||b.type!=='normal'||b.viewportY>0) return;
    this.enter();
  }

  get isOpen(){ return !!this.view }
}
