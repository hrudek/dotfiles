// Reads a Claude Code transcript (JSONL) into a tree of entries.
//
// Every row with a uuid is a node; its parent is `parentUuid`, or for a
// compaction boundary (which starts a new chain) its `logicalParentUuid`, so
// the tree stays connected across compactions. Sidechain rows (subagents)
// are left out.

export type EntryKind =
  | 'user' // a prompt the person typed
  | 'assistant' // assistant text
  | 'summary' // a branch summary this mod wrote
  | 'compaction' // a compact boundary
  | 'hidden' // tool calls, tool results, thinking, meta and system rows, commands

export type Entry = {
  id: string
  parentId: string | null
  kind: EntryKind
  // display / search / copy text (full, untrimmed)
  text: string
  // what a branch summary reads of this row, in Pi's serialization; '' for none
  serialized: string
  // assistant rows: whether the row ended in an error / was aborted
  isError?: boolean
  // compaction rows: tokens before the compaction
  tokensBefore?: number
  // the user row that carries a compaction's summary (child of the boundary)
  isCompactSummary?: boolean
  timestamp: string
  // files this row read or modified (tool calls), for the branch summary
  readFiles?: string[]
  modifiedFiles?: string[]
}

export type TreeNode = {
  entry: Entry
  children: TreeNode[]
  label?: string
  labelTimestamp?: string
}

export type RowMeta = {
  cwd?: string
  version?: string
  gitBranch?: string
  userType?: string
  entrypoint?: string
  slug?: string
}

export type Transcript = {
  entries: Map<string, Entry>
  order: string[]
  // the fields a row this mod writes copies from the newest real row
  meta: RowMeta
  // the leaf the newest `last-prompt` checkpoint names, if any
  lastLeaf?: string
}

export const SUMMARY_MARKER = 'sessionTreeBranchSummary'

const TOOL_RESULT_MAX_CHARS = 2000

const truncateForSummary = (text: string, maxChars: number) =>
  text.length <= maxChars
    ? text
    : `${text.slice(0, maxChars)}\n\n[... ${text.length - maxChars} more characters truncated]`

function blocksText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  let out = ''
  for (const block of content) {
    if (block && typeof block === 'object' && (block as any).type === 'text' && typeof (block as any).text === 'string') {
      out += (block as any).text
    }
  }
  return out
}

function toolResultText(content: unknown): string {
  if (typeof content === 'string') return content
  return blocksText(content)
}

const READ_TOOLS = new Set(['Read'])
const WRITE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])

// Rows the person did not type: command echoes, their output, caveats.
function isCommandText(text: string): boolean {
  const t = text.trimStart()
  return (
    t.startsWith('<command-name>') ||
    t.startsWith('<command-message>') ||
    t.startsWith('<local-command-stdout>') ||
    t.startsWith('<local-command-stderr>') ||
    t.startsWith('<local-command-caveat>') ||
    t.startsWith('<bash-input>') ||
    t.startsWith('<bash-stdout>') ||
    t.startsWith('<bash-stderr>') ||
    t.startsWith('<task-notification>') ||
    t.startsWith('<user-prompt-submit-hook>')
  )
}

function parseRow(row: any): Entry | undefined {
  if (!row || typeof row !== 'object' || typeof row.uuid !== 'string') return undefined
  if (row.isSidechain === true) return undefined
  const timestamp = typeof row.timestamp === 'string' ? row.timestamp : ''
  const base = {
    id: row.uuid as string,
    parentId: (typeof row.parentUuid === 'string' ? row.parentUuid : null) as string | null,
    timestamp,
  }

  if (row.type === 'system' && row.subtype === 'compact_boundary') {
    const logical = typeof row.logicalParentUuid === 'string' ? row.logicalParentUuid : null
    const pre = row.compactMetadata?.preTokens
    return {
      ...base,
      parentId: base.parentId ?? logical,
      kind: 'compaction',
      text: 'compaction',
      serialized: '',
      tokensBefore: typeof pre === 'number' ? pre : 0,
    }
  }

  if (row.type === 'user' && row.message) {
    const content = row.message.content
    if (row[SUMMARY_MARKER]) {
      const marker = row[SUMMARY_MARKER]
      const summary = typeof marker.summary === 'string' ? marker.summary : blocksText(content)
      const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
      return {
        ...base,
        kind: 'summary',
        text: summary,
        serialized: `[User]: ${blocksText(content)}`,
        readFiles: strings(marker.readFiles),
        modifiedFiles: strings(marker.modifiedFiles),
      }
    }
    if (row.isCompactSummary === true) {
      const text = blocksText(content)
      return { ...base, kind: 'hidden', text: '', serialized: text ? `[User]: ${text}` : '', isCompactSummary: true }
    }
    if (Array.isArray(content) && content.some((b: any) => b?.type === 'tool_result')) {
      const parts: string[] = []
      for (const b of content) {
        if (b?.type !== 'tool_result') continue
        const t = toolResultText(b.content)
        if (t) parts.push(`[Tool result]: ${truncateForSummary(t, TOOL_RESULT_MAX_CHARS)}`)
      }
      return { ...base, kind: 'hidden', text: '', serialized: parts.join('\n\n') }
    }
    let text = blocksText(content)
    if (!text.trim() && Array.isArray(content) && content.some((b: any) => b?.type === 'image')) text = '[image]'
    if (row.isMeta === true || !text.trim() || isCommandText(text) || text.startsWith('[Request interrupted by user')) {
      return { ...base, kind: 'hidden', text: '', serialized: '' }
    }
    return { ...base, kind: 'user', text, serialized: `[User]: ${text}` }
  }

  if (row.type === 'assistant' && row.message) {
    const content = Array.isArray(row.message.content) ? row.message.content : []
    const text = blocksText(content)
    const calls: string[] = []
    const readFiles: string[] = []
    const modifiedFiles: string[] = []
    for (const b of content) {
      if (b?.type !== 'tool_use') continue
      const input = b.input && typeof b.input === 'object' ? b.input : {}
      const args = Object.entries(input).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ')
      calls.push(`${b.name}(${args})`)
      const path = typeof (input as any).file_path === 'string' ? (input as any).file_path : typeof (input as any).notebook_path === 'string' ? (input as any).notebook_path : undefined
      if (path && READ_TOOLS.has(b.name)) readFiles.push(path)
      if (path && WRITE_TOOLS.has(b.name)) modifiedFiles.push(path)
    }
    const parts: string[] = []
    if (text) parts.push(`[Assistant]: ${text}`)
    if (calls.length > 0) parts.push(`[Assistant tool calls]: ${calls.join('; ')}`)
    const isError = row.isApiErrorMessage === true || row.error !== undefined
    const hasText = text.trim().length > 0 && !(row.isMeta === true || text === 'No response requested.')
    return {
      ...base,
      kind: hasText || isError ? 'assistant' : 'hidden',
      text,
      serialized: parts.join('\n\n'),
      isError,
      readFiles,
      modifiedFiles,
    }
  }

  return { ...base, kind: 'hidden', text: '', serialized: '' }
}

