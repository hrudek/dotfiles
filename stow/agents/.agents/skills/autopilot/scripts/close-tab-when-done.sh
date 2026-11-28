#!/usr/bin/env bash
# Close the run's tab once the root has finished its final reply.
# Usage: close-tab-when-done.sh <task-folder>
# Acts only if resume.md says "Close tab: yes" (tabs opened by the orchestrator) and "Status: done".
# Returns at once; a detached waiter closes the tab after the root settles, then checks again.
set -euo pipefail
[[ $# -eq 1 ]] || { echo "usage: close-tab-when-done.sh <task-folder>" >&2; exit 2; }
r=${1%/}/resume.md
f() { rg -m1 -i "^$1:\s*(\S+)" -r '$1' "$r" 2>/dev/null || true; }
[[ $(f 'Close tab') == yes ]] || { echo "tab stays: not opened by the orchestrator"; exit 0; }
[[ $(f Status) == "done" ]] || { echo "tab stays: Status is not done" >&2; exit 1; }
tab=$(f Tab) pane=$(f 'Root pane')
[[ -n $tab && -n $pane ]] || { echo "no Tab/Root pane in $r" >&2; exit 1; }
# Detached so it survives this tool call; waits for the root's final answer to settle.
setsid nohup bash -c '
	herdr agent wait "$1" --timeout 3600000 >/dev/null 2>&1
	st=$(herdr agent get "$1" 2>/dev/null | jq -r ".result.agent.agent_status // empty")
	[[ $st == done || $st == idle ]] && rg -qi "^Status:\s*done" "$3" && herdr tab close "$2" >/dev/null 2>&1
' _ "$pane" "$tab" "$r" </dev/null >/dev/null 2>&1 &
echo "tab $tab closes after the final reply"
