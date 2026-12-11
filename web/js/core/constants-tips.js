/**
 * Otterminal — 툴팁 문구 (REFACTOR3_FE_REST5_SRS FR-FR5-20).
 *
 * `constants.js` 의 툴팁 절(UX_BATCH5_SRS 묶음 C)을 그대로 옮겼다 — 값과 이름은 그대로다.
 * `constants-sandbox.js` 뒤에 로드된다.
 */
// ── 툴팁 (UX_BATCH5_SRS 묶음 C / FR-TIP-1·2·4) ──
//
// 라벨이 한두 낱말인 버튼들이다 — `예`·`아니오`·`확인`·`복사` 는 **무엇을** 하는지
// 말하지 않는다. 문자열은 상수 표에 산다 (FR-TIP-4).
const TIP_NOTIFY_OK=t('tip.notify_ok');
/** UX_AUDIT_FIX_SRS FR-UXF-76: 상단바 칸 수의 툴팁 머리. 뒤에 수가 붙는다. */
const TIP_SLOT_COUNT=t('tip.slot_count');
const TIP_CLOSE_TOOL=t('tip.close_tool');
const TIP_CLOSE_CANCEL=t('tip.close_cancel');
const TIP_CLOSE_SAVE=t('tip.close_save');
const TIP_CLOSE_BG=t('tip.close_bg');
const TIP_SBX_CANCEL=t('tip.sbx_cancel');
const TIP_SBX_SETTINGS=t('tip.sbx_settings');
const TIP_SBX_UNAVAILABLE={
  missing:t('tip.sbx_unavailable_missing'),
  stopped:t('tip.sbx_unavailable_stopped'),
};
const TIP_COPY_DO=t('tip.copy_do');
const TIP_COPY_CLOSE=t('tip.copy_close');
const TIP_DEL_OK=t('tip.del_ok');
const TIP_DEL_CANCEL=t('tip.del_cancel');
const TIP_BG_KILL_YES=t('tip.bg_kill_yes');
const TIP_BG_KILL_NO=t('tip.bg_kill_no');
const TIP_RUNS_DEL=t('tip.runs_del');
const TIP_RUNS_YES=t('tip.runs_yes');
const TIP_RUNS_NO=t('tip.runs_no');
const TIP_CHAT_CREATE=t('tip.chat_create'); // PEER_CHAT_SRS §3.11
const TIP_CHAT_CANCEL=t('tip.chat_cancel');
const TIP_CHAT_CMD_RUN=t('tip.chat_cmd_run'); // PEER_CHAT_SRS §3.12
const TIP_CHAT_CMD_CANCEL=t('tip.chat_cmd_cancel');
// FR-TIP-2: Activity 탭 줄. 라벨은 카탈로그 말이고 툴팁은 영어다 (PEER_CHAT_SRS §3.11).
const TIP_ACT_AGENTS=t('tip.act_agents');
const TIP_ACT_BG=t('tip.act_bg');
const TIP_ACT_RUNS=t('tip.act_runs');
/**
 * `12-func-ui.md FUI-04`: **Run 을 UI 에서 멈출 길이 없었다.**
 *
 * 유일한 출구가 `삭제` 였고 그것은 **기록까지 지운다** — 진행 중인 Run 을
 * 멈추려면 무엇이 있었는지도 함께 잃어야 했다. 서버는 `close`·`detach` 를
 * 이미 노출하고 있었으므로 없던 것은 화면뿐이다.
 */
