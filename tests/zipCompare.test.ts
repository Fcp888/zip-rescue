import { expect, it } from 'vitest'
import { EFS, MAX_ENTRIES, writeRecords, type RecordData } from '../src/lib/binary'
import { compareMarkdown, comparisonCells } from '../src/lib/compareReport'
import { compareArchives, type Archive } from '../src/lib/zipCompare'
import { inspectZip } from '../src/lib/zipInspector'
import type { Translate } from '../src/messages'
import { fixture, hint, record } from './fixtures'

const en: Translate = (_, english) => english
const archive = (...records: RecordData[]): Archive => ({
  entries: inspectZip(writeRecords(records).buffer),
  name: 'test.zip',
  encoding: 'utf-8',
})

it.each([
  ['gbk', [0xce, 0xc4, 0xbc, 0xfe], '文件', 'GBK'],
  ['shift_jis', [0x82, 0xa0], 'あ', 'Shift-JIS'],
  ['cp437', [0x82], 'é', 'CP437'],
] as const)(
  'matches %s against UTF-8/EFS using only filename and header data',
  (encoding, bytes, path, label) => {
    const a = { ...archive(record([...bytes])), encoding }
    const b = archive(record(path, { flags: EFS, method: 8 }))
    const report = compareArchives(a, b)
    expect(report.rows).toHaveLength(1)
    expect(report.rows[0]).toMatchObject({
      status: 'metadata_only',
      path,
      rawNameChanged: true,
      base: { encoding, efs: false },
      target: { encoding: 'utf-8', efs: true },
    })
    expect(comparisonCells(report.rows[0], en).encoding).toBe(label + '/no-EFS → UTF-8/EFS')
    expect(compareArchives(b, a).summary.metadata_only).toBe(1)
  },
)

it('obeys Unicode path hints, EFS and per-entry overrides on both sides', () => {
  const item = record('alias')
  const a = { ...archive(), entries: inspectZip(fixture(item, hint(item.raw, 'é')).buffer) }
  const b: Archive = {
    ...archive(record([130], { flags: EFS })),
    overrides: new Map([[0, 'cp437']]),
  }
  expect(compareArchives(a, b).rows[0]).toMatchObject({
    path: 'é',
    status: 'metadata_only',
    base: { encoding: '0x7075' },
    target: { encoding: 'cp437', efs: true },
  })
  expect(compareArchives({ ...a, overrides: new Map([[0, 'utf-8']]) }, b).summary).toMatchObject({
    removed: 1,
    added: 1,
  })
})

it('normalizes macOS decompositions without folding case or changing input bytes', () => {
  const a = archive(record('cafe\u0301/猫'), record('Case'))
  const b = archive(record('café/猫'), record('case'))
  const report = compareArchives(a, b)
  expect(report.rows[0]).toMatchObject({
    path: 'café/猫',
    status: 'metadata_only',
    rawNameChanged: true,
  })
  expect(report.summary).toMatchObject({ added: 1, removed: 1, metadata_only: 1 })
  expect(compareArchives(a, b, { nfc: false }).summary).toMatchObject({
    added: 2,
    removed: 2,
    metadata_only: 0,
  })
})

it('classifies CRC-only, size-only, additions and removals by direction, ignoring compression', () => {
  const a = archive(record('crc', {}, 'xx'), record('size'), record('gone'), record('same'))
  const b = archive(
    record('crc', { flags: EFS }, 'xy'),
    record('size', { size: 999 }),
    record('new'),
    record('same', { method: 8 }),
  )
  const { summary, rows } = compareArchives(a, b)
  expect(summary).toEqual({ added: 1, removed: 1, changed: 2, unchanged: 1, metadata_only: 0 })
  expect(rows.map((r) => [r.path, r.status])).toEqual([
    ['crc', 'changed'],
    ['size', 'changed'],
    ['gone', 'removed'],
    ['same', 'unchanged'],
    ['new', 'added'],
  ])
  expect(rows[2].target).toBeNull()
  expect(rows[4].base).toBeNull()
  expect(comparisonCells(rows[1], en).size).toBe('14 → 999')
  expect(comparisonCells(rows[0], en).crc).toMatch(/^[0-9a-f]{8} → [0-9a-f]{8}$/)
})

it.each([{ flags: EFS }, { date: 0x5401 }, { time: 7 }])(
  'detects isolated EFS and DOS changes %j',
  (props) => {
    const row = compareArchives(archive(record('a')), archive(record('a', props))).rows[0]
    expect(row).toMatchObject({ status: 'metadata_only', rawNameChanged: false })
    if (!props.flags) expect(comparisonCells(row, en).notes).toContain('DOS')
  },
)

