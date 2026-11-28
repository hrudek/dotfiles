#!/usr/bin/env bash
# Start pi as a herdr agent with its first prompt as a launch argument, then confirm the turn began.
# Usage: start-agent.sh <herdr-name> <pane-id> <prompt> [-- <pi args>...]
# The prompt is pi's initial message, not typed into the pane, so startup notices (pi or package
# updates) cannot swallow it. Backstop: if the agent is still idle, resend until it starts working.
# Exit 0: the agent started its turn. Exit 4: it did not; read the pane (herdr agent read <pane>).
set -uo pipefail
[[ $# -ge 3 ]] || { sed -n '2,6p' "$0" >&2; exit 2; }
name=$1 pane=$2 prompt=$3; shift 3; [[ ${1:-} == -- ]] && shift
out=$(herdr agent start "$name" --kind pi --pane "$pane" --timeout 60000 -- "$@" -- "$prompt" 2>&1) ||
	herdr agent get "$name" >/dev/null 2>&1 || { echo "agent start failed: $out" >&2; exit 4; }
status() { herdr agent get "$name" 2>/dev/null | jq -r '.result.agent.agent_status // empty'; }
active() { [[ $(status) =~ ^(working|blocked|done)$ ]]; }
herdr agent wait "$name" --until working --until blocked --until done --timeout 20000 >/dev/null 2>&1 && exit 0
active && exit 0
for _ in 1 2 3; do
	echo "$name still idle, resending its first prompt" >&2
	herdr agent prompt "$pane" "$prompt" --wait --until working --until blocked --timeout 15000 >/dev/null 2>&1 && exit 0
	active && exit 0
	sleep 3
done
echo "$name never started its turn: herdr agent read $pane --lines 40" >&2
exit 4
