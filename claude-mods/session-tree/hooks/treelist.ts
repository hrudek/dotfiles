// A port of pi's TreeList (interactive/components/tree-selector): the same
// flattening, active-path ordering, gutters, connectors, search and
// selection rules. Pi's filter modes, folding and paging are left out
// (Claude Code does not hand those keys to a pane); the one filter is pi's
// "no-tools" view: tool calls and tool results are never shown.

import type { Entry, TreeNode } from './transcript'

type Gutter = { position: number; show: boolean }

type FlatNode = {
  node: TreeNode
  indent: number
  showConnector: boolean
  isLast: boolean
  gutters: Gutter[]
  isVirtualRootChild: boolean
}

// One drawn run of a row: text and how pi colors it.
export type Run = {
  text: string
  tone?: 'accent' | 'success' | 'warning' | 'muted' | 'dim' | 'error' | 'borderAccent'
  italic?: boolean
}

export type Row = {
  id: string
  isSelected: boolean
  gutter: Run[] // the cursor column ("› " or "  ")
  prefix: Run[] // tree lines, fold marker, active-path dot
  body: Run[] // label, label time, content
}

const normalize = (s: string) => s.replace(/[\n\t]/g, ' ').trim()

export class TreeList {
  flatNodes: FlatNode[] = []
  filteredNodes: FlatNode[] = []
  selectedIndex = 0
  currentLeafId: string | null
  maxVisibleLines: number
  searchQuery = ''
  multipleRoots = false
  showLabelTimestamps = false
  activePathIds = new Set<string>()
  visibleParentMap = new Map<string, string | null>()
  visibleChildrenMap = new Map<string | null, string[]>()
  lastSelectedId: string | null = null
  private entryMap = new Map<string, FlatNode>()

  constructor(tree: TreeNode[], currentLeafId: string | null, maxVisibleLines: number, initialSelectedId?: string) {
    this.currentLeafId = currentLeafId
    this.maxVisibleLines = maxVisibleLines
    this.multipleRoots = tree.length > 1
    this.flatNodes = this.flattenTree(tree)
    for (const f of this.flatNodes) this.entryMap.set(f.node.entry.id, f)
    this.buildActivePath()
    this.applyFilter()
    const targetId = initialSelectedId ?? currentLeafId
    this.selectedIndex = this.findNearestVisibleIndex(targetId)
    this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? null
  }

  findNearestVisibleIndex(entryId: string | null): number {
    if (this.filteredNodes.length === 0) return 0
    const visibleIdToIndex = new Map(this.filteredNodes.map((n, i) => [n.node.entry.id, i]))
    let currentId = entryId
    const seen = new Set<string>()
    while (currentId !== null && !seen.has(currentId)) {
      seen.add(currentId)
      const index = visibleIdToIndex.get(currentId)
      if (index !== undefined) return index
      const node = this.entryMap.get(currentId)
      if (!node) break
      currentId = node.node.entry.parentId ?? null
    }
    return this.filteredNodes.length - 1
  }

  buildActivePath() {
    this.activePathIds.clear()
    let currentId = this.currentLeafId
    while (currentId && !this.activePathIds.has(currentId)) {
      this.activePathIds.add(currentId)
      const node = this.entryMap.get(currentId)
      if (!node) break
      currentId = node.node.entry.parentId ?? null
    }
  }

