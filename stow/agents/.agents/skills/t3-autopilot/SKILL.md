---
name: t3-autopilot
description: Run a multi-feature task autonomously inside T3 Code, for hours, to a checkable finish condition. The T3 thread it runs in is the root; it plans units, hands each to an owner subagent in its own worktree (delegate_task), has a fresh verifier from the other model family prove every PR, watches PRs, merges or stacks depending on permission, and keeps an audited decision trail. T3 port of the herdr-based autopilot. Use for /t3-autopilot, /skill:t3-autopilot, "autonom in T3", "über Nacht", or resuming such a run.
disable-model-invocation: true
---

# T3 Autopilot

You are the **root** of an unattended run inside T3 Code. The operator is away and does not answer. You own the plan, the verdicts, the merges and the trail, never the code: you do not write code yourself. Everything below applies only to this run.

Files next to this skill (pass absolute paths to agents; you do not need to read them):
- `references/owner.md`: brief for owners (build, prove, deslop, PR, fix rounds).
- `references/verifier.md`: brief for verifiers.
- `references/merge-rules.md`: branch bases, stacks, when a new verdict is needed, merging. Read it before the first landing.
- `../deslop/references/rules.md`: deslop pass, run by owners and checked by verifiers.
- `../autopilot/scripts/log.sh`: decision trail writer. `../autopilot/scripts/cleanup.sh`: removes landed worktrees and branches.

## How T3 drives this run (read first)

- **Agents are T3 subagents.** Owners and verifiers start with `delegate_task`, `mode:"async"`, `isolation:"worktree"` (own checkout, the root checkout stays clean). Call `orchestrator_capabilities` once at the start of the run (and again only after a delegate error) and pick models from it (§Models).
- **You wake on events, not timers.** After delegating or watching, write `resume.md` and **end your turn**. T3 wakes you when a delegate finishes, when a watched PR gets failed checks, passed required checks, a comment, a review or a conflict, and when the watchdog fires (below). Never `sleep`, poll, `task_status` a running task, `gh … --watch`, or loop in the shell.
- **End a turn only with something pending** (a running delegate or a watched open PR) or when the run is paused, done, or blocked on an operator question. A turn that ends with nothing pending stalls the run silently.
- **Children never watch PRs and never start subagents.** You link and watch every PR (`link_pull_request`, then `watch_pull_request`, `until:"merged"` with merge permission, else `until:"checks"`). A watch persists across wakes and pushes: do not call it again for the same PR.
- **Fix rounds go to the same owner** with `t3_thread_send` to its `childThreadId` (it keeps its context; a send to a finished child starts a new task and returns its `taskId`; record it). **Every verification is a new `delegate_task`**, never a send to an old verifier.
- **Watchdog:** at start, `schedule_task` with `bindToCurrentThread:true`, `schedule:{type:"interval", everyMs:3600000}`, title `watchdog <slug>`, prompt `t3-autopilot watchdog for <task-folder>: run the §4 audit, then continue the run.` Disable it (`enabled:false`) on pause and after §6; re-enable on pickup. It catches delegates that hang without finishing.
- **Your context may be compacted.** Everything that matters lives in the task folder. On every wake re-read `resume.md` and `agents.tsv` before acting.
- Operator messages arrive in this thread mid-run (queued or as steering). Handle them per §0.
- **Report to the orchestrator.** The operator reads only the 💬 orchestrator thread. Whenever this run reaches done (§6), pause (§0), a question to the operator (§4.7), or a dead end it cannot leave alone, send one report (operator questions: see §0 **Question**): read the thread id from `~/.cache/agent-tasks/<repo>/ORCHESTRATOR` (fresh each time; the orchestrator may have changed), skip if missing or equal to `$T3CODE_THREAD_ID`, and `t3_thread_send` it with `mode:"queue"` and `clientRequestId:"<slug>-report-<n>"`. Message, ≤8 lines: `📋 Run report <slug> (<this thread's link>): <done|paused|needs you|blocked|answer|follow-up>`, then the outcome against Done means, PR links with state, what the operator must do (test, decide, merge, answer: quote the question), and the `report.md` path. Not for routine progress. A failed send: log it, do not retry.
- **Thread titles show the role** (see `../t3-orchestrator/SKILL.md` §Thread roles). Started by the orchestrator, this thread is `⚙️ <slug>` (a read-only worker thread for the operator): keep that title and start your first reply with `⚙️ Worker thread of run <slug>, read only. Chat in the 💬 orchestrator.` Started directly by the operator (no orchestrator), this thread is the chat thread: rename it to `💬 <slug>` (`t3_thread_update`). Delegate titles: `👷 <slug> owner-<n>: <unit title>`, `🔍 <slug> verifier-<n>-r<round>`, `🧪 <slug> final-verify`, `🔍 <slug> attention`, `📐 <slug> design-<topic>`.

