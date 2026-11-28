/**
 * 알림 맥박의 상수 (PERF 5.3, FR-ACT-3 · D-65·D-66). 지연 묶음 `attnpulse` 의 맨 앞이다 — 부팅 JS 에 넣지 않는다(D-32 와 같은 근거).
 */
// 주기는 ATTENTION_PULSE_SRS FR-ATP-1 의 2초 그대로이고, 갱신은 초당 8회다(NFR-ACT-2 상한 10).
const ATTN_PULSE_MS=2000;
const ATTN_PULSE_TICK_MS=125;
// 맥박이 도는 동안만 두는 규칙. 표식의 겹 전부이고, 겹은 합성 레이어로 올라가 opacity 를 바꿔도 다시 칠하지 않는다(5.3 측정).
const ATTN_PULSE_STYLE_ID='attn-pulse-style';
const ATTN_PULSE_SEL='.pn.attn::after,.pn-tab.attn::before,.sbl-item.attn::before,.sbl-item.attn:not(.si-group) .sbl-dot::before,'
  +'.ag-card.attn::before,.chat-row.attn::before,#attn-badge::before,'
  +'.sb-tab[data-panel="windows"] .sb-tab-badge::before,.sb-tab[data-panel="chat"].attn .sb-tab-badge::before,#attn-edge i';
const ATTN_PULSE_REDUCED_QUERY='(prefers-reduced-motion: reduce)';