  flattenTree(roots: TreeNode[]): FlatNode[] {
    const result: FlatNode[] = []
    const containsActive = new Map<TreeNode, boolean>()
    const leafId = this.currentLeafId
    {
      const allNodes: TreeNode[] = []
      const preOrderStack = [...roots]
      while (preOrderStack.length > 0) {
        const node = preOrderStack.pop()!
        allNodes.push(node)
        for (let i = node.children.length - 1; i >= 0; i--) preOrderStack.push(node.children[i]!)
      }
      for (let i = allNodes.length - 1; i >= 0; i--) {
        const node = allNodes[i]!
        let has = leafId !== null && node.entry.id === leafId
        for (const child of node.children) if (containsActive.get(child)) has = true
        containsActive.set(node, has)
      }
    }
    const multipleRoots = roots.length > 1
    const orderedRoots = [...roots].sort((a, b) => Number(containsActive.get(b)) - Number(containsActive.get(a)))
    type Item = [TreeNode, number, boolean, boolean, boolean, Gutter[], boolean]
    const stack: Item[] = []
    for (let i = orderedRoots.length - 1; i >= 0; i--) {
      const isLast = i === orderedRoots.length - 1
      stack.push([orderedRoots[i]!, multipleRoots ? 1 : 0, multipleRoots, multipleRoots, isLast, [], multipleRoots])
    }
    while (stack.length > 0) {
      const [node, indent, justBranched, showConnector, isLast, gutters, isVirtualRootChild] = stack.pop()!
      result.push({ node, indent, showConnector, isLast, gutters, isVirtualRootChild })
      const children = node.children
      const multipleChildren = children.length > 1
      const prioritized: TreeNode[] = []
      const rest: TreeNode[] = []
      for (const child of children) (containsActive.get(child) ? prioritized : rest).push(child)
      const orderedChildren = [...prioritized, ...rest]
      let childIndent: number
      if (multipleChildren) childIndent = indent + 1
      else if (justBranched && indent > 0) childIndent = indent + 1
      else childIndent = indent
      const connectorDisplayed = showConnector && !isVirtualRootChild
      const currentDisplayIndent = this.multipleRoots ? Math.max(0, indent - 1) : indent
      const connectorPosition = Math.max(0, currentDisplayIndent - 1)
      const childGutters = connectorDisplayed ? [...gutters, { position: connectorPosition, show: !isLast }] : gutters
      for (let i = orderedChildren.length - 1; i >= 0; i--) {
        const childIsLast = i === orderedChildren.length - 1
        stack.push([orderedChildren[i]!, childIndent, multipleChildren, multipleChildren, childIsLast, childGutters, false])
      }
    }
    return result
  }

  private passes(flatNode: FlatNode): boolean {
    const entry = flatNode.node.entry
    if (entry.kind === 'hidden') return false
    return true
  }

  applyFilter() {
    if (this.filteredNodes.length > 0) {
      this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId
    }
    const searchTokens = this.searchQuery.toLowerCase().split(/\s+/).filter(Boolean)
    this.filteredNodes = this.flatNodes.filter(flatNode => {
      if (!this.passes(flatNode)) return false
      if (searchTokens.length > 0) {
        const nodeText = this.getSearchableText(flatNode.node).toLowerCase()
        return searchTokens.every(token => nodeText.includes(token))
      }
      return true
    })
    this.recalculateVisualStructure()
    if (this.lastSelectedId) {
      this.selectedIndex = this.findNearestVisibleIndex(this.lastSelectedId)
    } else if (this.selectedIndex >= this.filteredNodes.length) {
      this.selectedIndex = Math.max(0, this.filteredNodes.length - 1)
    }
    if (this.filteredNodes.length > 0) {
      this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId
    }
  }

