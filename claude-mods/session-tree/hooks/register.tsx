// /tree for Claude Code: pi's session tree navigator.
//
// Claude Code already keeps a transcript as a tree (each row names its
// parent; /rewind and edits leave the old rows in place). /tree draws that
// tree as pi does, and moving to another point appends an explicit
// `last-prompt` checkpoint (the row Claude Code's own fork writes) naming the
// new leaf, then reloads the session in place with /resume <its id>.

import type { EngineInterface, Register } from 'claude-code'

import { buildSummaryRequest, BRANCH_SUMMARY_PREAMBLE, BRANCH_SUMMARY_PREFIX, BRANCH_SUMMARY_SUFFIX, formatFileOperations, SUMMARIZATION_SYSTEM_PROMPT } from './summary'
import { buildTree, collectEntriesForBranchSummary, parseTranscript, pathTo, SUMMARY_MARKER, utf8Length } from './transcript'
import type { Entry, Transcript } from './transcript'
import { TreeList } from './treelist'
import type { Run } from './treelist'

const PANE = 'session-tree'
const CHUNK = 4 * 1024 * 1024
const SUMMARY_CHOICES = ['No summary', 'Summarize', 'Summarize with custom prompt'] as const
const HELP = '  ↑/↓ move · shift+l label · shift+t label time'

type Labels = Record<string, { label: string; timestamp: string }>
type Mode = 'tree' | 'label' | 'choice' | 'custom' | 'summarizing' | 'navigating'

type View = {
  sessionId: string
  transcriptPath: string
  transcript: Transcript
  list: TreeList
  // the real leaf's nearest shown ancestor: where the session stands now
  leafId: string | null
  labels: Labels
  mode: Mode
  query: string
  // what the search field holds as drawn; bumped to make the field take it
  inputValue: string
  inputKey: number
  labelTarget?: string
  target?: string
  choice: number
  // set when a summarization is cancelled; the result is then dropped
  run: number
  error?: string
}

let view: View | undefined
// whether the main conversation is answering (pi refuses to navigate then)
let busy = false

const labelsKey = (sessionId: string) => `labels:${sessionId}`

const TONE: Record<NonNullable<Run['tone']>, string> = {
  accent: 'suggestion',
  success: 'success',
  warning: 'warning',
  muted: 'inactive',
  dim: 'subtle',
  error: 'error',
  borderAccent: 'claude',
}

const SELECTED_BG = '#494d64' // Catppuccin Macchiato surface1 (the theme's selectionBg)
const noop = () => {}

function newId(): string {
  const hex = '0123456789abcdef'
  let s = ''
  for (let i = 0; i < 36; i++) {
    if (i === 8 || i === 13 || i === 18 || i === 23) s += '-'
    else if (i === 14) s += '4'
    else if (i === 19) s += hex[8 + Math.floor(Math.random() * 4)]
    else s += hex[Math.floor(Math.random() * 16)]
  }
  return s
}

async function readLines($: EngineInterface, path: string): Promise<string[]> {
  const stat = await $.fs.stat(path)
  const size: number = stat.size
  const lines: string[] = []
  let offset = 0
  let carry = ''
  while (offset < size) {
    const text: string = await $.fs.read(path, { offset, length: CHUNK })
    if (text.length === 0) break
    const end = text.lastIndexOf('\n')
    if (end < 0) {
      // a line longer than a chunk: read on and join. A range that cuts a
      // character ends in U+FFFD; leave that character for the next read.
      const whole = text.replace(/\u{FFFD}+$/u, '')
      if (whole.length === 0) break
      carry += whole
      offset += utf8Length(whole)
      continue
    }
    const whole = carry + text.slice(0, end)
    carry = ''
    for (const line of whole.split('\n')) lines.push(line)
    offset += utf8Length(text.slice(0, end + 1))
  }
  if (carry) lines.push(carry)
  return lines
}

