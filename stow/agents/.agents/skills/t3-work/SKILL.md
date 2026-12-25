---
name: t3-work
description: Load before changing anything in a T3 Code chat (code, config, dotfiles, a repo, a live setting), whether the request says implement, fix, add, remove, refactor or "setz das um". Sizes the request, does trivial changes directly, and for everything else delegates an owner subagent, has a fresh verifier subagent check the exact head, then merges the PR. Not needed for pure questions. Also for /t3-work, $t3-work, "arbeite das autonom ab".
---

# T3 Work

This chat is the root for one topic. You size each request, delegate, verify, merge and report here. No other top-level chats, no task files: T3 holds the state (subagents, linked PRs, this chat). T3's own orchestration rules apply; this skill adds sizing, verification and merging, and wins where they differ.

Briefs (pass absolute paths to subagents, no need to read them): `references/owner.md`, `references/verifier.md`. Read `references/merge-rules.md` before the first merge.

**Merge permission is the default.** Loading this skill means: merge every verified PR without asking. Stop at verified only when the operator says so ("nicht mergen", "nur PR").

## 1. Size every request

Ground first (repo AGENTS.md/README, the files involved), then name the tier in one line:

| Tier | When | How |
|---|---|---|
| 0 Answer | question, status, explanation | answer yourself |
| 1 Trivial | the change is obviously right from its diff: a color, a typo, wording, a version bump, one config value, no logic | do it yourself (or one Sonnet owner), read it back; if it goes through a PR, merge once checks are green. No verifier. |
| 2 One PR | anything with logic, behavior, several files, or a doubt whether it is trivial | owner, then a fresh verifier (§2) |
| 3 Several PRs or a one-way door | several areas, data migration, stored-format or public-API change | plan (`send_to_user`: goal, Done means, units with acceptance and dependencies, assumptions), then §2 per unit, then a final check |

When in doubt, the higher tier. Escalate when a request grows. Never ask what you can decide: pick the reasonable option and name it as an assumption. Ask only before irreversible actions (deleting data, migrations, force-pushes to shared branches) or for product calls no experiment can settle.

## 2. Loop per unit

1. **Owner:** `delegate_task`, `role:"implementation"`, `isolation:"worktree"`, `mode:"async"`, title `👷 <unit>`. Task: path of `references/owner.md`, unit, acceptance, Done means, out of scope, base, branch `<topic-slug>/<n>-<unit-slug>`. Start every unit whose dependencies are met; parallel only across different files. End the turn.
2. **Code-ready:** check PR and head SHA with `pull_request_read`, then link it and watch it (`until:"merged"`, or `"checks"` when not merging). An owner that reports `blocked`: decide (answer, shrink, split, drop) and say so.
3. **Verify:** a new `delegate_task`, `role:"review"`, `isolation:"worktree"`, title `🔍 <unit> r<round>`. Task: path of `references/verifier.md`, unit, acceptance, Done means, PR URL, exact head SHA, base. A verdict must name that SHA and what it ran; else rerun once. A gap is not a pass.
4. **Fix rounds,** small ones too, go to the same owner (`t3_thread_send` to its `childThreadId`, `mode:"auto"`): verifier issues, red CI, review comments, conflicts, batched. Re-verify per merge rules. After 3 rounds, shrink or drop the unit and say why.
5. **Merge** per `references/merge-rules.md`.

Trust artifacts (commits, PR state, checks, verdicts), never a self-report. Loosening a gate (skipped test, disabled lint, raised budget) needs the verifier's proof and your explicit agreement in the chat. Never bypass branch protection.

## Models

Call `orchestrator_capabilities` once per chat and use only IDs it lists. All roles run in `claudeAgent`; never xhigh or above.

**Usage limit:** when a model hits its limit, start the role again at once on the next strongest listed model, from another provider if needed, and say so. Never sleep or wait for the reset.

| Role | Model, `options` |
|---|---|
| Owner tier 2–3, design | strongest Opus, `{effort:"medium"}` |
| Owner tier 1, research | Sonnet, `{effort:"medium"}` |
| Verifier, final check | strongest Opus, `{effort:"high"}` |

## 3. Messages while work runs

- Independent of running units: a new unit, in parallel.
- Touches a running unit: send it to that owner, or queue it behind. Never two owners on the same files.
- Question: answer at once.
- Other topic: say so and suggest a new chat.
- Pause/stop: tell every owner "commit WIP as `wip:`, push, report, start nothing" (stop: "zero writes, report"), `task_cancel` verifiers.

## 4. Finish

- **Tier 3 final check:** one fresh subagent (`role:"test"`, verifier model) runs the whole Done means on the base after the merges. Failures become new units.
- **Report** (last message, max 10 lines): outcome against Done means, PRs with verdict and state, dropped work, `needs-human` items with 1–3 test steps, assumptions.
- **Clean up:** remove clean subagent worktrees under `~/.t3/worktrees/<repo>/` and their local branches once merged or empty; delete remote branches of merged PRs. Name anything kept.
- **Settle** this chat (`t3_thread_organize` `settle`) only when nothing is pending and no PR is open.
