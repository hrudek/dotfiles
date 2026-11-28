/**
 * Keep pi's temporary files off the shared `/tmp` tmpfs.
 *
 * `/tmp` is mounted with `usrquota` (about 80% of the tmpfs per user). When
 * anything under this user fills it, even briefly, writes there fail with
 * EDQUOT, which Node reports as "Unknown". pi-claude-cli stages every system
 * prompt under `os.tmpdir()`, so each new Claude session then fails with
 * "could not stage the system prompt for the Claude CLI".
 *
 * This sets TMPDIR to a private directory on the home disk when the module is
 * loaded. That happens before any provider runtime is built, because
 * pi-claude-cli builds its runtime on the first episode. Child processes
 * (the Claude CLI and tool commands) inherit TMPDIR, so their temp files go to
 * the same place. Entries untouched for PRUNE_AFTER_DAYS are removed on startup.
 */

import { chmodSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const PRUNE_AFTER_DAYS = 7;

const cacheHome = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
const dir = join(cacheHome, "pi", "tmp");

function prune(root: string) {
	const cutoff = Date.now() - PRUNE_AFTER_DAYS * 86_400_000;
	for (const name of readdirSync(root)) {
		const entry = join(root, name);
		try {
			if (statSync(entry).mtimeMs < cutoff) rmSync(entry, { recursive: true, force: true });
		} catch {
			// Removed concurrently, or not ours to remove.
		}
	}
}

try {
	mkdirSync(dir, { recursive: true, mode: 0o700 });
	chmodSync(dir, 0o700);
	process.env.TMPDIR = dir;
	prune(dir);
} catch (error) {
	console.error(`private-tmpdir: keeping the default TMPDIR (${(error as Error).message})`);
}

export default function (_pi: ExtensionAPI) {}