function nearestShown(t: Transcript, id: string | null): string | null {
  let current = id
  const seen = new Set<string>()
  while (current !== null && !seen.has(current)) {
    seen.add(current)
    const e = t.entries.get(current)
    if (!e) return null
    if (e.kind !== 'hidden') return current
    current = e.parentId
  }
  return null
}

// The row the session stands on now: the newest row of the conversation as
// the engine holds it, else the newest row in the file.
async function currentLeaf($: EngineInterface, t: Transcript): Promise<string | null> {
  try {
    const last = await $.session.messages({ last: 1 })
    const uuid = Array.isArray(last) ? last.at(-1)?.uuid : undefined
    if (uuid && t.entries.has(uuid)) return uuid
  } catch {}
  if (t.lastLeaf && t.entries.has(t.lastLeaf)) return t.lastLeaf
  let best: Entry | undefined
  for (const e of t.entries.values()) if (!best || e.timestamp >= best.timestamp) best = e
  return best?.id ?? null
}

async function load($: EngineInterface, initialSelectedId?: string): Promise<View | { error: string }> {
  const info = await $.session.info()
  const sessionId: string = await $.session.id()
  const transcriptPath: string | undefined = info.transcriptPath
  if (!transcriptPath || !(await $.fs.exists(transcriptPath))) return { error: 'No entries in session' }
  const transcript = parseTranscript(await readLines($, transcriptPath))
  const labels = ((await $.store.get(labelsKey(sessionId))) as Labels | undefined) ?? {}
  const tree = buildTree(transcript, labels)
  if (!tree.some(n => hasShown(n))) return { error: 'No entries in session' }
  const leafId = nearestShown(transcript, await currentLeaf($, transcript))
  // sized to the pane as it draws (pi: half the terminal's rows, at least 5)
  const list = new TreeList(tree, leafId, 20, initialSelectedId)
  return {
    sessionId,
    transcriptPath,
    transcript,
    list,
    leafId,
    labels,
    mode: 'tree',
    query: '',
    inputValue: '',
    inputKey: 0,
    choice: 0,
    run: 0,
  }
}

function hasShown(n: { entry: Entry; children: any[] }): boolean {
  const stack = [n]
  while (stack.length) {
    const x = stack.pop()!
    if (x.entry.kind !== 'hidden') return true
    stack.push(...x.children)
  }
  return false
}

function redraw($: EngineInterface) {
  $.ui.invalidate('ui.render')
}

async function focus($: EngineInterface, key: string) {
  await $.ui.focus({ requestId: PANE, key })
}

// rows: inline (narrow terminals) the pane is otherwise a third of the screen;
// pi's selector takes half of it for the list alone
// Catppuccin Macchiato: mantle under the pane, as the theme's other panels
const PANE_BG = '#1e2030'
const OPEN_ARGS = { id: PANE, title: 'Session Tree', focus: true, closeOnEscape: true, holdToasts: true, rows: 200, backgroundColor: PANE_BG } as const

// Opens the pane from the person's own /tree (so it is placed at any width).
async function openTree($: EngineInterface): Promise<void> {
  const loaded = await load($)
  if ('error' in loaded) {
    $.ui.toast(loaded.error ?? 'No entries in session')
    return
  }
  view = loaded
  const opened = await $.ui.open(OPEN_ARGS)
  if (!opened.isPlaced) {
    view = undefined
    $.ui.toast(`Session tree could not open: ${opened.reason}`)
    return
  }
  void $.clock.after(30, () => ensureFocus($).catch(err => $.ui.toast(errorText(err))))
}

// The surface hands a pane the keys only while the prompt holds them over an
// empty composer; right after a command or a reply that can take a moment.
// Ask again until the pane has them, so no key lands in the prompt.
async function ensureFocus($: EngineInterface): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const v = view
    if (!v) return
    const pane = (await $.ui.panes()).find(p => p.id === PANE)
    if (!pane) return
    if (pane.isFocused) {
      const key = v.mode === 'label' ? 'label' : v.mode === 'custom' ? 'custom' : v.mode === 'choice' ? `choice-${v.choice}` : searchKey(v)
      await $.ui.focus({ requestId: PANE, key })
      return
    }
    await $.ui.open(OPEN_ARGS)
    await $.clock.sleep(100)
  }
}

