// @ts-check
/**
 * 알림 맥박 (PERF 5.3, FR-ACT-3 · D-65·D-66).
 *
 * 이전 동작: 표식마다 CSS 무한 애니메이션(`attn-pulse-fade`·`attn-edge-pulse` 2s ease-in-out)이 돌았다. Chrome 은 그동안
 *           화면 주사율로 프레임을 만든다 — 알림만 켠 유휴에서 초당 약 100 프레임, Chrome CPU 4 → 13~21% (perf/M5_BASELINE).
 *           `steps()` 로 바꿔도 프레임 수는 같다(5.1 실험).
 * 새  동작: 맥박이 도는 동안 규칙 하나(`ATTN_PULSE_SEL`)를 두고, 타이머가 초당 8회 그 규칙의 opacity 를 바꾼다. 겹은
 *           `will-change: opacity` 로 합성 레이어에 올라가 다시 칠하지 않는다. 알림이 없어지면 규칙을 지워 레이어도 놓는다.
 *           모양은 같다 — 2초 주기, 양 끝 1, 가운데 0. 곡선은 ease-in-out 에 가까운 코사인이다. 모든 표식이 같은 위상으로 뛴다.
 * 이유:     사용자 결정 D-65 — 맥박은 두고 화면 갱신 횟수만 줄인다. 표식마다 CSS 변수를 쓰는 방식은 칸 전체의 스타일을
 *           다시 계산하고 겹을 다시 칠해 메인 스레드가 0.9 → 5.4~5.8% 였다. 규칙 하나 + 합성 레이어는 2.7~2.8% 다(5.3 측정).
 *
 * 숨은 페이지에서는 멎는다(`TimerHub.every` 의 기본 `whenHidden:'pause'`). 움직임 줄이기면 돌지 않는다(FR-ATP-5) —
 * 규칙이 없으면 표식은 정지 표식(opacity 1)이다.
 */

/**
 * 맥박의 opacity. `ms` 는 맥박이 선 뒤 지난 시간이다.
 * @param {number} ms
 * @returns {number}
 */
function attnPulseOpacity(ms){
  const phase=(ms%ATTN_PULSE_MS)/ATTN_PULSE_MS;
  return +((1+Math.cos(2*Math.PI*phase))/2).toFixed(3);
}

class AttnPulse extends Controller {
  /** @param {{_attn:Map<string,unknown>}} app */
  constructor(app){
    super(app);
    /** @type {{stop:()=>void}|null} */
    this._job=null;
    this._t0=0;
    /** @type {HTMLStyleElement|null} */
    this._el=null;
    this._mq=typeof matchMedia==='function'?matchMedia(ATTN_PULSE_REDUCED_QUERY):null;
    if(this._mq) this.listen(this._mq,'change',()=>this.sync());
  }

  /** 알림이 있고 움직임 줄이기가 아니면 돌고, 아니면 멎는다. `AttnController._pulseSync` 가 부른다. */
  sync(){
    const on=this.app._attn.size>0&&!(this._mq&&this._mq.matches);
    if(on&&!this._job){
      const el=document.createElement('style');
      el.id=ATTN_PULSE_STYLE_ID;
      el.textContent=ATTN_PULSE_SEL+'{opacity:1;will-change:opacity}';
      document.head.appendChild(el);
      this._el=el;
      this._t0=Date.now();
      this._job=TIMERS.every({id:'attn-pulse',owner:this,every:()=>ATTN_PULSE_TICK_MS,run:()=>this._tick(),immediate:true});
    }else if(!on&&this._job){
      this._job.stop();
      this._job=null;
      if(this._el) this._el.remove();
      this._el=null;
    }
  }

  _tick(){
    const rule=/** @type {CSSStyleRule|undefined} */ (this._el&&this._el.sheet&&this._el.sheet.cssRules[0]);
    if(rule) rule.style.opacity=String(attnPulseOpacity(Date.now()-this._t0));
  }
}
