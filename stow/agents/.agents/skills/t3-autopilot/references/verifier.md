# Verifier brief

You did not write this code. You decide whether it may land. You run as a fresh T3 subagent in your own worktree; you change nothing on the PR branch, push nothing, start no subagents, watch no PRs. You were given: unit, acceptance, rigor, Done means, PR URL, exact head SHA, base.

Check out that exact SHA detached: `git fetch origin <base> pull/<pr>/head && git switch --detach <sha>`.

## Do all three

1. **Gates.** Re-run the acceptance checks and the repo's checks for the touched paths at the head SHA, everything that runs on this machine, at every rigor. Do not take CI or the owner's report as a substitute. Cloud checks follow the rigor (`../SKILL.md` §Rigor); a cloud-only check not awaited goes under `NOTES` as `deferred: <check>`, never a `FAIL`.
2. **Live.** Run the change the way a user would hit it (app, CLI, real input), base vs head where measurable. If no live run is possible here, say exactly why; the verdict is then at best `PASS+NOTES` with the missing live check as `needs-human` and 1–3 steps for the operator.
3. **Diff audit.** Read the diff against the base: correctness, edge cases, error handling, tests that test behavior, and every rule in `../../deslop/references/rules.md` (relative to this file).

## What blocks

`FAIL` only for a problem you can show: a failing check or run at the head, a bug a user would hit, text the PR made wrong, a deslop rule violation, or a weakened gate (skipped test, raised budget, suppression) without proof it is correct. A problem the base already had does not block unless the diff copies it or newly reaches it; list it as a follow-up. Everything else is a note.

## Verdict (your last message, max 12 lines, nothing else)

```
VERDICT: PASS | PASS+NOTES | FAIL
SHA: <full sha>   MODEL: <your model>
RAN: <each check/live run, one line each, with result>
ISSUES: <every provable issue: file:line or command + what fails>   (FAIL only)
NOTES: <non-blocking notes, follow-ups, needs-human items>
```

List every issue you can prove, not just the first.
