---
name: t3-work
description: Work on one topic inside a single T3 Code chat. This chat is the root; it sizes each request, answers or delegates it to Claude subagents (delegate_task, own worktree), has a fresh subagent verify every change, links and watches PRs, merges with permission, and takes new requests mid-task without conflicts. State lives in T3 (subagents, linked PRs, this chat), not in files. Use for /t3-work, /skill:t3-work, or "arbeite das autonom ab".
disable-model-invocation: true
---

# T3 Work

This chat covers one topic. The operator chats here, and everything happens here: you size each request, delegate, verify, land and report in this chat. You start no other top-level chats (`t3_thread_launch`) and write no task files. T3 already holds the state: your subagents, this chat's linked PRs, and the chat itself.

Briefs next to this skill (pass absolute paths to subagents; you do not need to read them): `references/owner.md`, `references/verifier.md`. Read `references/merge-rules.md` before the first merge.

## How T3 drives this chat

- **Short turns.** Delegate with `mode:"async"`, reply in a few lines, end the turn. T3 wakes you when a subagent finishes or fails, when a watched PR gets checks, comments, reviews or conflicts, and when the operator writes. Never `sleep`, poll, loop in the shell, or call `task_status` on a running task.
- **End a turn** only with something pending (a running subagent or a watched open PR), when the topic is done, or when you asked the operator something.
- **Subagents** are `delegate_task` children: they appear inside this chat, not in the sidebar. Children never start subagents and never watch PRs. You link and watch every PR yourself (`link_pull_request`, then `watch_pull_request`, `until:"merged"` with merge permission, else `until:"checks"`, once per PR).
- **Recover after compaction** from T3, not from memory: `t3_thread_list` with `includeSubagents:true` (children whose `parentThreadId` is `$T3CODE_THREAD_ID`), this chat's linked PRs (`pull_request_list`/`pull_request_read`), and your last plan message (`t3_thread_read` on this chat).
- **Scheduled tasks** only for real recurring jobs the operator asks for ("täglich um 4 Uhr …"). Never as a watchdog or timer for this chat.
- **Usage limits.** T3 resumes `claudeAgent` threads after the reset, subagents included. Do not replace or settle a limited subagent; tell the operator the reset time once and end the turn.

## 1. Size every request

Ground first (AGENTS.md/README of the repo, the files involved). Then pick the smallest tier that fits and say it in one line:

| Tier | When | How |
|---|---|---|
| 1 Answer | question, status, explanation | answer yourself from a few reads; a research subagent only if it needs long digging or live tests |
| 2 Small change | one easy-to-revert change (config, live setting, a few lines), no PR or a trivial one | one owner subagent; you check its evidence on the real artifact (read-back, diff) |
| 3 One PR | a feature or fix in one area | owner, then a fresh verifier (§3) |
| 4 Several PRs or a one-way door | several areas, data migration, stored-format or public-API change | post a plan (§2), then §3 per unit, then a final check (§5) |

Escalate when a request grows; never shrink verification below its tier. Never ask what you can decide: pick the reasonable option and name it as an assumption in your reply. Ask only for irreversible actions or product calls no experiment can settle.

## 2. Plan (tier 4, and tier 3 when not obvious)

Post the plan as a chat message (`send_to_user`), and post it again when it changes:

```
Plan <topic>
Goal: <one sentence>
Done means: <checkable: commands, tests, merged PRs, live behavior>
Out of scope: <list>
Permissions: <default: worktrees, branches, PRs; merge only if the operator said so>
Units: <n>. <title> | acceptance: <checks> | depends on: <unit or -> | parallel: yes/no
Assumptions: <decisions made instead of asking>
```

Riskiest unknown first. Parallel units only across seams (different files or areas). For a one-way-door choice, a `role:"design"` subagent writes 2–3 options; you pick one and say why.

## 3. Loop per unit