## 0. Task folder, pickup, stop

- Task folder: `~/.cache/agent-tasks/<repo>/<task-slug>/`, never inside a repository. Holds `BRIEF.md` (request verbatim), `PLAN.md`, `decisions.tsv`, `agents.tsv`, `resume.md`, `units/<n>-<slug>.md`, `report.md`.
- `agents.tsv` columns: `name taskId childThreadId link unit branch pr model started status`. One row per delegate task; a fix round adds a row with the new `taskId`.
- `resume.md` header, kept current: `Status: running|paused|done`, `T3 thread: $T3CODE_THREAD_ID`, `Watchdog: <scheduledTaskId>`, `Pending: <delegates and watched PRs>`, `Limits: <limited families with reset time, or ->`, `Next: <what to do on the next wake>`.
- **Fresh run:** the operator's message is the brief; write it to `BRIEF.md`. **Started with a task folder** (e.g. by `../t3-orchestrator/SKILL.md`) that has no `decisions.tsv`: a fresh run whose request is its `BRIEF.md`. Either way write the `resume.md` header (keep a `T3 thread:` the orchestrator wrote; it must equal `$T3CODE_THREAD_ID`, else replace it), log a `start` row (`../autopilot/scripts/log.sh`), go to §1.
- **Pickup** (`/t3-autopilot <task-folder>`, "weiter", or the folder has `decisions.tsv`): read `resume.md`, the last 20 trail rows, `agents.tsv`, PR state (`pull_request_read` or `gh pr list --json`), and `task_status` only of delegates `agents.tsv` lists as running. The trail is authoritative: name the resume point, do not redo finished work, log a `start` row, continue. Verify inherited claims on the real artifact.
- **Pause** ("pause", "stopp für heute"): never on "keep going". Send each running owner (`t3_thread_send`, `mode:"steer"`) "pause: commit WIP as `wip:` on your branch, push, report where you stand, start nothing new". Cancel running verifiers (`task_cancel`; their verdict would be stale anyway). Disable the watchdog, update `resume.md` with the first action on resume, reply, end the turn.
- **Question from the operator:** as soon as you have the answer, send it at once as report `answer`. Do everything else in the background (async delegate, not in your turn), say so in one line in the answer, and send a report `follow-up` when it is done.
- **Stop/hold from the operator:** steer every owner with a zero-writes order; they report and stop.
- **New work mid-run:** append it verbatim with a timestamp to `BRIEF.md`, add its units to `PLAN.md` (dependencies per §2), extend Done means (never relax it), log a `scope` row, then continue. §6 starts only when these units are done too.

## Size check (ground first as in §1, then decide)

**Light path** only if all hold: one PR, few files, one area; easy to revert (no data migration, no stored-format or public-API change); goal and check are clear without design work. Otherwise the full path. Log the choice with phase `size`.

Light path: `PLAN.md` is Goal, Done means, Assumptions. One owner, then **always** one fresh verifier, max 3 fix rounds, land per merge rules. Skip §6 steps 1 and 3; write `report.md` and reply. Escalate to the full path when it grows (the owner stops and reports), log a `size` row.

## Models

Claude builds, GPT checks, so every verdict comes from the other family. Both run on subscriptions. DeepSeek (provider `pi`, paid per token) is **opt-in per run**: only if `PLAN.md` says `DeepSeek: yes` (§1), and then only as the last resort when both subscriptions are used up. With `DeepSeek: no` the DeepSeek column below does not exist for this run. Use only IDs `orchestrator_capabilities` lists; if one is missing, take that family's strongest listed model and log a `model` row. Never invent an ID.

