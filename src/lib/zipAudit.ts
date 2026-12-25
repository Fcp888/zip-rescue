import { MAX_NAMES, MAX_PATH, utf8 } from './binary'
import { decode, type Encoding } from './encoding'
import type { Entry } from './zipInspector'

const MAX_DEPTH = 64
const MAX_SEPARATORS = 100000

export type Issue =
  | 'junk'
  | 'traversal'
  | 'absolute'
  | 'drive'
  | 'windows'
  | 'device'
  | 'duplicate'
  | 'collision'
  | 'symlink'
  | 'encrypted'
  | 'ratio'
  | 'unsupported'
  | 'lossy'
  | 'shadow'
const device = /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i
const invalid = /[\x00-\x1f<>:"|?*\x7f\u202a-\u202e\u2066-\u2069]/g
const junk = /^(?:__MACOSX|\.DS_Store|Thumbs\.db|desktop\.ini|\._.*|~\$.*)$/i
const drive = /^[a-z]:/i
const fold = (s: string) => s.normalize('NFC').toUpperCase().normalize('NFC')
const withoutSlash = (s: string) => s.replace(/\/$/, '')

export function isJunk(path: string) {
  return path.split(/[\\/]/).some((s) => junk.test(s))
}

export function pathIssues(path: string): Issue[] {
  const issues: Issue[] = []
  const parts = withoutSlash(path).split(/[\\/]/)
  if (parts.includes('..')) issues.push('traversal')
  if (/^[\\/]/.test(path)) issues.push('absolute')
  if (drive.test(path)) issues.push('drive')
  if (path.includes('\\') || parts.some((s) => !s || /[. ]$/.test(s) || s.search(invalid) >= 0))
    issues.push('windows')
  if (parts.some((s) => device.test(s))) issues.push('device')
  return issues
}

function clean(path: string, directory: boolean) {
  const parts = path
    .replace(drive, '')
    .split(/[\\/]/)
    .map((s) => s.replace(invalid, '_').replace(/[. ]+$/, ''))
    .filter(Boolean)
  return (
    (parts.map((s) => (device.test(s) ? '_' + s : s)).join('/') || '_') + (directory ? '/' : '')
  )
}
export interface Options {
  encoding: Encoding
  nfc: boolean
  strip: boolean
  sanitize: boolean
  resolve: boolean
  overrides: Map<number, Encoding>
  excluded: Set<number>
}
export function defaults(encoding: Encoding): Options {
  return {
    encoding,
    nfc: true,
    strip: true,
    sanitize: false,
    resolve: true,
    overrides: new Map(),
    excluded: new Set(),
  }
}
export interface Row {
  entry: Entry
  name: string
  issues: Issue[]
  output: string | null
  locked: boolean
  blocked: boolean
  numbered: boolean
}

function markConflicts(rows: Row[]) {
  const seen = new Map<string, Row>()
  const exact = new Map<string, Row>()
  const parents = new Map<string, Row>()
  const flag = (a: Row, b: Row, kind: Issue) => {
    for (const r of [a, b]) if (!r.issues.includes(kind)) r.issues.push(kind)
  }
  for (const row of rows) {
    const name = withoutSlash(row.name.replaceAll('\\', '/')),
      key = fold(name)
    const same = exact.get(row.name),
      previous = seen.get(key)
    if (same) flag(same, row, 'duplicate')
    if (previous && previous.name !== row.name) flag(previous, row, 'collision')
    seen.set(key, previous ?? row)
    exact.set(row.name, row)
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      const parent = key.slice(0, i)
      parents.set(parent, row)
      const file = seen.get(parent)
      if (file && !file.entry.directory) flag(file, row, 'collision')
    }
    const child = parents.get(key)
    if (child && !row.entry.directory) flag(child, row, 'collision')
  }
}