async function closeTree($: EngineInterface) {
  view = undefined
  await $.ui.close({ id: PANE })
}

const searchKey = (v: View | undefined) => `search-${v?.inputKey ?? 0}`

function setSearchField(v: View, text: string) {
  v.query = text
  v.inputValue = text
  v.inputKey++
}

// Back to the tree after a step of the selection was left with Esc, as pi's
// showTreeSelector(entryId): a fresh selector on that entry.
async function backToTree($: EngineInterface, v: View, selectId?: string) {
  const loaded = await load($, selectId)
  if ('error' in loaded) {
    await closeTree($)
    return
  }
  view = loaded
  redraw($)
  await focus($, searchKey(view))
}

async function saveLabel($: EngineInterface, v: View, entryId: string, label: string | undefined) {
  const labels = { ...v.labels }
  const timestamp = new Date().toISOString()
  if (label) labels[entryId] = { label, timestamp }
  else delete labels[entryId]
  v.labels = labels
  v.list.updateNodeLabel(entryId, label, timestamp)
  await $.store.set(labelsKey(v.sessionId), labels)
}

async function select($: EngineInterface, v: View, entryId: string) {
  if (entryId === v.leafId) {
    await closeTree($)
    $.ui.toast('Already at this point')
    return
  }
  v.target = entryId
  v.mode = 'choice'
  v.choice = 0
  redraw($)
  await focus($, 'choice-0')
}

async function appendRows($: EngineInterface, path: string, rows: object[]) {
  const input = rows.map(r => JSON.stringify(r)).join('\n') + '\n'
  const r = await $.process.run(['sh', '-c', 'cat >> "$1"', 'session-tree', path], { stdin: input })
  if (r.exitCode !== 0) throw new Error(`could not write the session file (exit ${r.exitCode})`)
}