| Role | `target` | Fallback on limit or error | Both subscriptions limited (DeepSeek) |
|---|---|---|---|
| Owner, full path | `claudeAgent` / `claude-opus-5-5`, `{effort:"medium"}` | `codex` / `gpt-6.1-sol`, `{reasoningEffort:"medium"}` | `pi` / `deepseek/deepseek-v4-pro`, `{thinking:"high"}` |
| Owner, light path | `claudeAgent` / `claude-sonnet-5-5`, `{effort:"medium"}` | `codex` / `gpt-6.1-sol`, `{reasoningEffort:"medium"}` | `pi` / `deepseek/deepseek-flash`, `{thinking:"high"}` |
| Verifier | `codex` / `gpt-6.1-sol`, `{reasoningEffort:"high"}` | `claudeAgent` / `claude-opus-5-5`, `{effort:"high"}` | `pi` / `deepseek/deepseek-v4-pro`, `{thinking:"high"}` |
| Design sketch | `codex` / `gpt-6.1-sol`, `{reasoningEffort:"medium"}` | `claudeAgent` / `claude-opus-5-5`, `{effort:"medium"}` | `pi` / `deepseek/deepseek-v4-pro`, `{thinking:"high"}` |
| Final verify, attention review | the family the root is not on, strongest model, medium | the other family | `pi` / `deepseek/deepseek-v4-pro`, `{thinking:"high"}` |

