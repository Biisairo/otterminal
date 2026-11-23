#!/usr/bin/env bash
# 사용: rp-launch.sh <이슈ID> [추가 지시문]
set -e
i=$1; extra=${2:-}
cd /Users/me/personal/dongminal-rust/int
git worktree add -q -b rp/$i /Users/me/personal/dongminal-rust/$i rust-port
mkdir -p /Users/me/personal/dongminal-rust/$i/.claude && cp /Users/me/personal/dongminal-rust/int/.claude/settings.local.json /Users/me/personal/dongminal-rust/$i/.claude/
U=$(dmctl new-tab -n --at 2b931fad-95bc-4d7b-b5ca-bb1a739fc6d5 --name "rp $i" | jq -r '.newTabs[0].uuid')
sleep 2; echo "$i $U" >> /Users/me/personal/dongminal-rust/int/rust-port/coord/rp-tabs.txt
dmctl send-input --at $U --execute "cd /Users/me/personal/dongminal-rust/$i && claude" >/dev/null
dmctl wait --at $U --for ready --timeout-ms 90000 >/dev/null
( /Users/me/personal/dongminal-rust/int/rust-port/coord/rp-brief.sh $i $U; [ -n "$extra" ] && printf '\n추가: %s\n' "$extra" ) | dmctl msg --to $U - >/dev/null
echo "$i $U"
