#!/usr/bin/env bash
# List t3-autopilot runs of one repo.
# Usage: runs.sh [repo-name]   (default: the repo of $PWD; for a .bare layout the folder holding .bare)
# TSV: task-folder  status  t3-thread  goal
#   status: from resume.md "Status:" (starting|running|paused|done); no resume.md: starting if BRIEF.md exists
#   t3-thread: from resume.md "T3 thread:" (written by the orchestrator at launch, kept by the run)
# Liveness is not checked here: read the thread with t3_thread_read.
set -uo pipefail
repo=${1:-}
if [[ -z $repo ]]; then
	top=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || { echo "not in a git repo; pass repo-name" >&2; exit 2; }
	top=${top%/.git}; top=${top%/.bare}
	repo=$(basename "$top")
fi
base=$HOME/.cache/agent-tasks/$repo
[[ -d $base ]] || exit 0
field() { rg -m1 -i "^$1:\s*(.*)$" -r '$1' "$2" 2>/dev/null | tr -d '\r'; }
for d in "$base"/*/; do
	d=${d%/}
	[[ -f $d/resume.md || -f $d/BRIEF.md ]] || continue
	st=$(field Status "$d/resume.md" | awk '{print tolower($1)}' | tr -cd 'a-z')
	[[ -n $st ]] || { [[ -f $d/report.md ]] && st=done || st=starting; }
	th=$(field 'T3 thread' "$d/resume.md")
	goal=$(field Goal "$d/PLAN.md"); [[ -n $goal ]] || goal=$(head -c 120 "$d/BRIEF.md" 2>/dev/null | tr '\n' ' ')
	printf '%s\t%s\t%s\t%s\n' "$d" "$st" "${th:--}" "${goal:0:120}"
done