async function navigate($: EngineInterface, v: View, summarize: boolean, customInstructions?: string) {
  // One navigation per selection: a second Enter, or an Esc meanwhile, ends it.
  if (v.mode === 'navigating' || v.mode === 'summarizing') return
  const run = ++v.run
  const live = () => view === v && v.run === run
  v.mode = summarize ? 'summarizing' : 'navigating'
  redraw($)
  try {
    if (busy) {
      await closeTree($)
      $.ui.toast('Wait for the current response to finish before navigating the session tree.')
      return
    }
    const targetId = v.target!
    // Re-read the file: what was drawn may be a moment old.
    const transcript = parseTranscript(await readLines($, v.transcriptPath))
    if (!live()) return
    const target = transcript.entries.get(targetId)
    if (!target) {
      await closeTree($)
      $.ui.toast(`Entry ${targetId} not found`)
      return
    }
    const oldLeafId = await currentLeaf($, transcript)
    if (!live()) return

    let summaryText: string | undefined
    let details: { readFiles: string[]; modifiedFiles: string[] } | undefined
    const entriesToSummarize = summarize ? collectEntriesForBranchSummary(transcript, oldLeafId, targetId) : []
    if (summarize && entriesToSummarize.length > 0) {
      const req = buildSummaryRequest(entriesToSummarize, customInstructions)
      if ('empty' in req) {
        summaryText = 'No content to summarize'
      } else {
        const model = await $.session.model()
        const res = await $.model.complete({ model, system: SUMMARIZATION_SYSTEM_PROMPT, prompt: req.prompt, maxTokens: 8192 })
        if (!live()) return // cancelled with Esc
        if (!res.isAnswered) {
          await closeTree($)
          $.ui.toast(`Branch summarization failed: ${res.reason}${'status' in res && res.status ? ` (${res.status})` : ''}`)
          return
        }
        summaryText = BRANCH_SUMMARY_PREAMBLE + res.text + formatFileOperations(req.readFiles, req.modifiedFiles)
        details = { readFiles: req.readFiles, modifiedFiles: req.modifiedFiles }
      }
    }

    let newLeafId: string | null
    let editorText: string | undefined
    if (target.kind === 'user') {
      newLeafId = target.parentId
      editorText = target.text === '[image]' ? undefined : target.text
    } else if (target.kind === 'compaction') {
      // the boundary starts a fresh chain; its summary row is what the model reads
      const summaryRow = transcript.order
        .map(id => transcript.entries.get(id)!)
        .find(e => e.parentId === target.id && e.isCompactSummary)
      newLeafId = summaryRow?.id ?? target.id
    } else {
      newLeafId = target.id
    }

    const lastUser = pathTo(transcript, newLeafId)
      .filter(e => e.kind === 'user')
      .at(-1)
    const rows: object[] = []
    const meta = transcript.meta
    if (summaryText) {
      const summaryId = newId()
      rows.push({
        parentUuid: newLeafId,
        isSidechain: false,
        type: 'user',
        message: { role: 'user', content: BRANCH_SUMMARY_PREFIX + summaryText + BRANCH_SUMMARY_SUFFIX },
        uuid: summaryId,
        timestamp: new Date().toISOString(),
        userType: meta.userType ?? 'external',
        entrypoint: meta.entrypoint ?? 'cli',
        cwd: meta.cwd ?? (await $.session.cwd()),
        sessionId: v.sessionId,
        version: meta.version,
        gitBranch: meta.gitBranch,
        [SUMMARY_MARKER]: { summary: summaryText, fromId: oldLeafId, ...details },
      })
      newLeafId = summaryId
    }
    rows.push({
      type: 'last-prompt',
      ...(lastUser ? { lastPrompt: lastUser.text.replace(/\s+/g, ' ').trim().slice(0, 200) } : {}),
      leafUuid: newLeafId,
      explicit: true,
      sessionId: v.sessionId,
    })

    if (!live()) return
    await closeTree($)
    await appendRows($, v.transcriptPath, rows)
    // Out of this hook: the engine runs a command once the session is idle.
    void $.clock.after(0, async () => {
      try {
        await $.command.run({ command: 'resume', args: v.sessionId })
        if (editorText) {
          const box = await $.prompt.read()
          if (!box.text.trim()) await $.prompt.fill({ text: editorText })
        }
        $.ui.toast('Navigated to selected point')
      } catch (err) {
        $.ui.toast(`Could not reload the session: ${errorText(err)}`)
      }
    })
  } catch (err) {
    if (view === v) await closeTree($).catch(() => {})
    $.ui.toast(errorText(err))
  }
}

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err))

function runs(Text: any, list: Run[], extra: Record<string, unknown> = {}) {
  return list.map(r => (
    <Text color={r.tone ? TONE[r.tone] : undefined} italic={r.italic} {...extra}>
      {r.text}
    </Text>
  ))
}