it('reserves exact duplicate matches first, then equal content, then pairs residuals in order', () => {
  const a = archive(
    record('e\u0301'),
    record('é'),
    record('é', {}, 'A'),
    record('é', {}, 'B'),
    record('é', {}, 'C'),
  )
  const b = archive(
    record('é', {}, 'B'),
    record('é', { flags: EFS }),
    record('é'),
    record('é', {}, 'D'),
  )
  const { rows } = compareArchives(a, b)
  expect(rows.map((r) => [r.base?.id, r.target?.id, r.status])).toEqual([
    [0, 1, 'metadata_only'],
    [1, 2, 'unchanged'],
    [2, 3, 'changed'],
    [3, 0, 'unchanged'],
    [4, undefined, 'removed'],
  ])
  expect(rows.every((r) => r.baseCount === 5 && r.targetCount === 4)).toBe(true)
  expect(comparisonCells(rows[0], en).notes).toContain('A×5 / B×4')
  const reverse = compareArchives(b, a)
  expect(reverse.summary).toEqual({
    unchanged: 2,
    metadata_only: 1,
    changed: 1,
    added: 1,
    removed: 0,
  })
  expect(new Set(reverse.rows.map((r) => r.target?.id)).size).toBe(5)
})

it('preserves every one-sided occurrence and recognizes reordered duplicate groups', () => {
  const a = archive(...['a', 'b', 'a'].map((s) => record('__proto__', {}, s)))
  const b = archive(...['b', 'a', 'a'].map((s) => record('__proto__', {}, s)))
  expect(compareArchives(a, b).summary.unchanged).toBe(3)
  expect(compareArchives(a, archive()).summary.removed).toBe(3)
  expect(compareArchives(archive(), b).summary.added).toBe(3)
  expect(compareArchives(archive(), archive()).rows).toEqual([])
})

it('accounts for every occurrence at the classic inspector entry limit', () => {
  const zip = writeRecords(Array(MAX_ENTRIES).fill(record('x')))
  const a = { ...archive(), entries: inspectZip(zip.buffer) }
  const b = { ...a, entries: a.entries.slice(1) }
  const { rows, summary } = compareArchives(a, b)
  expect(summary.unchanged).toBe(MAX_ENTRIES - 1)
  expect(summary.removed).toBe(1)
  expect(new Set(rows.flatMap((r) => (r.target ? [r.target.id] : []))).size).toBe(MAX_ENTRIES - 1)
})

it('applies the same junk policy on both sides and preserves non-junk lookalikes', () => {
  const a = archive(record('sub/__MACOSX/aa'), record('Thumbs.db'), record('._x'), record('~$x'))
  const b = archive(record('.DS_Store'), record('x\\desktop.ini'), record('Thumbs.db.txt'))
  expect(compareArchives(a, b).summary).toMatchObject({ removed: 4, added: 3 })
  const filtered = compareArchives(a, b, { ignoreJunk: true })
  expect(filtered.rows.map((r) => r.path)).toEqual(['Thumbs.db.txt'])
  expect(compareMarkdown(filtered, en)).not.toContain('.DS_Store')
})

it('never reads payloads even with misleading headers and emits only report fields', () => {
  const a = archive(record('a', {}, 'PRIVATE CONTENT'))
  const b = archive(record('a', { crc: a.entries[0].crc }, 'DIFFERENT BYTES'))
  for (const entry of [...a.entries, ...b.entries]) {
    Object.defineProperty(entry, 'payload', {
      get() {
        throw new Error('payload read')
      },
    })
  }
  const report = compareArchives(a, b)
  expect(report.summary.unchanged).toBe(1)
  for (const output of [JSON.stringify(report), compareMarkdown(report, en)])
    expect(output).not.toMatch(/PRIVATE CONTENT|DIFFERENT BYTES|payload|"raw"|dataOffset/)
  expect(report.basis).toContain('CRC32')
})

it('escapes Markdown syntax, HTML, table separators and control characters in paths and ZIP names', () => {
  const bad = 'a\\|\x60\x60\x60\r\n# title\u202e<img> ![x](https://example.org) &amp;'
  const report = compareArchives(
    { ...archive(record(bad)), name: bad },
    { ...archive(), name: 'b|\x60.zip' },
  )
  const md = compareMarkdown(report, en)
  expect(md).not.toMatch(/\x60|<img>|!\[x\]|\u202e|\r|https:/)
  expect(md).toContain('&#124;&#96;')
  expect(md).toContain('&#92;u000a')
  expect(md.split('\n').filter((line) => line.startsWith('|'))).toHaveLength(3)
  expect(md.trimEnd().split('\n').at(-1)?.split('|')).toHaveLength(8)
  expect(JSON.parse(JSON.stringify(report)).rows[0].path).toBe(bad)
})
