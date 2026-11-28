/**
 * TerminalTool — 커서 깜빡임 (PERF 5.4, FR-ACT-4).
 *
 * 부품 `TermBlink`(터미널의 `blink`) 이다. 입력·포커스 뒤 `TERM_BLINK_IDLE_MS` 동안만 깜빡이고, 그 뒤로는 보이는 채로 멈춘다.
 *
 * 이전 동작: 포커스 터미널의 커서가 계속 깜빡였다(xterm 600 ms)
 * 새  동작: 마지막 입력·포커스에서 `TERM_BLINK_IDLE_MS` 뒤 멈춘다. 입력하거나 포커스를 얻으면 다시 깜빡인다
 * 이유:     깜빡임만으로 유휴 Chrome CPU 가 약 0.8%p, 프레임이 초당 약 1.4 늘었다(perf/M5_BASELINE). xterm 의 주기는 바꿀 수 없다
 */
class TermBlink {
  constructor(pane){ this.pane=pane; this._last=0; this._timer=null }

  /** 깜빡이게 하고, 멈출 때를 마지막 호출부터 센다. 타이머는 하나만 둔다 — 키마다 걸고 끊지 않는다. */
  wake(){
    const o=this.pane.term?.options;
    if(!o) return;
    this._last=Date.now();
    // 같은 값을 다시 쓰면 xterm 이 깜빡임 상태를 새로 세운다.
    if(o.cursorBlink!==true) o.cursorBlink=true;
    this._timer||=this._arm(TERM_BLINK_IDLE_MS);
  }

  _arm(ms){ return TIMERS.after(ms,()=>this._check(),{owner:this.pane}) }

  _check(){
    const o=this.pane.term?.options, left=TERM_BLINK_IDLE_MS-(Date.now()-this._last);
    this._timer=null;
    if(!o) return;
    if(left>0) this._timer=this._arm(left);
    else if(o.cursorBlink!==false) o.cursorBlink=false;
  }
}
