const RUN_STATE_LABEL = {
  open: t('runs.st_open'), closed: t('runs.st_closed'), aborted: t('runs.st_aborted'),
  starting: t('runs.st_starting'), ready: AGENT_STATE_LABEL.idle,
  working: t('runs.st_working'), waiting: t('runs.st_waiting'), 'waiting-children': t('runs.st_waiting_children'),
  done: t('runs.st_done'), failed: t('runs.st_failed'), lost: t('runs.st_lost'),
  released: t('runs.st_released'), succeeded: t('runs.st_succeeded'),
};

function runLabelOf(table, v) { return Object.hasOwn(table, v || '') ? table[v] : (v || '') }
function runStateLabel(state) { return runLabelOf(RUN_STATE_LABEL, state) }