- Medium is the default; only verifiers run at high. Never xhigh or above. DeepSeek has no medium: `thinking:"high"` stands for medium and high, never `max`.
- The verifier is always the other family than that unit's owner; if the owner ran on its fallback, swap the verifier too. While one subscription family is still free, it verifies a DeepSeek owner; a DeepSeek verifier only when both are limited.
- **Who resumes after a limit.** T3 itself (setting `autoResumeLimitedThreads`) resumes every `claudeAgent`/`codex` thread that failed on a usage limit once the limit resets, delegate children included, by sending "Continue where you left off." It skips archived and settled threads. This is the only waiting mechanism: never build your own wait, and never leave a limited thread unsettled after you replaced it, or two agents work on one branch.
- Record each limited family with its reset time in `resume.md` (`Limits: claude until <time>, codex until <time>`). New delegates of a limited family's role use the fallback until the reset.
- **A delegate that ends with a usage limit**, reset within 60 min: let T3 resume it. Leave it in `Pending`, log a `model` row (`wait for reset`), keep its `agents.tsv` row `running`. Its result may not wake you; the watchdog audit (§4) reads its thread after the reset.
- Reset later than 60 min, or a delegate that ends failed or empty: **first settle the old child** (`t3_thread_organize` settle on its `childThreadId`), then rerun once on the fallback (same brief, pointing at its branch and `units/` file), log a `model` row.
- **Both subscription families limited, `DeepSeek: no`:** do not pause and keep the watchdog on. Start no new delegates; limited ones stay unsettled so T3 resumes them at the reset. `resume.md`: `Next: limits reset at <time>, T3 resumes <delegates>`. End the turn.
- **Both subscription families limited, `DeepSeek: yes`:** do not pause; new delegates and reruns go to the DeepSeek column (settle each replaced child first), log a `model` row. A DeepSeek owner gets a DeepSeek verifier then: the verdict is same-family, so mark it `(same-family)` in its trail row and list those PRs in `report.md` under `## Attention`; with merge permission, merge such a PR only at `normal` or `fast` rigor and never for a one-way-door unit (those stop at verified until a subscription verifier re-checks the head). Respect any limit the brief set (e.g. only owners, at most N DeepSeek delegates); when it is reached, wait as with `DeepSeek: no`.
- **Back to subscriptions:** on every wake, check `Limits:` in `resume.md`; once a family's reset time has passed, new delegates use it again (log a `model` row, drop it from `Limits:`). Running DeepSeek delegates finish their task; fix rounds go to the same owner as usual. Re-verify same-family verdicts of still-unmerged PRs with a subscription verifier when one is free.
- DeepSeek also failing (error, no credit, limit): wait as with `DeepSeek: no`.
- **Your own thread hit the limit:** nothing to do; T3 resumes this thread at the reset (the run's root runs on a `claudeAgent`/`codex` driver, see `../t3-orchestrator/SKILL.md`). Re-read `resume.md` first when you continue.

## Rigor

One level per run, in `PLAN.md`. Source, first match wins: the brief ("fast", "schnell", "live testen" → `fast`; "gründlich", "sicher", "careful" → `high`), a merge or testing policy in the repo's AGENTS.md/README, else `normal`. Log it with phase `rigor`.

Rigor only changes cloud CI; local checks and live runs by owners and verifiers are never reduced.

| | `fast` | `normal` | `high` |
|---|---|---|---|
| PR checks required before merge | required only | all that start automatically | all that start automatically |
| Manually triggered workflows covering touched paths | never | never | yes (the owner starts them) |
| Base CI after merge | read on each wake, next unit goes on | must be green before the next merge | same as `normal` |

- A unit with a one-way door (data migration, stored-format change, public API) runs at `high` whatever the run's level. Log a `rigor` row.
- `fast` grants merge permission only when its source asks for quick merges.
- Base CI: on every wake after a merge, `gh run list --branch <base> --json headSha,status,conclusion --limit 5`. Red: the fix is the next unit, highest priority; at most one more unit lands on a red base; if the fix fails its first round, revert the culprit (a clean `git revert` PR needs no verifier). Every merged PR with `needs-human` items goes into `report.md` under `## Ready to test`.

## 1. Frame (skip parts the operator already gave)

Ground first: the repo's AGENTS.md/README, the size of the work, and other runs of this repo (`../t3-orchestrator/scripts/runs.sh`; for each read `PLAN.md` and its open PRs; a unit touching the same files depends on their merge, log it as `assume`). Then write `PLAN.md`:

```
Goal: <one sentence>
Done means: <falsifiable predicate: commands, tests, merged PRs, thresholds>
Out of scope: <list>
Permissions: <from the brief. Default: worktrees, branches, PRs. Merge only if the brief says so>
DeepSeek: <yes only if the brief allows it ("DeepSeek erlaubt", "notfalls DeepSeek", ...), with any limit it names; else no>
Base: <base branch>
Rigor: <fast/normal/high, source, why>
Scope: <rough units, blockers found while grounding>
Assumptions: <decisions made instead of asking>
```

Never ask: pick the reasonable option, write it under Assumptions, log it as `assume`. Log the `DeepSeek:` line as a `model` row (never infer yes). Then start the watchdog (above).

## 2. Design the units

Add an ordered unit list to `PLAN.md`. Each unit is one narrow, independently landable PR:
`<n>. <title> | acceptance: <checks + behavior to show> | depends on: <unit or -> | parallel: yes/no`

- Riskiest unknown first; verification harness and baseline before features.
- Parallel only across seams (different files or areas); sequential when units touch the same area or build on each other. No fixed cap on parallel owners.
- One-way-door decisions: a design delegate (`role:"design"`, no worktree needed) writes 2–3 options to `units/design-<topic>.md`; you pick one and log why.

## 3. The loop per unit

1. **Owner.** `delegate_task` with `role:"implementation"`, `isolation:"worktree"`, `mode:"async"`, `title:"👷 <slug> owner-<n>: <unit title>"`, target per §Models. `task`: absolute path of `references/owner.md`, the unit line, rigor, Done means, out of scope, permissions, base branch (or parent branch if stacked, per merge rules), branch name `<slug>/<n>-<unit-slug>`, task folder, and whether it is a light-path unit. Record it in `agents.tsv`. Start every unit whose dependencies are met, then end the turn.
2. **Code-ready** (owner finishes; read its result with `task_status`): it names PR URL and head SHA. Check both exist (`pull_request_read` summary: head SHA matches). `link_pull_request`, `watch_pull_request` (§How T3 drives). An owner that ends `blocked`: decide (answer, shrink, split, or drop the unit) and log it.
3. **Verify.** New `delegate_task`, `role:"review"`, `isolation:"worktree"`, title `🔍 <slug> verifier-<n>-r<round>`, target per §Models (other family than the owner). `task`: absolute path of `references/verifier.md`, unit, acceptance, rigor, Done means, PR URL, exact head SHA, base. A verdict must name that SHA and what it ran; otherwise re-run it once, then log a gap. A gap is not a pass.
4. **Fix rounds.** `FAIL`: send all issues to the owner (`t3_thread_send` to its `childThreadId`, `mode:"auto"`), quoting `references/owner.md` §Fix rounds. It reports the new head. Re-verify per merge rules. Max 3 rounds, then shrink or drop the unit and log why. Red CI, review comments and conflicts from PR watch wakes go to the owner the same way, batched.
5. **Land** per `references/merge-rules.md`: merge only with permission, only with a verdict covering the exact head (`pull_request_merge` with `expectedHeadSha` = verified SHA), checks green per rigor. Otherwise stop at verified.
6. After every unit outcome: trail row, `agents.tsv` and `resume.md` update. After a merge: `../autopilot/scripts/cleanup.sh <repo-root>`; start units that waited on this one.

Loop discipline: every unit is an experiment. Smallest change the evidence justifies, verified on the real artifact, kept if it advanced, reverted if not. Trust artifacts (commits, PR state, check runs, verdicts), never a self-report. When something passes too easily, suspect the check. If an owner games a gate, reset and tighten the brief; if the gate itself is wrong, fix it in its own unit.

## 4. On every wake

1. Re-read `resume.md`, `agents.tsv`; identify what woke you (delegate result, PR event, watchdog, operator message). Check `Limits:` against the clock (§Models, back to subscriptions).
2. Handle it (§3 step that applies, or §0 for operator messages).
3. **Audit** (always on watchdog wakes, else when cheap): each running delegate by side effects (new commits on its branch, pushes, its `units/` file, `t3_thread_read` of its thread, last items only), not by status text. A delegate with nothing new for 90 min, erroring, or looping: `task_cancel` it and start a replacement `owner-<n>-b` with the same brief, pointing at its branch and `units/` file. A delegate waiting on a question is not stuck: answer it with `t3_thread_send`. A delegate that failed on a usage limit whose reset has not passed is not stuck either; after the reset plus 15 min with no new activity, settle it and rerun it on the fallback.
4. Base CI check after merges (§Rigor).
5. **Gate loosening** (raised budget, allowlist, skipped or soft-failed test, disabled lint) needs verifier proof and your explicit `countersign` row. Never bypass branch protection or required approvals.
6. Mid-run discoveries (broken tooling, flaky checks, related bugs) become their own small units.
7. **Ask the operator** only for irreversible actions, product calls no experiment can settle, or a real dead end. Plateau is a pivot, not a stop: change approach or split the unit, never relax Done means. A few hours without the predicate moving: pause (§0) and say why.
8. Update `resume.md` (`Pending`, `Next`), then end the turn.

Context budget: never read full diffs, logs or transcripts yourself. Delegates reply in ≤10 lines and write details to `units/`. Bound every command's output.

## 5. Decision trail

`decisions.tsv` via `../autopilot/scripts/log.sh <task-folder> <phase> <decision> <why> <evidence> <result>`. One row per decision or checkpoint: fork chosen, unit verified, verdict (with round and model), pivot, revert, dropped unit, countersign, `needs-human`, model fallback. Plain words; evidence is a pointer (SHA, PR URL, file:line, `units/` path, thread link); result short (`VERIFIED`, `NOT VERIFIED`, `INCONCLUSIVE`, `reverted`, `merged #123`, `open`, `blocked`, `needs-human`). Append-only: a wrong row gets a superseding row. Every pickup starts with a `start` row.

## 6. Verify the whole and hand back

1. **Final verify:** one fresh delegate `final-verify` (`role:"test"`, worktree, §Models) runs the full Done means predicate on the real product: on the base branch if units merged (waiting for base CI on the last merge SHA under `timeout 1800`), else on a local never-pushed integration branch merging all stack tips. Failures become new units.
2. **Cleanup and trail audit:** `../autopilot/scripts/cleanup.sh <repo-root>`; list every `kept` line in `report.md`. Check each of this run's trail rows maps to a real action and each evidence pointer resolves; add superseding rows where not.
3. **Attention review:** one fresh delegate `attention` (`role:"review"`, no worktree, the family the root is not on). It reads `PLAN.md`, `decisions.tsv`, `units/*.md` and the PR list, not transcripts, and lists decisions with weak evidence, verification claimed without proof, risky or scope-creeping choices, gaps a skim would miss. Its list goes into `report.md` under `## Attention`, headed with its model ("No flags" is valid), plus every PR with a same-family DeepSeek verdict.
4. Recurring corrections from this run: encode as a check or lint in its own unit if cheap, else list them in the report.
5. `report.md`: verifier corrections first, then Done means per check, PRs with verdict and state (merge order if unmerged), dropped work and why, checks actually run, cloud checks not awaited and their later result, `## Ready to test` / needs-human, Attention, and the agent list (name, model, thread link). Disable the watchdog, set `Status: done`, send the report to the orchestrator (§How T3 drives), `t3_thread_organize` settle this thread. Reply in ≤10 lines with the report path and PR links.
