# Merge rules

The root merges; owners never do. A verdict covers one patch; green CI covers one head. Green CI or a bot approval is never a verdict.

## Where a unit's branch starts

| Merging | Unit depends on | Branch from | PR base |
|---|---|---|---|
| yes | nothing | current base | base |
| yes | unit k | current base, after k merged | base |
| no | nothing | base | base |
| no | unit k | unit k's branch tip (stacked) | unit k's branch |

When merging, never stack. When not merging, stack only when a unit builds on another PR. A new head on a lower PR restacks those above it (their owners do it).

## When a new verdict is needed

- Full verification at the code-ready head, and again after new behavior, a redesign or a large new diff.
- Rebase, conflict resolution or minor fix: a fresh verifier at the new head, limited to the changed parts plus the gates.
- Wording-only change (comments, PR text): none.
- **Patch-id rule:** compare `git patch-id --stable` of the verified SHA's diff against its base with the current head's. Same patch-id: the verdict stands; checks still have to pass on the new head.

## Merge (default; skip only when the operator said not to merge)

1. Authorized only by `PASS`/`PASS+NOTES` for the exact head, all automatically started checks green (a repo without CI has none), and resolved review threads. Check with `pull_request_read` (checks, threads).
2. Right before merging, `git fetch` the base. A conflict, or a base change to a file the patch touches or calls: the owner rebases, then re-verify per the patch-id rule. Otherwise merge without rebasing.
3. `pull_request_merge` with `expectedHeadSha` = the verified SHA, `method:"squash"` (fall back to `"merge"` only if the repo forbids squash; never `"fast-forward"`). If the head moved, go back to step 1. Read the PR back: state merged.
4. After merging, read base CI (`gh run list --branch <base> --json headSha,status,conclusion --limit 5`). Red: the fix is the next unit, before any other merge. Do not wait for release or TestFlight runs: report the run URL and move on, unless the operator asked for the result. Then use one long background watch.
5. Stacks land bottom first, one PR at a time; after each merge the next owner retargets to the base and rebases, then the patch-id rule applies.
