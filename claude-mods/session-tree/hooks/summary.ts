// Pi's branch summarization (core/compaction/branch-summarization), with its
// prompts verbatim, over Claude Code transcript rows.

import type { Entry } from './transcript'

export const SUMMARIZATION_SYSTEM_PROMPT = `You are a context summarization assistant. Your task is to read a conversation between a user and an AI assistant, then produce a structured summary following the exact format specified.

Do NOT continue the conversation. Do NOT respond to any questions in the conversation. ONLY output the structured summary.`

export const BRANCH_SUMMARY_PREAMBLE = `The user explored a different conversation branch before returning here.
Summary of that exploration:

`

export const BRANCH_SUMMARY_PROMPT = `Create a structured summary of this conversation branch for context when returning later.

Use this EXACT format:

## Goal
[What was the user trying to accomplish in this branch?]

## Constraints & Preferences
- [Any constraints, preferences, or requirements mentioned]
- [Or "(none)" if none were mentioned]

## Progress
### Done
- [x] [Completed tasks/changes]

### In Progress
- [ ] [Work that was started but not finished]

### Blocked
- [Issues preventing progress, if any]

## Key Decisions
- **[Decision]**: [Brief rationale]

## Next Steps
1. [What should happen next to continue this work]

Keep each section concise. Preserve exact file paths, function names, and error messages.`

// How the summary reads to the model, as pi's convertToLlm frames it.
export const BRANCH_SUMMARY_PREFIX = `The following is a summary of a branch that this conversation came back from:

<summary>
`
export const BRANCH_SUMMARY_SUFFIX = `</summary>`

const CONTEXT_WINDOW = 200_000
const RESERVE_TOKENS = 16_384

const estimateTokens = (s: string) => Math.ceil(s.length / 4)

export type SummaryRequest = { prompt: string; readFiles: string[]; modifiedFiles: string[] } | { empty: true }

// pi's prepareBranchEntries + generateBranchSummary's prompt: the newest
// messages that fit the budget, oldest first, and the files touched.
export function buildSummaryRequest(entries: Entry[], customInstructions?: string): SummaryRequest {
  const budget = CONTEXT_WINDOW - RESERVE_TOKENS
  const parts: string[] = []
  const read = new Set<string>()
  const modified = new Set<string>()
  let total = 0
  for (const e of entries) {
    if (e.kind !== 'summary') continue
    for (const f of e.readFiles ?? []) read.add(f)
    for (const f of e.modifiedFiles ?? []) modified.add(f)
  }
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i]!
    if (!e.serialized) continue
    for (const f of e.readFiles ?? []) read.add(f)
    for (const f of e.modifiedFiles ?? []) modified.add(f)
    const tokens = estimateTokens(e.serialized)
    if (total + tokens > budget) {
      if (e.kind === 'summary' && total < budget * 0.9) {
        parts.unshift(e.serialized)
        total += tokens
      }
      break
    }
    parts.unshift(e.serialized)
    total += tokens
  }
  if (parts.length === 0) return { empty: true }
  const instructions = customInstructions ? `${BRANCH_SUMMARY_PROMPT}\n\nAdditional focus: ${customInstructions}` : BRANCH_SUMMARY_PROMPT
  const prompt = `<conversation>\n${parts.join('\n\n')}\n</conversation>\n\n${instructions}`
  const readOnly = [...read].filter(f => !modified.has(f)).sort()
  return { prompt, readFiles: readOnly, modifiedFiles: [...modified].sort() }
}

export function formatFileOperations(readFiles: string[], modifiedFiles: string[]): string {
  const sections: string[] = []
  if (readFiles.length > 0) sections.push(`<read-files>\n${readFiles.join('\n')}\n</read-files>`)
  if (modifiedFiles.length > 0) sections.push(`<modified-files>\n${modifiedFiles.join('\n')}\n</modified-files>`)
  if (sections.length === 0) return ''
  return `\n\n${sections.join('\n\n')}`
}
