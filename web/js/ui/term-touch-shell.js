/**
 * 터미널 터치 스크롤의 부팅 쪽 껍데기 (PERF M7 F3, D-79).
 *
 * 본체(`term-touch.js`)는 `touch` 묶음이다 — 데스크톱 기본 부팅에는 터치가 없다. 터치를 할 수 있는 기기거나
 * 터치 스크롤이 서는 화면이면 칸을 열 때 싣고, 아니면 첫 `touchstart` 에서 싣는다. 본체가 `_tsWire`·`_flingStop`
 * 을 바꿔 단다.
 */
Object.assign(TerminalTool.prototype, {
  _initTouchScroll(){
    // UX_BATCH11_SRS FR-TCP-7·8: 길게 누르기는 OS 의 선택이다 — 그 배선은 `term-clip.js` 에 있다.
    this._wireNativeSelect();
    if(navigator.maxTouchPoints>0||this._tsTouch()){ this._tsWire(); return }
    const first=()=>{ this.el.removeEventListener('touchstart',first,true); this._tsWire() };
    this.el.addEventListener('touchstart',first,{capture:true,passive:true});
  },

  /** FR-MTS-6: 모바일 레이아웃이거나 주 포인터가 coarse(터치 기기)면 터치 스크롤이 선다. */
  _tsTouch(){
    if(window.app&&window.app.isMobile) return true;
    return !!(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);
  },

  _tsWire(){ return Screens.call('touch',this,'_tsWire',[]).catch(e=>ErrorLog.push('touch',(e&&e.message)||e)) },

  _flingStop(){},
});

Screens.register('touch');