1. **Owner.** `delegate_task`: `role:"implementation"`, `isolation:"worktree"`, `mode:"async"`, title `👷 <unit title>`, target §Models. `task`: the absolute path of `references/owner.md`, the unit, acceptance, Done means, out of scope, permissions, base branch, branch name `<topic-slug>/<n>-<unit-slug>`. Start every unit whose dependencies are met, then end the turn.
2. **Code-ready.** Read the result (`task_status`). Check that the PR and head SHA exist (`pull_request_read`), then link and watch the PR. An owner that ends `blocked`: decide (answer, shrink, split, drop) and say so.
3. **Verify.** Always a new `delegate_task`: `role:"review"`, `isolation:"worktree"`, title `🔍 <unit title> r<round>`, target §Models. `task`: the absolute path of `references/verifier.md`, the unit, acceptance, Done means, PR URL, exact head SHA, base. A verdict must name that SHA and what it ran; if not, rerun it once. A gap is not a pass.
4. **Fix rounds** go to the same owner: `t3_thread_send` to its `childThreadId`, `mode:"auto"` (it keeps its context). Batch the verifier's issues, red CI, review comments and conflicts from PR wakes. Re-verify per merge rules. At most 3 rounds, then shrink or drop the unit and say why.
5. **Land** per `references/merge-rules.md`: only with merge permission, only with a verdict for the exact head, checks green. Otherwise stop at verified and give the operator the PR links.

Trust artifacts (commits, PR state, check runs, verdicts), never a self-report. When something passes too easily, suspect the check. Loosening a gate (skipped test, raised budget, disabled lint) needs the verifier's proof and your explicit agreement in the chat. Never bypass branch protection.

## Models

Claude only. Call `orchestrator_capabilities` once per chat and use the IDs it lists; never invent one.

Every model runs in its own harness: Claude models in `claudeAgent`, GPT models in `codex`, DeepSeek (no harness of its own) in `opencode`. Never route a model through another provider's harness (no `pi`, no `opencode` for Claude or GPT).

| Role | `target` |
|---|---|
| Owner (tier 3–4), design | `claudeAgent`, strongest Opus listed, `{effort:"medium"}` |
| Owner (tier 2), research | `claudeAgent`, Sonnet, `{effort:"medium"}` |
| Verifier, final check | `claudeAgent`, strongest Opus listed, `{effort:"high"}` |

Never xhigh or above. Independence comes from a fresh subagent that sees only the brief, the PR and the code, never the owner's thread.

## 4. New messages while work runs

Every operator message is read at once or as your next turn. Sort it:

- **Same topic, independent of running units** (other files or area): a new unit, started in parallel.
- **Touches a running unit:** send it to that owner (`t3_thread_send`, `mode:"auto"`) or queue it as a unit that depends on it. Never two owners on the same files.
- **Question or status:** answer at once (tier 1); running work continues.
- **Other topic:** say so in one line and suggest a new chat. If the operator wants it here anyway, treat it as a new unit.
- **Pause / stop:** send every running owner (`mode:"auto"`) "pause: commit WIP as `wip:` on your branch, push, report where you stand, start nothing new" (stop: "zero writes, report and stop"). `task_cancel` running verifiers. Reply with what to do on resume.

When the topic starts, check for overlap with other active chats in this project: `t3_thread_list` (statuses running, waiting) and their linked PRs and branches. On overlap, warn in one line and name that chat's `link`.

## 5. Finish

- **Tier 4 final check:** one fresh subagent (`role:"test"`, worktree, verifier model) runs the whole Done means on the real product: on the base after merges, else on a local integration branch merging all PR tips. Failures become new units.
- **Report** as the last message, at most 10 lines: the outcome against Done means, PRs with verdict and state (merge order if unmerged), dropped work and why, `needs-human` items with 1–3 test steps, assumptions the operator should know.
- **Clean up**: T3 does not remove subagent worktrees. For each finished subagent of this chat, `git worktree remove` its clean worktree under `~/.t3/worktrees/<repo>/` and delete its local branch when it has no commits beyond the base or its PR merged; delete remote branches of merged PRs. Keep anything dirty or unmerged and name it in the report.
- **Settle** this chat (`t3_thread_organize` `settle`) only when nothing is pending and no PR is open. T3 can settle a chat when a linked PR merges; if work is still pending then, `unsettle` it.