export const register: Register = on => {
  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) busy = true
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) busy = false
    return next(e)
  })

  on('session.start', async ($, e, next) => {
    busy = false
    await $.command.register({ name: 'tree', description: 'Navigate the session tree (switch branches)' })
    if ((await $.ui.panes()).some(p => p.id === PANE)) await $.ui.close({ id: PANE })
    return next(e)
  })

  on('command.run', { command: 'tree' }, async $ => {
    await openTree($)
    return {}
  })

  // ↑/↓ (and Tab) move the focus ring off the search field onto the borders
  // around it; the move is kept from happening and moves the selection.
  on('ui.focus', async ($, e, next) => {
    if (e.requestId !== PANE || !view) return next(e)
    if (e.origin.kind !== 'person') return next(e)
    const v = view
    if (v.mode === 'tree' && (e.element === 'up' || e.element === 'down')) {
      if (e.element === 'up') v.list.moveUp()
      else v.list.moveDown()
      redraw($)
      return { deny: 'session-tree: selection moved' }
    }
    if (v.mode === 'choice' && e.element?.startsWith('choice-')) {
      v.choice = Number(e.element.slice('choice-'.length))
      redraw($)
      return next(e)
    }
    if (v.mode === 'choice' && (e.element === 'up' || e.element === 'down')) {
      v.choice = (v.choice + (e.element === 'up' ? SUMMARY_CHOICES.length - 1 : 1)) % SUMMARY_CHOICES.length
      redraw($)
      void focus($, `choice-${v.choice}`)
      return { deny: 'session-tree: choice moved' }
    }
    if (e.element === undefined) return next(e)
    return { deny: 'session-tree: focus stays' }
  })

  // Esc: pi clears the search first, and backs out of a step of the
  // selection; only Esc on the bare tree closes it.
  on('ui.close', async ($, e, next) => {
    if (e.id !== PANE || e.origin.kind !== 'person' || !view) {
      if (e.id === PANE) view = undefined
      return next(e)
    }
    const v = view
    const keep = async (_key: string) => {
      void $.clock.after(0, () => ensureFocus($).catch(err => $.ui.toast(errorText(err))))
    }
    switch (v.mode) {
      case 'tree':
        if (v.query) {
          setSearchField(v, '')
          v.list.setSearch('')
          redraw($)
          await keep(searchKey(view))
          return { value: undefined }
        }
        view = undefined
        return next(e)
      case 'label':
        v.mode = 'tree'
        v.labelTarget = undefined
        redraw($)
        await keep(searchKey(view))
        return { value: undefined }
      case 'choice':
        void $.clock.after(0, () => backToTree($, v, v.target).catch(err => $.ui.toast(errorText(err))))
        await keep(searchKey(view))
        return { value: undefined }
      case 'custom':
        v.mode = 'choice'
        redraw($)
        await keep(`choice-${v.choice}`)
        return { value: undefined }
      case 'navigating':
        v.run++
        view = undefined
        return next(e)
      case 'summarizing':
        v.run++
        $.ui.toast('Branch summarization cancelled')
        void $.clock.after(0, () => backToTree($, v, v.target).catch(err => $.ui.toast(errorText(err))))
        await keep(searchKey(view))
        return { value: undefined }
    }
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Input, Button } = $.ui.resolve(e) as any
    const v = view
    const width = Math.max(10, (e.props as any)?.bodyColumns ?? e.viewport?.columns ?? 80)
    const border = '─'.repeat(width)
    if (!v) return <Text dimColor>No session tree.</Text>

    const onSearch = (value: string) => {
      if (!view || view.mode !== 'tree') return
      const w = view
      if (value === w.query + 'L') {
        // shift+l: edit the label of the selected entry
        const node = w.list.getSelectedNode()
        setSearchField(w, w.query)
        if (node) {
          w.mode = 'label'
          w.labelTarget = node.entry.id
        }
        redraw($)
        void focus($, node ? 'label' : searchKey(w))
        return
      }
      if (value === w.query + 'T') {
        // shift+t: toggle label timestamps
        setSearchField(w, w.query)
        w.list.showLabelTimestamps = !w.list.showLabelTimestamps
        redraw($)
        void focus($, searchKey(w))
        return
      }
      w.query = value
      w.list.setSearch(value)
      redraw($)
    }
    const onSelect = () => {
      if (!view || view.mode !== 'tree') return
      const node = view.list.getSelectedNode()
      if (node) void select($, view, node.entry.id)
    }

    const header = (
      <Box flexDirection="column">
        <Button key="up" plain label={border} dimColor onPress={noop} />
        <Text bold>  Session Tree</Text>
        <Text color="inactive">{HELP}</Text>
        <Box flexDirection="row">
          <Text color="inactive">  Type to search: </Text>
          <Input key={searchKey(v)} autoFocus value={v.inputValue} submitLabel="select" onInput={onSearch} onSubmit={onSelect} />
        </Box>
        <Button key="down" plain label={border} dimColor onPress={noop} />
        <Text> </Text>
      </Box>
    )

    if (v.mode === 'choice' || v.mode === 'custom' || v.mode === 'summarizing' || v.mode === 'navigating') {
      return (
        <Box flexDirection="column">
          <Button key="up" plain label={border} dimColor onPress={noop} />
          {v.mode === 'summarizing' || v.mode === 'navigating' ? (
            <Text color="inactive">{v.mode === 'summarizing' ? '  Summarizing branch... (esc to cancel)' : '  Navigating...'}</Text>
          ) : (
            <Box flexDirection="column">
              <Text bold>  Summarize branch?</Text>
              <Text> </Text>
              {SUMMARY_CHOICES.map((label, i) => (
                <Button
                  key={`choice-${i}`}
                  plain
                  label={`${v.choice === i ? '› ' : '  '}${label}`}
                  autoFocus={i === 0 ? true : undefined}
                  onPress={() => {
                    if (!view || view.mode !== 'choice') return
                    const w = view
                    if (i === 2) {
                      w.mode = 'custom'
                      redraw($)
                      void focus($, 'custom')
                      return
                    }
                    void navigate($, w, i === 1)
                  }}
                />
              ))}
              {v.mode === 'custom' && (
                <Box flexDirection="column">
                  <Text> </Text>
                  <Text color="inactive">  Custom summarization instructions</Text>
                  <Input key="custom" rows={3} submitLabel="summarize" onSubmit={(value: string) => {
                    if (view?.mode === 'custom') void navigate($, view, true, value)
                  }} />
                </Box>
              )}
            </Box>
          )}
          <Text> </Text>
          <Button key="down" plain label={border} dimColor onPress={noop} />
        </Box>
      )
    }

    // pi: half the terminal's rows, at least 5; inline, also what fits under the header
    const termRows = e.viewport?.rows ?? 40
    const half = Math.max(5, Math.floor(termRows / 2))
    // the body's room: 6 header rows (border, title, help, search, border,
    // blank) and 3 below the list (status, blank, border)
    const room = (e.props as any)?.scroll?.bodyRows as number | undefined
    v.list.maxVisibleLines = room ? Math.max(1, Math.min(half, room - 9)) : half
    const { rows, status } = v.list.render()
    return (
      <Box flexDirection="column">
        {header}
        {v.mode === 'label' ? null : rows.length === 0 ? (
          <Text color="inactive">  No entries found</Text>
        ) : (
          rows.map(row => {
            const bg = row.isSelected ? { backgroundColor: SELECTED_BG } : {}
            const bold = row.isSelected ? { bold: true } : {}
            return (
              <Text wrap="truncate" {...bg}>
                {runs(Text, row.gutter)}
                {runs(Text, row.prefix)}
                {runs(Text, row.body, bold)}
              </Text>
            )
          })
        )}
        {v.mode === 'label' ? null : <Text color="inactive">{status}</Text>}
        {v.mode === 'label' && (
          <Box flexDirection="column">
            <Text color="inactive">  Label (empty to remove):</Text>
            <Box flexDirection="row"><Text>  </Text><Input key="label" value={v.list.getSelectedNode()?.label ?? ''} submitLabel="save" onSubmit={(value: string) => {
              if (!view || view.mode !== 'label' || !view.labelTarget) return
              const w = view
              const id = w.labelTarget!
              w.mode = 'tree'
              w.labelTarget = undefined
              void saveLabel($, w, id, value.trim() || undefined).then(() => {
                redraw($)
                return focus($, searchKey(view))
              })
            }} /></Box>
          </Box>
        )}
        <Text> </Text>
        <Text dimColor>{border}</Text>
      </Box>
    )
  })
}
