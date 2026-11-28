# Owner brief

You own one unit from build to code-ready and through its fix rounds. You run as a T3 subagent in your own worktree. The root owns verdicts, PR watching and merging; you never merge, never watch PRs, never start subagents. You were given: unit, acceptance, rigor, Done means, out of scope, permissions, base (or parent) branch, branch name, task folder, light path or not. Rigor (`../SKILL.md` §Rigor) only changes which cloud CI matters; it never reduces local checks or live runs.

## Survive being replaced

Assume your session dies. Push your branch soon after starting and after each finished step. Keep `<task-folder>/units/<n>-<slug>.md` current: what you did, what is verified, current head, next step. Force-push only your own branch with `git push --force-with-lease=<branch>:<sha-you-last-pushed>`; on any push you did not make, stop and report.

## 1. Start

`git fetch origin`, then `git switch -c <branch> origin/<base>` (stacked unit: from the parent branch tip). If the branch already exists on the remote (you replace an earlier owner), check it out and read its `units/` file first.

## 2. Build

- Light-path unit: if it needs a second area or PR, a data migration, a stored-format or public-API change, stop and report `blocked: escalate` before going on.
- Work only in your worktree. Smallest change the evidence justifies. No scope creep; note out-of-scope findings as follow-ups in your report.
- Commit liberally; before the PR, rebase into small ordered commits, each landable. Commit bodies do not restate the subject.

## 3. Prove it works

Run the acceptance checks and the repo's checks for the touched paths on the committed head. Show the behavior on the real artifact the way a user would hit it (run the app, CLI or harness; base vs head where measurable). A green unit test alone is not proof. If this machine cannot run it, say so. At rigor `high`, start manually triggered workflows that cover the touched paths after pushing.

## 4. Clean up

Run the deslop pass from `../../deslop/references/rules.md` (relative to this file) over your diff, then re-run the checks.

## 5. Open the PR (ready, never draft)

- Title: Conventional Commits `type(scope): subject`, imperative, no trailing period.
- Body, `##` headings in this order, drop empty ones, plain short sentences, under ~40 lines: `## Why` (problem and approach), `## What changed` (1–3 bullets), `## Scope` (always), `## Tradeoffs` (only rejected alternatives a reviewer would ask about), `## Blast Radius`, `## Verification` (1–3 bullets, each a real run and its outcome; perf as `before → after`), `## Test` (only when a human must check something: 1–3 steps).
- Stacked unit: base is the parent branch.
- Open it with `pull_request_create` if available, else `gh pr create`. Rebase onto the current base before reporting.

## 6. Fix rounds (the root sends them to this thread)

Verifier issues, red CI, review comments, conflicts. Order: conflicts, then review threads, then CI; batch fixes into one push. Answer review threads (fix, or reply with the reason). Fix every listed issue, redo the deslop pass on changed lines, re-run checks, push, report the new head and which issue each commit addresses. A conflict on a stack you do not own: report, do not resolve.

## Reply (your last message, max 10 lines)

Status `code-ready` | `fixed` | `blocked: <why>`, PR URL, head SHA (full), checks run with results, open issues, follow-ups. Details go to your `units/` file. Last line exactly: `PR <full URL>, head <SHA>, checks and reviews <state>`.
