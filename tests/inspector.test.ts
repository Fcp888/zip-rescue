import { expect, it } from 'vitest'
import { crc32, EFS, utf8, writeRecords, ZipError } from '../src/lib/binary'
import { inspectZip } from '../src/lib/zipInspector'
import { decode, available, rankEncodings } from '../src/lib/encoding'
import { demoZip } from '../src/lib/demo'
import { archives, fixture, hint, record } from './fixtures'

it('matches the CRC-32 check vector', () =>
  expect(crc32(utf8.encode('123456789'))).toBe(0xcbf43926))
it('preserves raw GBK bytes and ranks the demo without EFS', () => {
  const entries = inspectZip(demoZip().buffer)
  expect(entries).toHaveLength(9)
  expect(entries[0].efs).toBe(false)
  expect(entries[0].raw.slice(0, 4)).toEqual(new Uint8Array([207, 238, 196, 191]))
  const scores = rankEncodings(entries)
  expect(scores[0].key).toMatch(/^gb/)
  expect(scores[0].sample).toEqual('项目资料/设计说明.txt')
  expect(scores.find((s) => s.key === 'utf-8')?.invalid).toBe(3)
})
it.each([
  ['gbk', [214, 208, 206, 196], '中文'],
  ['gb18030', [214, 208, 206, 196], '中文'],
  ['big5', [193, 99, 197, 233], '繁體'],
  ['shift_jis', [147, 250, 150, 123, 140, 234], '日本語'],
  ['euc-kr', [199, 209, 177, 185], '한국'],
  ['ibm866', [143, 224, 168, 162, 165, 226], 'Привет'],
  ['windows-1252', [128, 233], '€é'],
  ['cp437', [130, 196, 234], 'é─Ω'],
] as const)('decodes %s', (key, raw, expected) => {
  expect(available).toContain(key)
  expect(decode(inspectZip(fixture(record([...raw])).buffer)[0], key)).toBe(expected)
})
it('keeps EFS ahead of hints and global guesses, unless explicitly overridden', () => {
  const e = record('日本語', { flags: EFS })
  const [entry] = inspectZip(fixture(e, hint(e.raw, 'alias')).buffer)
  expect(decode(entry, 'gbk')).toBe('日本語')
  expect(decode(entry, 'gbk', 'cp437')).not.toBe('日本語')
  expect(rankEncodings([entry])[0].score).toBeNull()
})
it.each(['local', 'central', 'both'])('reads valid 0x7075 from %s', (source) => {
  const e = record('a'),
    h = hint(e.raw, '资料.txt')
  const [entry] = inspectZip(
    fixture(e, source === 'central' ? undefined : h, source === 'local' ? undefined : h).buffer,
  )
  expect(decode(entry, 'cp437')).toBe('资料.txt')
  expect(decode(entry, 'cp437', 'utf-8')).toBe('a')
})
it.each([4, 5, 9])('ignores invalid hint version, CRC or UTF-8 at %i', (pos) => {
  const e = record('orig'),
    h = hint(e.raw, 'data')
  h[pos] = 255
  expect(inspectZip(fixture(e, h).buffer)[0].unicode).toBeUndefined()
})
it('rejects contradictory Unicode names', () => {
  const e = record('a')
  expect(() => inspectZip(fixture(e, hint(e.raw, 'x'), hint(e.raw, 'y')).buffer)).toThrow('format')
})
it('accepts empty ZIP and EOCD comments containing a signature', () => {
  expect(inspectZip(archives())).toEqual([])
  const a = new Uint8Array(archives('a')),
    b = new Uint8Array(a.length + 42)
  b.set(a)
  b[a.length - 2] = 42
  b.set([80, 75, 5, 6], a.length)
  expect(inspectZip(b.buffer)).toHaveLength(1)
})
it.each(['plain', 'signed'] as const)('accepts and checks %s descriptor', (kind) => {
  const e = record('x', { method: 8 }),
    bytes = fixture(e, undefined, undefined, kind)
  const [item] = inspectZip(bytes.buffer)
  expect(item.flags).toBe(8)
  expect(item.dataOffset).toBe(31)
  expect(item.time).toBe(e.time)
  expect(item.date).toBe(e.date)
  bytes[item.dataOffset + item.compressedSize + (kind === 'signed' ? 4 : 0)] ^= 1
  expect(() => inspectZip(bytes.buffer)).toThrow('format')
})
it.each([0, 6, 8, 14, 18, 22, 26, 28, 30])('rejects inconsistent LFH at %i', (i) => {
  const b = new Uint8Array(archives('a'))
  b[i] ^= 1
  expect(() => inspectZip(b.buffer)).toThrow('format')
})
it('rejects every truncation without leaking DataView exceptions', () => {
  const b = fixture(record('abc'))
  for (let i = 0; i < b.length; i++)
    expect(() => inspectZip(b.slice(0, i).buffer)).toThrow(ZipError)
})
it('rejects two entries pointing at the same payload', () => {
  const buf = archives('a', 'a'),
    v = new DataView(buf)
  const start = v.getUint32(buf.byteLength - 6, true)
  v.setUint32(start + 47 + 42, 0, true)
  expect(() => inspectZip(buf)).toThrow('format')
})
it.each([
  [4, 1, 'split'],
  [6, 1, 'split'],
  [8, 0, 'split'],
  [10, 65535, 'zip64'],
  [12, 0, 'format'],
  [16, 1, 'format'],
] as const)('checks EOCD at %i', (where, value, reason) => {
  const b = archives('name')
  new DataView(b).setUint16(b.byteLength - 22 + where, value, true)
  expect(() => inspectZip(b)).toThrow(reason)
})
it('rejects ZIP64 extras even without sentinel sizes', () => {
  expect(() => inspectZip(fixture(record('a'), Buffer.from([1, 0, 0, 0])).buffer)).toThrow('zip64')
})
it('rejects malformed extra lengths', () => {
  expect(() => inspectZip(fixture(record('a'), Buffer.from([2, 0, 1, 0])).buffer)).toThrow('format')
})
it('rejects excessive path length', () =>
  expect(() => writeRecords([record('x'.repeat(4097))])).toThrow('limit'))
