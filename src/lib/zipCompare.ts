import { equal } from './binary'
import { decode, nameEncoding, type Encoding } from './encoding'
import { isJunk } from './zipAudit'
import type { Entry } from './zipInspector'

export type Archive = {
  name: string
  entries: readonly Entry[]
  encoding: Encoding
  overrides?: ReadonlyMap<number, Encoding>
}

export const statuses = ['added', 'removed', 'changed', 'metadata_only', 'unchanged'] as const
export type Status = (typeof statuses)[number]

// Only copy fields that can appear in a report. Even a raw name view retains the ZIP buffer.
function header(entry: Entry | undefined, archive: Archive) {
  if (!entry) return null
  const { id, efs, crc, size, date, time } = entry
  const encoding = nameEncoding(entry, archive.encoding, archive.overrides?.get(id))
  return { id, encoding, efs, crc32: crc.toString(16).padStart(8, '0'), size, date, time }
}
export type Header = NonNullable<ReturnType<typeof header>>
export type ComparisonRow = {
  path: string
  status: Status
  base: Header | null
  target: Header | null
  baseCount: number
  targetCount: number
  rawNameChanged: boolean
}

function group(archive: Archive, nfc: boolean, ignoreJunk: boolean) {
  const groups = new Map<string, Entry[]>()
  for (const entry of archive.entries) {
    const name = decode(entry, archive.encoding, archive.overrides?.get(entry.id))
    const path = nfc ? name.normalize('NFC') : name
    if (ignoreJunk && isJunk(path)) continue
    const group = groups.get(path)
    if (group) group.push(entry)
    else groups.set(path, [entry])
  }
  return groups
}

const contentKey = (e: Entry) => [e.size, e.crc].join('/')
const exactKey = (e: Entry) =>
  [contentKey(e), e.date, e.time, e.efs, String.fromCharCode(...e.raw)].join('/')

// Reserve exact matches before pairing by size/CRC. Queue indices, not paths or
// entry IDs, so every occurrence survives and even a large duplicate group is linear.
function pairDuplicates(a: Entry[], b: Entry[]) {
  const matches = new Map<number, Entry>()
  const used = new Set<number>()
  for (const key of [exactKey, contentKey]) {
    const buckets = new Map<string, number[]>()
    for (let j = b.length - 1; j >= 0; j--) {
      if (used.has(j)) continue
      const k = key(b[j])
      const bucket = buckets.get(k)
      if (bucket) bucket.push(j)
      else buckets.set(k, [j])
    }
    a.forEach((e, i) => {
      if (matches.has(i)) return
      const j = buckets.get(key(e))?.pop()
      if (j !== undefined) {
        matches.set(i, b[j])
        used.add(j)
      }
    })
  }
  const remaining = b.filter((_, j) => !used.has(j))
  let next = 0
  const ordered = a.map((_, i) => matches.get(i) ?? remaining[next++])
  return ordered.concat(remaining.slice(next))
}

export function compareArchives(
  base: Archive,
  target: Archive,
  { nfc = true, ignoreJunk = false } = {},
) {
  const left = group(base, nfc, ignoreJunk)
  const right = group(target, nfc, ignoreJunk)
  const rows: ComparisonRow[] = []
  const summary = { added: 0, removed: 0, changed: 0, metadata_only: 0, unchanged: 0 }
  for (const path of new Set([...left.keys(), ...right.keys()])) {
    const a = left.get(path) ?? []
    const b = right.get(path) ?? []
    const count = Math.max(a.length, b.length)
    const paired = count > 1 && a.length && b.length ? pairDuplicates(a, b) : b
    for (let i = 0; i < count; i++) {
      const x = a[i],
        y = paired[i]
      const rawNameChanged = !!x && !!y && !equal(x.raw, y.raw)
      let status: Status
      if (!x) status = 'added'
      else if (!y) status = 'removed'
      else if (x.crc !== y.crc || x.size !== y.size) status = 'changed'
      else if (rawNameChanged || x.efs !== y.efs || x.date !== y.date || x.time !== y.time)
        status = 'metadata_only'
      else status = 'unchanged'
      summary[status]++
      rows.push({
        path,
        status,
        base: header(x, base),
        target: header(y, target),
        baseCount: a.length,
        targetCount: b.length,
        rawNameChanged,
      })
    }
  }
  return {
    schemaVersion: 1,
    basis: 'ZIP headers only: CRC32 and uncompressed size. File contents are not verified.',
    base: { name: base.name, encoding: base.encoding },
    target: { name: target.name, encoding: target.encoding },
    options: { nfc, ignoreJunk },
    summary,
    rows,
  }
}
export type Comparison = ReturnType<typeof compareArchives>
