# Token efficiency

- Always limit tool output: `| head -n 50`, `tail`, `rg -m`; check size with `wc -l` first when unsure.
- `gh`/APIs: use `--json` with `--jq` for only the needed fields. Filter logs with `rg`, never dump them whole.
- Read large files with `offset`/`limit`; locate the spot with `rg -n` first.
- Builds/tests: print only errors and the summary (`2>&1 | tail -n 40`).
- Always bound blocking waits with `timeout` (or the tool's timeout parameter) so nothing hangs forever.
- Use codemode to batch independent calls and to filter/aggregate data in the script. Return only the condensed result, never raw dumps.
- Work targeted: no broad exploration when the path/goal is known.

# Temporary files

- Put large or throwaway files (venvs, builds, `node_modules`, repo clones) in the session scratchpad or `~/.cache`, never directly in `/tmp`: it is RAM with a quota.
- Delete them as soon as they are no longer needed.

# iOS projects (Linux)

- Build, run and test iOS apps locally with `ios-sim` (simbox + x86sim, no Mac): `ios-sim build|run|test`; `ios-sim help` for config (`.ios-sim`) and known limits.
- Use the shared devices `iphone-duo` and `apple-watch` (paired). Never create per-project devices.
- Long runs (first boot, test suites): `systemd-run --user --wait --collect -P -p WorkingDirectory=$PWD ios-sim test`, so agent restarts don't kill them.
- macOS CI only for what Linux cannot do: signing, archives, TestFlight, App Intents metadata checks.

# Memory pressure

- Never close, kill or restart T3 Code to free up memory: it hosts all agent sessions. Free memory elsewhere (own builds, simulators, test processes you started), or ask.