  recalculateVisualStructure() {
    if (this.filteredNodes.length === 0) return
    const visibleIds = new Set(this.filteredNodes.map(n => n.node.entry.id))
    const findVisibleAncestor = (nodeId: string): string | null => {
      let currentId = this.entryMap.get(nodeId)?.node.entry.parentId ?? null
      const seen = new Set<string>()
      while (currentId !== null && !seen.has(currentId)) {
        seen.add(currentId)
        if (visibleIds.has(currentId)) return currentId
        currentId = this.entryMap.get(currentId)?.node.entry.parentId ?? null
      }
      return null
    }
    const visibleParent = new Map<string, string | null>()
    const visibleChildren = new Map<string | null, string[]>()
    visibleChildren.set(null, [])
    for (const flatNode of this.filteredNodes) {
      const nodeId = flatNode.node.entry.id
      const ancestorId = findVisibleAncestor(nodeId)
      visibleParent.set(nodeId, ancestorId)
      if (!visibleChildren.has(ancestorId)) visibleChildren.set(ancestorId, [])
      visibleChildren.get(ancestorId)!.push(nodeId)
    }
    const visibleRootIds = visibleChildren.get(null)!
    this.multipleRoots = visibleRootIds.length > 1
    const filteredNodeMap = new Map<string, FlatNode>()
    for (const flatNode of this.filteredNodes) filteredNodeMap.set(flatNode.node.entry.id, flatNode)
    type Item = [string, number, boolean, boolean, boolean, Gutter[], boolean]
    const stack: Item[] = []
    for (let i = visibleRootIds.length - 1; i >= 0; i--) {
      const isLast = i === visibleRootIds.length - 1
      stack.push([visibleRootIds[i]!, this.multipleRoots ? 1 : 0, this.multipleRoots, this.multipleRoots, isLast, [], this.multipleRoots])
    }
    while (stack.length > 0) {
      const [nodeId, indent, justBranched, showConnector, isLast, gutters, isVirtualRootChild] = stack.pop()!
      const flatNode = filteredNodeMap.get(nodeId)
      if (!flatNode) continue
      flatNode.indent = indent
      flatNode.showConnector = showConnector
      flatNode.isLast = isLast
      flatNode.gutters = gutters
      flatNode.isVirtualRootChild = isVirtualRootChild
      const children = visibleChildren.get(nodeId) || []
      const multipleChildren = children.length > 1
      let childIndent: number
      if (multipleChildren) childIndent = indent + 1
      else if (justBranched && indent > 0) childIndent = indent + 1
      else childIndent = indent
      const connectorDisplayed = showConnector && !isVirtualRootChild
      const currentDisplayIndent = this.multipleRoots ? Math.max(0, indent - 1) : indent
      const connectorPosition = Math.max(0, currentDisplayIndent - 1)
      const childGutters = connectorDisplayed ? [...gutters, { position: connectorPosition, show: !isLast }] : gutters
      for (let i = children.length - 1; i >= 0; i--) {
        const childIsLast = i === children.length - 1
        stack.push([children[i]!, childIndent, multipleChildren, multipleChildren, childIsLast, childGutters, false])
      }
    }
    this.visibleParentMap = visibleParent
    this.visibleChildrenMap = visibleChildren
  }

  getSearchableText(node: TreeNode): string {
    const entry = node.entry
    const parts: string[] = []
    if (node.label) parts.push(node.label)
    switch (entry.kind) {
      case 'user':
        parts.push('user', entry.text.slice(0, 200))
        break
      case 'assistant':
        parts.push('assistant', entry.text.slice(0, 200))
        break
      case 'summary':
        parts.push('branch summary', entry.text)
        break
      case 'compaction':
        parts.push('compaction')
        break
    }
    return parts.join(' ')
  }

  getSelectedNode(): TreeNode | undefined {
    return this.filteredNodes[this.selectedIndex]?.node
  }

  updateNodeLabel(entryId: string, label: string | undefined, labelTimestamp?: string) {
    const flatNode = this.entryMap.get(entryId)
    if (!flatNode) return
    flatNode.node.label = label
    flatNode.node.labelTimestamp = label ? labelTimestamp ?? new Date().toISOString() : undefined
  }

  getStatusLabels(): string {
    return this.showLabelTimestamps ? ' [+label time]' : ''
  }

  moveUp() {
    if (this.filteredNodes.length === 0) return
    this.selectedIndex = this.selectedIndex === 0 ? this.filteredNodes.length - 1 : this.selectedIndex - 1
    this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId
  }

  moveDown() {
    if (this.filteredNodes.length === 0) return
    this.selectedIndex = this.selectedIndex === this.filteredNodes.length - 1 ? 0 : this.selectedIndex + 1
    this.lastSelectedId = this.filteredNodes[this.selectedIndex]?.node.entry.id ?? this.lastSelectedId
  }

  setSearch(query: string) {
    this.searchQuery = query
    this.applyFilter()
  }