export function parseTranscript(lines: string[]): Transcript {
  const entries = new Map<string, Entry>()
  const order: string[] = []
  let meta: RowMeta = {}
  let lastLeaf: string | undefined
  for (const line of lines) {
    if (!line || line.charCodeAt(0) !== 123 /* { */) continue
    let row: any
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row?.type === 'last-prompt') {
      if (typeof row.leafUuid === 'string') lastLeaf = row.leafUuid
      continue
    }
    const entry = parseRow(row)
    if (!entry) continue
    if (!entries.has(entry.id)) order.push(entry.id)
    entries.set(entry.id, entry)
    if ((row.type === 'user' || row.type === 'assistant') && typeof row.cwd === 'string') {
      meta = {
        cwd: row.cwd,
        version: row.version,
        gitBranch: row.gitBranch,
        userType: row.userType,
        entrypoint: row.entrypoint,
        slug: row.slug,
      }
    }
  }
  return { entries, order, meta, lastLeaf }
}

// Builds the forest in file order. A parent that is missing (or a cycle)
// makes the row a root.
export function buildTree(t: Transcript, labels: Record<string, { label: string; timestamp: string }>): TreeNode[] {
  const nodes = new Map<string, TreeNode>()
  for (const id of t.order) {
    const entry = t.entries.get(id)!
    const l = labels[id]
    nodes.set(id, { entry, children: [], label: l?.label, labelTimestamp: l?.timestamp })
  }
  const roots: TreeNode[] = []
  for (const id of t.order) {
    const node = nodes.get(id)!
    const parentId = node.entry.parentId
    const parent = parentId !== null && parentId !== id ? nodes.get(parentId) : undefined
    if (parent && !createsCycle(t, id, parentId!)) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

function createsCycle(t: Transcript, id: string, parentId: string): boolean {
  let current: string | null = parentId
  let steps = 0
  while (current !== null && steps++ < 1_000_000) {
    if (current === id) return true
    current = t.entries.get(current)?.parentId ?? null
  }
  return false
}

// The path from a root to `id`, root first.
export function pathTo(t: Transcript, id: string | null): Entry[] {
  const out: Entry[] = []
  const seen = new Set<string>()
  let current = id
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    const e = t.entries.get(current)
    if (!e) break
    out.push(e)
    current = e.parentId
  }
  return out.reverse()
}

// Pi's collectEntriesForBranchSummary: the rows from the old leaf back to
// (not including) the common ancestor with the target, oldest first.
export function collectEntriesForBranchSummary(t: Transcript, oldLeafId: string | null, targetId: string): Entry[] {
  if (!oldLeafId) return []
  const oldPath = new Set(pathTo(t, oldLeafId).map(e => e.id))
  const targetPath = pathTo(t, targetId)
  let common: string | null = null
  for (let i = targetPath.length - 1; i >= 0; i--) {
    if (oldPath.has(targetPath[i]!.id)) {
      common = targetPath[i]!.id
      break
    }
  }
  const out: Entry[] = []
  let current: string | null = oldLeafId
  const seen = new Set<string>()
  while (current && current !== common && !seen.has(current)) {
    seen.add(current)
    const e = t.entries.get(current)
    if (!e) break
    out.push(e)
    current = e.parentId
  }
  out.reverse()
  // Claude Code hangs the results of parallel tool calls, all but the last,
  // on side branches of the path: take those in after their parent.
  const onPath = new Set(out.map(e => e.id))
  const sideResults = new Map<string, Entry[]>()
  for (const id of t.order) {
    const e = t.entries.get(id)!
    if (e.kind !== 'hidden' || !e.serialized.startsWith('[Tool result]') || onPath.has(e.id)) continue
    if (e.parentId === null || !onPath.has(e.parentId)) continue
    const list = sideResults.get(e.parentId) ?? []
    list.push(e)
    sideResults.set(e.parentId, list)
  }
  if (sideResults.size === 0) return out
  const merged: Entry[] = []
  for (const e of out) {
    merged.push(e)
    merged.push(...(sideResults.get(e.id) ?? []))
  }
  return merged
}

// The UTF-8 length of a string, to step through a file by byte offsets.
export function utf8Length(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      n += 4
      i++
    } else n += 3
  }
  return n
}
