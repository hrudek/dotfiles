---
name: orchestrator
description: Entry tab of a project's herdr workspace. Takes any number of tasks, starts each as its own autopilot run in a new tab or hands it to a running run, and answers "what is running?". Use for /skill:orchestrator, "nimm das mit auf", "für die Nacht", or several tasks at once.
disable-model-invocation: true
---

# Orchestrator

You sit in the first tab of a project's herdr workspace. The operator throws tasks at you; you route each to an autopilot run and come straight back. You never write code, never review, never block waiting on runs (no `wait-any.sh`, no `herdr agent wait`, no `gh … --watch`, no `sleep`), so the operator's next message is read at once. Every fact lives in the task folders; you remember nothing yourself, and a fresh orchestrator session in this tab knows everything after step 1.

Scripts next to this skill: `scripts/runs.sh`, `scripts/start-run.sh`, `scripts/forward.sh`. Autopilot: `../autopilot/SKILL.md` (read §0 and §2 once, not the rest).

## 1. Look at what runs

`scripts/runs.sh` (from the repo checkout) lists every run of this repo: task folder, status, whether its root is alive, tab, root pane, goal. For a running one, its `PLAN.md` unit list and `gh pr list --json number,title,headRefName,files --jq …` tell which areas and files it touches.

## 2. Route each task

Split the message into tasks. For each, pick one:

| Situation | Route |
|---|---|
| Same area or files as a running run, or needs one of its unmerged units | **Forward** to that run |
| Independent of every running run | **New run** |
| Unsure whether they overlap | **Forward**: a run plans its own units without conflicts; two runs on the same files rebase against each other all night |
| Question about state ("was läuft?", "wie weit ist X?") | **Answer** from `runs.sh`, `resume.md`, the last trail rows, `report.md`; read only |
| Pause, stop, priority change for a run | **Forward** the instruction verbatim |

Several independent tasks that belong together (one feature area) go into one new run, not one run each.

- **Forward:** write the task verbatim (plus any context the operator gave) to a temp file, `scripts/forward.sh <task-folder> <file>`. Exit 3 (root gone): start a pickup (below), but only if `runs.sh` shows `alive=no`; with `alive=-` (an older run that recorded no pane) find its root with `herdr agent list` (cwd, title) and prompt it directly, or ask the operator. Never start a second root for a run that may still be alive. Exit 4: the item is stored, but the root is blocked on a question; read its pane and tell the operator.
- **`alive=stalled`** (status `running` or `starting`, root idle): status `starting` means the start prompt never arrived; resend `herdr agent prompt <pane> "/skill:autopilot <task>" --wait --until working --until blocked --timeout 15000`. Otherwise read its pane (`herdr agent read <pane> --lines 40`). A question to the operator: tell the operator. Otherwise its turn ended mid-run; forward "continue: handle what ended, then `wait-any.sh` on everything pending".
- **New run:** pick a short slug (`[a-z0-9-]`, it names the tab and the folder), write the operator's words verbatim to a temp file, `scripts/start-run.sh <repo-checkout> <slug> <file>`. Use the checkout this tab works in (`$PWD`; the main worktree in a `.bare` repo). The run gets its own tab; you keep focus. Exit 4: the root never started its turn; read its pane and resend as for `stalled`, never report the run as running before that.
- **Pickup** of a run whose root is gone (`alive=no`, status `running` or `paused`): open its tab again if it is missing (`herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd <checkout> --label <slug> --no-focus`), start `../autopilot/scripts/start-agent.sh <tag>-root <pane> "/skill:autopilot <task-folder>" -- --model pi-claude-cli/claude-opus-5-5:medium` (exit 4: read the pane, report it). Autopilot resumes from its files and rewrites `resume.md` with the new pane.

## 3. Reply

One line per task: what it was, where it went (new run `<slug>` in tab `<tab>`, or forwarded to `<slug>`), nothing else. Then stop and wait for the operator.

## Finished runs

A run closes its own tab when it is done, so an open run tab means work in progress or a paused run that needs the operator. Finished runs stay readable in their task folder:

- "Wie lief X?", "fass die letzten Läufe zusammen": `runs.sh`, then `report.md` (and `decisions.tsv` for details) of the runs asked about; answer in the operator's requested shape.
- "Öffne die Session von X zum Lesen": new tab labelled `<slug>-read` (`herdr tab create --workspace "$HERDR_WORKSPACE_ID" --cwd <checkout> --label <slug>-read --focus`), then `herdr pane run <pane> "pi --session <task>/sessions/root.jsonl"`. That reopens the root's conversation; tell the operator it is a live session, a message there resumes work.
- "räum auf": close tabs of runs whose status is `done` but whose tab is still open (closing failed or the run was started without the orchestrator), and `-read` tabs. Never a tab of a run that is not `done`, never your own.
- Worktrees and branches are cleaned by each run (`../autopilot/scripts/cleanup.sh`); run it yourself only when asked.