const TIP_RUNS_CLOSE=t('tip.runs_close');
const TIP_RUNS_CLOSE_YES=t('tip.runs_close_yes');
const TIP_RUNS_DETACH=t('tip.runs_detach');
const TIP_RUNS_RECOVER_ONE=t('tip.runs_recover_one');
const TIP_RUNS_RECOVER_ALL=t('tip.runs_recover_all');
const TIP_RUNS_RECOVER_FORCE=t('tip.runs_recover_force');
const TIP_RUNS_ROOM_RECREATE=t('tip.runs_room_recreate');
// FR-TIP-1: 단축키 설정의 두 버튼. 키 조합과 `↺` 가 라벨이라 무엇을 하는지는
// 툴팁만 말할 수 있다.
const SHORTCUT_REBIND_TITLE='Click, then press the keys you want for this action';
const SHORTCUT_RESET_TITLE='Reset this shortcut to its default';
// FR-TIP-4 (OPTIMIZE_REFACTOR_SRS FR-OPT-14-3): 요소를 만드는 자리에 적혀 있던 것들.
const TIP_BACKUP_REVERT=t('tip.backup_revert');
const TIP_ATTN_CLEAR_ALL=t('tip.attn_clear_all');
const TIP_ATTN_DISMISS=t('tip.attn_dismiss');
const TIP_PRESET_DEFAULT=t('tip.preset_default');
const TIP_PRESET_LOAD=t('tip.preset_load');
const TIP_PRESET_DEL=t('tip.preset_del');
const TIP_PRESET_KEEP=t('tip.preset_keep');
const TIP_ACCESS_DEL=t('tip.access_del');
const TIP_SBX_MOUNT_DEL=t('tip.sbx_mount_del');
const TIP_THEME_LIST=t('tip.theme_list');
const TIP_THEME_PREVIEW=t('tip.theme_preview');
const TIP_SIDEBAR_CLOSE=t('tip.sidebar_close');
const TIP_MOBILE_ACTIVITY=t('tip.mobile_activity');
// MOBILE_UX_OVERHAUL_SRS FR-MUX-75: 작업 중인 에이전트가 있으면 단추의 이름이 그 수를 말한다.
const TIP_MOBILE_ACTIVITY_WORKING=t('tip.mobile_activity_working');
// REFACTOR3_FE_FIX_SRS FR-FFX-1·4 (P8-2): 작업 중 점은 `aria-hidden` 이다 — 툴팁과 접근 이름이 대신 말한다.
const TIP_STATE_SEP=' — ';
const TIP_WORKING_COUNT=t('tip.working_count');
// FR-MUX-72: 모바일 사용량 요약 줄. 펼침·접힘에 따라 이름이 바뀐다.
const TIP_USAGE_SUM_OPEN=t('tip.usage_sum_open');
const TIP_USAGE_SUM_CLOSE=t('tip.usage_sum_close');
const TIP_SETTINGS_BACK=t('tip.settings_back');
// REFACTOR3_FE_REST2_SRS FR-FR2-15 (FC-22): 코드에 박혀 있던 툴팁.
const TIP_EDGE_INVITE_SEND=t('tip.edge_invite_send');
const TIP_EDGE_NOTIFY=t('tip.edge_notify');
const TIP_EDGE_INVITE_ACCEPT=t('tip.edge_invite_accept');
const TIP_EDGE_INVITE_REJECT=t('tip.edge_invite_reject');
const TIP_LIMIT_STATUSLINE=t('tip.limit_statusline');
const TIP_CHAT_NEW_GROUP=t('tip.chat_new_group');
const TIP_CHAT_ROOM_MORE=t('tip.chat_room_more');
const TIP_CHAT_ROOM_ACTIONS=t('tip.chat_room_actions');
const TIP_PANEL_COLLAPSE=t('tip.panel_collapse');
const TIP_PANEL_EXPAND=t('tip.panel_expand');
const TIP_PANEL_CLOSE=t('tip.panel_close');
const TIP_AG_GROUP_EXPAND=t('tip.ag_group_expand');
const TIP_AG_GROUP_COLLAPSE=t('tip.ag_group_collapse');
const TIP_KEYBAR_UP=t('tip.keybar_up');
const TIP_KEYBAR_DOWN=t('tip.keybar_down');
const TIP_KEYBAR_DEL=t('tip.keybar_del');
const TIP_KEYBAR_EDIT=t('tip.keybar_edit');
const TIP_KEYBAR_ADD=t('tip.keybar_add');
const TIP_KEYBAR_SAVE=t('tip.keybar_save');
const TIP_THEME_HUE=t('tip.theme_hue');
const TOOLTIP_DELAY_MS=300;
const TOOLTIP_EDGE_PX=4;
const TOOLTIP_GAP_PX=6;
const TOOLTIP_NAV_KEYS=['Tab','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End'];
