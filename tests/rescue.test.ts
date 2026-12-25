import { expect, it } from 'vitest'
import { inflateRawSync, crc32 } from 'node:zlib'
import { EFS, writeRecords } from '../src/lib/binary'
import { audit, defaults, pathIssues, type Options } from '../src/lib/zipAudit'
import { inspectZip } from '../src/lib/zipInspector'
import { repack, verifyZip } from '../src/lib/zipRepacker'
import { demoZip } from '../src/lib/demo'
import { archives, fixture, hint, record } from './fixtures'

const plan = (buf: ArrayBuffer, opts: Partial<Options> = {}) =>
  audit(inspectZip(buf), { ...defaults('utf-8'), ...opts })
it.each(['__MACOSX/x', 'folder/.DS_Store', '._abc', 'Thumbs.db', 'desktop.INI', 'docs/~$a.docx'])(
  'removes %s only if selected',
  (name) => {
    const buffer = archives(name)
    expect(plan(buffer)[0].output).toBeNull()
    expect(plan(buffer, { strip: false })[0].output).toBe(name)
  },
)
it.each([
  ['../evil.txt', 'traversal', 'evil.txt'],
  ['a/..\\b', 'traversal', 'a/b'],
  ['/etc/test', 'absolute', 'etc/test'],
  ['\\server\\share', 'absolute', 'server/share'],
  ['C:\\secret', 'drive', 'secret'],
  ['e:tmp', 'drive', 'tmp'],
  ['CON.txt', 'device', '_CON.txt'],
  ['x/nul', 'device', 'x/_nul'],
  ['AUX', 'device', '_AUX'],
  ['com2.dat', 'device', '_com2.dat'],
  ['lpt¹', 'device', '_lpt¹'],
  ['prn.', 'device', '_prn'],
  ['bad:|?<>*"', 'windows', 'bad_______'],
  ['dir/a. ', 'windows', 'dir/a'],
  ['x\0.txt', 'windows', 'x_.txt'],
  ['a//b', 'windows', 'a/b'],
  ['x\u202egpj', 'windows', 'x_gpj'],
])('blocks and repairs %s', (name, issue, safe) => {
  const b = archives(name),
    rows = plan(b)
  expect(rows[0].issues).toContain(issue)
  expect(() => repack(rows)).toThrow('unsafe')
  const fixed = plan(b, { sanitize: true })
  expect(fixed[0].output).toEqual(safe)
  expect(pathIssues(safe)).toEqual([])
  expect(inspectZip(repack(fixed).buffer)[0].efs).toBe(true)
})
it('flags both original and post-sanitization collisions and avoids reserved suffixes', () => {
  const b = archives('Report.txt', 'report_2.txt', 'report.txt', 'Report.txt', '../report.txt')
  const rows = plan(b, { sanitize: true })
  expect(rows[0].issues).toEqual(expect.arrayContaining(['collision', 'duplicate']))
  expect(rows.map((r) => r.output)).toEqual([
    'Report.txt',
    'report_2.txt',
    'report_3.txt',
    'Report_4.txt',
    'report_5.txt',
  ])
  expect(() => repack(plan(b, { resolve: false, sanitize: true }))).toThrow('unsafe')
})
it('keeps implicit directories usable', () => {
  const rows = plan(archives('a', 'A/x', 'a_2/y', '.env', '.env'))
  expect(rows.map((r) => r.output)).toEqual(['a_3', 'A/x', 'a_2/y', '.env', '.env_2'])
  repack(rows)
})
it('renames parent directories consistently across descendants', () => {
  const b = archives('Docs/a', 'docs/b', 'docs/sub/c', 'Docs/', 'docs/')
  const rows = plan(b)
  expect(rows.map((r) => r.output)).toEqual([
    'Docs/a',
    'docs_2/b',
    'docs_2/sub/c',
    'Docs/',
    'docs_2/',
  ])
  expect(plan(b, { resolve: false })[1].blocked).toBe(true)
  repack(rows)
})
it('limits adversarial folder depth before creating the preview tree', () => {
  expect(() => plan(archives('a/'.repeat(65) + 'x'))).toThrow('limit')
})
it('preserves explicit directories and empty files', () => {
  const b = writeRecords([record('dir/', {}, ''), record('dir/x', {}, '')])
  expect(inspectZip(repack(plan(b.buffer)).buffer).map((e) => e.directory)).toEqual([true, false])
})
it('handles NFD toggle and canonical collisions', () => {
  const b = archives('cafe\u0301/한', 'café/한')
  expect(plan(b)[0].output).toBe('café/한')
  expect(plan(b, { nfc: false }).map((r) => r.output)).toEqual(['cafe\u0301/한', 'café_2/한'])
})
it('blocks replacement characters and supports mixed codecs by stable index', () => {
  const b = writeRecords([record([214, 208]), record([130]), record('田', { flags: EFS })]).buffer
  expect(plan(b)[0].blocked).toBeTruthy()
  const rows = plan(b, { encoding: 'gbk', overrides: new Map([[1, 'cp437']]) })
  expect(rows.map((r) => r.name)).toEqual(['中', 'é', '田'])
  repack(rows)
})
it('warns about alternate path hazards', () => {
  const e = record('../evil')
  expect(plan(fixture(e, hint(e.raw, 'alias')).buffer)[0].issues).toContain('shadow')
})
it.each([
  [{ flags: 1 }, 'encrypted'],
  [{ method: 99 }, 'encrypted'],
  [{ attributes: 0xa1ff0000 }, 'symlink'],
  [{ method: 93 }, 'unsupported'],
  [{ flags: 0x20 }, 'unsupported'],
] as const)('never exports %j', (props, kind) => {
  const [row] = plan(fixture(record('link', props)).buffer)
  expect(row.issues).toContain(kind)
  expect(row.locked).toBe(true)
  expect(() => repack([{ ...row, output: 'link' }])).toThrow('unsafe')
})
it('flags a real highly compressible DEFLATE stream and respects strict thresholds', () => {
  const e = record('data', { method: 8 }, '0'.repeat(11 * 1024 ** 2))
  expect(plan(fixture(e).buffer)[0].issues).toContain('ratio')
  for (const [size, length] of [
    [10 * 1024 ** 2, 1],
    [11000000, 110000],
  ]) {
    expect(
      plan(fixture({ ...e, size, payload: new Uint8Array(length) }).buffer)[0].issues,
    ).not.toContain('ratio')
  }
})
it('rescues demo, drops junk and respects manual exclusions', () => {
  const rows = plan(demoZip().buffer, { encoding: 'gbk', sanitize: true, excluded: new Set([1]) })
  const result = plan(repack(rows).buffer)
  expect(result.map((r) => r.name)).toEqual([
    '项目资料/设计说明.txt',
    '项目资料/预算表.csv',
    'Report.txt',
    'report_2.txt',
    'evil.txt',
  ])
  expect(result.every((r) => r.entry.efs && !r.issues.length)).toBe(true)
})
it('keeps stored and DEFLATE payloads, CRCs, sizes, timestamps and offsets', () => {
  const a = record('ä.txt', {}, 'hello'),
    b = record('猫.txt', { method: 8 }, '猫'.repeat(150))
  const rows = plan(writeRecords([a, b]).buffer)
  const zip = repack(rows),
    entries = inspectZip(zip.buffer)
  expect(entries[1].offset).toBe(30 + a.raw.length + a.payload.length)
  entries.forEach((e, i) => {
    const src = [a, b][i]
    expect([...e.payload]).toEqual([...src.payload])
    const plain = e.method === 8 ? inflateRawSync(e.payload) : e.payload
    expect(plain.length).toBe(src.size)
    expect(crc32(plain)).toBe(e.crc)
    expect(e.flags).toBe(EFS)
    expect(e.date).toBe(src.date)
    expect(e.time).toBe(src.time)
  })
})
it('drops stale 0x7075 and descriptors while rewriting both headers', () => {
  const e = record('old', { method: 8 }),
    h = hint(e.raw, '新')
  const out = inspectZip(repack(plan(fixture(e, h, h, 'signed').buffer)).buffer)[0]
  expect(out.unicode).toBeUndefined()
  expect(out.dataOffset).toBe(33)
  expect(out.flags).toBe(EFS)
})
it('catches payload tampering even when both header CRCs agree', () => {
  const rows = plan(archives('x')),
    out = repack(rows)
  out[31] ^= 1
  expect(() => verifyZip(out.buffer, rows)).toThrow('verify')
})
it('rejects a forged path, missing flag or entry count mismatch', () => {
  const rows = plan(archives('x'))
  for (const file of [record('../x', { flags: EFS }), record('x')]) {
    expect(() => verifyZip(fixture(file).buffer, rows)).toThrow('verify')
  }
  expect(() => verifyZip(archives(), rows)).toThrow('verify')
})
it('blocks entries exceeding UTF-8 byte length, total name budget or depth after audit transforms', () => {
  const base = inspectZip(archives('a'))[0]
  const gbkRaw = new Uint8Array(2800)
  for (let i = 0; i < gbkRaw.length; i += 2) {
    gbkRaw[i] = 0xd6
    gbkRaw[i + 1] = 0xd0
  }
  const expanded = audit([{ ...base, id: 0, raw: gbkRaw }], defaults('gbk'))
  expect(expanded[0].issues).not.toContain('lossy')
  expect(expanded[0].blocked).toBe(true)
  expect(() => repack(expanded)).toThrow('unsafe')

  const dirEntry = {
    ...base,
    id: 0,
    directory: true,
    size: 0,
    compressedSize: 0,
    efs: true,
    raw: new Uint8Array(4096).fill(97),
  }
  const overSingle = audit([dirEntry], defaults('utf-8'))
  expect(overSingle[0].output?.length).toBe(4097)
  expect(overSingle[0].blocked).toBe(true)
  expect(() => repack(overSingle)).toThrow('unsafe')

  const overDepth = audit(
    [{ ...base, id: 0, efs: true, raw: new TextEncoder().encode('a/'.repeat(65) + 'x') }],
    defaults('utf-8'),
  )
  expect(overDepth[0].blocked).toBe(true)

  const many = Array.from({ length: 520 }, (_, i) => ({
    ...base,
    id: i,
    efs: true,
    raw: new TextEncoder().encode(String(i).padStart(4, '0') + 'a'.repeat(4050)),
  }))
  const overTotal = audit(many, defaults('utf-8'))
  expect(overTotal[0].blocked).toBe(false)
  expect(overTotal.at(-1)?.blocked).toBe(true)
})