  // The rows in view, and the "(i/n)" line under them.
  render(): { rows: Row[]; status: string } {
    if (this.filteredNodes.length === 0) {
      return { rows: [], status: `  (0/0)${this.getStatusLabels()}` }
    }
    const startIndex = Math.max(
      0,
      Math.min(this.selectedIndex - Math.floor(this.maxVisibleLines / 2), this.filteredNodes.length - this.maxVisibleLines),
    )
    const endIndex = Math.min(startIndex + this.maxVisibleLines, this.filteredNodes.length)
    const rows: Row[] = []
    for (let i = startIndex; i < endIndex; i++) {
      const flatNode = this.filteredNodes[i]!
      const entry = flatNode.node.entry
      const isSelected = i === this.selectedIndex
      const displayIndent = this.multipleRoots ? Math.max(0, flatNode.indent - 1) : flatNode.indent
      const connector = flatNode.showConnector && !flatNode.isVirtualRootChild ? (flatNode.isLast ? '└─ ' : '├─ ') : ''
      const connectorPosition = connector ? displayIndent - 1 : -1
      const totalChars = displayIndent * 3
      const prefixChars: string[] = []
      for (let c = 0; c < totalChars; c++) {
        const level = Math.floor(c / 3)
        const posInLevel = c % 3
        const gutter = flatNode.gutters.find(g => g.position === level)
        if (gutter) prefixChars.push(posInLevel === 0 ? (gutter.show ? '│' : ' ') : ' ')
        else if (connector && level === connectorPosition) {
          if (posInLevel === 0) prefixChars.push(flatNode.isLast ? '└' : '├')
          else if (posInLevel === 1) prefixChars.push('─')
          else prefixChars.push(' ')
        } else prefixChars.push(' ')
      }
      const prefix: Run[] = [{ text: prefixChars.join(''), tone: 'dim' }]
      if (this.activePathIds.has(entry.id)) prefix.push({ text: '• ', tone: 'accent' })
      const body: Run[] = []
      if (flatNode.node.label) body.push({ text: `[${flatNode.node.label}] `, tone: 'warning' })
      if (this.showLabelTimestamps && flatNode.node.label && flatNode.node.labelTimestamp) {
        body.push({ text: `${formatLabelTimestamp(flatNode.node.labelTimestamp)} `, tone: 'muted' })
      }
      body.push(...entryDisplayRuns(entry))
      rows.push({
        id: entry.id,
        isSelected,
        gutter: [isSelected ? { text: '› ', tone: 'accent' } : { text: '  ' }],
        prefix,
        body,
      })
    }
    return { rows, status: `  (${this.selectedIndex + 1}/${this.filteredNodes.length})${this.getStatusLabels()}` }
  }
}

export function entryDisplayRuns(entry: Entry): Run[] {
  switch (entry.kind) {
    case 'user':
      return [{ text: 'user: ', tone: 'accent' }, { text: normalize(entry.text.slice(0, 200)) }]
    case 'assistant': {
      const text = normalize(entry.text.slice(0, 200))
      if (text) return [{ text: 'assistant: ', tone: 'success' }, { text }]
      if (entry.isError) return [{ text: 'assistant: ', tone: 'success' }, { text: '(error)', tone: 'error' }]
      return [{ text: 'assistant: ', tone: 'success' }, { text: '(no content)', tone: 'muted' }]
    }
    case 'summary':
      return [{ text: '[branch summary]: ', tone: 'warning' }, { text: normalize(entry.text) }]
    case 'compaction':
      return [{ text: `[compaction: ${Math.round((entry.tokensBefore ?? 0) / 1000)}k tokens]`, tone: 'borderAccent' }]
    default:
      return []
  }
}

export function formatLabelTimestamp(timestamp: string): string {
  const date = new Date(timestamp)
  const now = new Date()
  const hours = date.getHours().toString().padStart(2, '0')
  const minutes = date.getMinutes().toString().padStart(2, '0')
  const time = `${hours}:${minutes}`
  if (date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth() && date.getDate() === now.getDate()) {
    return time
  }
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (date.getFullYear() === now.getFullYear()) return `${month}/${day} ${time}`
  const year = date.getFullYear().toString().slice(-2)
  return `${year}/${month}/${day} ${time}`
}
