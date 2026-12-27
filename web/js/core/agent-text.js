function agentStateOf(info){
  return info&&info.failed&&info.state===ACTIVITY_STATE.DONE?AGENT_STATE_FAILED:info&&info.state;
}

function agentPlainAnswer(s){
  return s.replace(/```\w*/g,' ').replace(/^#\s+|(^|\s)#{2,6}\s+/g,'$1').replace(/\*\*(\S(?:.*?\S)?)\*\*/g,'$1').replace(/`([^`]+)`/g,'$1').replace(/\s+/g,' ').trim();
}

function agentDetailText(info){
  const d=(info&&info.detail)||'';
  const st=agentStateOf(info);
  if(st===AGENT_STATE_FAILED) return /^(rate_limit|authentication_failed|billing_error|server_error|max_output_tokens)$/.test(d)?t('activity.fail.'+d):'';
  return st===ACTIVITY_STATE.DONE?agentPlainAnswer(d):d;
}