// Move an entire subtree when two directory spellings would merge on extraction.
// Reserve implicit directories before assigning files, even if a child appears later.
function assign(rows: Row[], resolve: boolean) {
  const dirs = new Set<string>(),
    used = new Set<string>(),
    counters = new Map<string, number>()
  const aliases = new Map<string, string>()
  for (const row of rows) {
    const { output } = row
    if (output === null) continue
    let parent = '',
      start = 0
    for (let i = output.indexOf('/'); i >= 0; i = output.indexOf('/', i + 1)) {
      const original = output.slice(0, i + 1)
      const base = parent + output.slice(start, i)
      let mapped = aliases.get(original)
      if (mapped === undefined) {
        mapped = base
        const key = fold(base)
        let number = counters.get(key) ?? 2
        while (dirs.has(fold(mapped))) {
          mapped = base + '_' + number++
        }
        counters.set(key, number)
        aliases.set(original, mapped)
        dirs.add(fold(mapped))
      }
      if (mapped !== base) {
        if (!row.issues.includes('collision')) row.issues.push('collision')
        if (!resolve) row.blocked = true
        else row.numbered = true
      }
      parent = mapped + '/'
      start = i + 1
    }
    if (resolve) row.output = parent + output.slice(start)
  }
  counters.clear()
  for (const row of rows) {
    if (row.output === null) continue
    const dir = row.entry.directory,
      base = withoutSlash(row.output),
      key = fold(base)
    let name = base,
      candidate = key
    let number = counters.get(key) ?? 2
    const dot = base.lastIndexOf('.')
    const cut = !dir && dot > base.lastIndexOf('/') + 1 ? dot : base.length
    while (
      used.has(candidate) ||
      (!dir && dirs.has(candidate)) ||
      (dir && candidate !== key && dirs.has(candidate))
    ) {
      if (!row.issues.includes('duplicate') && !row.issues.includes('collision'))
        row.issues.push('collision')
      if (!resolve) {
        row.blocked = true
        break
      }
      name = base.slice(0, cut) + '_' + number++ + base.slice(cut)
      row.numbered = true
      candidate = fold(name)
    }
    counters.set(key, number)
    used.add(candidate)
    row.output = name + (dir ? '/' : '')
  }
}

export function audit(entries: Entry[], o: Options): Row[] {
  const rows = entries.map((entry): Row => {
    const { id, encrypted, symlink, size, method, compressedSize, flags, directory, unicode } =
      entry
    const name = decode(entry, o.encoding, o.overrides.get(id))
    const path = o.nfc ? name.normalize('NFC') : name
    const issues = pathIssues(path)
    // Audit alternate names too. A Unicode hint can hide a traversal in the legacy header.
    const fallback = decode(entry, o.encoding, entry.efs ? 'utf-8' : o.encoding)
    if ([fallback, unicode].some((s) => s !== undefined && s !== name && pathIssues(s).length))
      issues.push('shadow')
    if (isJunk(path)) issues.push('junk')
    if (symlink) issues.push('symlink')
    if (encrypted) issues.push('encrypted')
    if (size > 10 * 1024 ** 2 && size > 100 * compressedSize) issues.push('ratio')
    if (
      !encrypted &&
      (![0, 8].includes(method) ||
        (flags & ~0x80e) !== 0 ||
        (method === 0 && size !== compressedSize) ||
        (directory && size > 0))
    )
      issues.push('unsupported')
    if (name.includes('\ufffd')) issues.push('lossy')
    const locked = symlink || encrypted || issues.includes('unsupported')
    const omit = locked || o.excluded.has(id) || (o.strip && issues.includes('junk'))
    const output = omit
      ? null
      : o.sanitize
        ? clean(path, directory)
        : path + (directory && !path.endsWith('/') ? '/' : '')
    return {
      entry,
      name,
      issues,
      output,
      locked,
      numbered: false,
      blocked:
        output !== null &&
        (issues.includes('lossy') ||
          !!pathIssues(output).length ||
          output.endsWith('/') !== directory),
    }
  })
  markConflicts(rows)
  assign(rows, o.resolve)
  let budget = MAX_NAMES
  let remainingSeparators = MAX_SEPARATORS
  for (const row of rows) {
    if (row.output === null) continue
    const encoded = utf8.encode(row.output)
    let depth = 0
    for (const b of encoded) if (b === 47 || b === 92) depth++
    budget -= encoded.length
    remainingSeparators -= depth
    if (encoded.length > MAX_PATH || depth > MAX_DEPTH || budget < 0 || remainingSeparators < 0)
      row.blocked = true
  }
  return rows
}
