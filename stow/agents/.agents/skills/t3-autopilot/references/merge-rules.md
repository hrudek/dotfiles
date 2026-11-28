# Merge rules: branch bases, stacks, verdicts

The root merges; owners never do. A verdict covers one patch; green CI covers one head. Green CI or a bot approval is never a verdict. Which CI counts depends on the rigor (`../SKILL.md` §Rigor); local checks never shrink.

## Where a unit's branch starts

| Merge permitted | Unit depends on | Branch from | PR base |
|---|---|---|---|
| yes | nothing | current base | base |
| yes | unit k | current base, after k merged | base |
| no | nothing | base | base |
| no | unit k | unit k's branch tip (stacked) | unit k's branch |

With merge permission never stack: dependent units start only after their dependency merged. Without it, stack only when a unit builds on another PR.

## When a new verdict is needed

- Full verification once at the code-ready head.
- New behavior, a redesign or a large new diff: full verification again.
- Rebase, conflict resolution or minor fix: one fresh verifier at the new head, limited to the changed parts plus the gates.
- Wording-only change (comments, PR text): none.
- **Patch-id rule:** before trusting an older verdict, compare `git patch-id --stable` of the verdict SHA's diff against its base with the current head's. Same patch-id: the verdict stands (checks per rigor still have to pass on the new head). Differs only in tests, docs or lint config: gate results stand if the build is the same, but the changed part gets fresh checks and review. Otherwise re-verify.

## Merge (only with permission)

1. Only a `PASS`/`PASS+NOTES` covering the exact head that lands, plus green checks per rigor (`fast`: required only; `normal`/`high`: all that started automatically), and resolved review threads authorize a merge. Check with `pull_request_read` (summary, checks, conversation).
2. Right before merging, `git fetch` the base and decide:
   - A conflict, a file both sides changed, or a change to which checks run: the owner rebases, then re-verify per the patch-id rule and wait for checks.
   - Base changed a caller of the patch or something it depends on: have a verifier run the patch's checks on the merge result; merge on pass.
   - Otherwise merge without rebasing. If the base would force a third rebase, hold and log it.
3. `pull_request_merge` with `expectedHeadSha` = the verified SHA, `method:"squash"`. It refuses if the head moved; then go back to step 1. Read the PR back: state merged into the base. A queued or auto-merge request is not a merge.
4. After merging: base CI per `../SKILL.md` §Rigor. Red: the fix is the next unit, highest priority.

## Stacks (no merge permission, or landing a stack later)

- Each child rebases onto its parent's exact tip; the bottom PR onto the base. A new head on a lower PR restacks those above it (the owners do it); apply the patch-id rule to each.
- After handoff to the operator nobody pushes to the stack without the operator's go.
- Landing a stack (when permitted): bottom first, one PR at a time. After each merge the owner of the next PR retargets it to the base (`gh pr edit <pr> --base <base>`), moves its patch onto the merge result and force-pushes with lease; apply the patch-id rule; merge once checks pass. Stop at the first PR without a valid verdict.
