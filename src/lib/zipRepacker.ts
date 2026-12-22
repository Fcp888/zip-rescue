import { check, EFS, equal, utf8, writeRecords } from './binary'
import { audit, defaults, type Row } from './zipAudit'
import { inspectZip } from './zipInspector'

export function verifyZip(buffer: ArrayBuffer, expected: Row[]) {
  const actual = inspectZip(buffer)
  check(actual.length === expected.length, 'verify')
  const checked = audit(actual, { ...defaults('utf-8'), strip: false, nfc: false, resolve: false })
  checked.forEach(({ entry: e, name, blocked, locked }, i) => {
    const { entry: source, output } = expected[i]
    check(
      !blocked &&
        !locked &&
        e.flags === EFS &&
        name === output &&
        e.size === source.size &&
        e.crc === source.crc &&
        e.compressedSize === source.compressedSize &&
        e.method === source.method &&
        e.directory === source.directory &&
        e.time === source.time &&
        e.date === source.date &&
        equal(e.payload, source.payload),
      'verify',
    )
  })
}

export function repack(rows: Row[]) {
  const keep = rows.filter((row) => row.output !== null)
  check(keep.length, 'unsafe')
  const result = writeRecords(
    keep.map(({ entry, output, blocked, locked }) => {
      check(!blocked && !locked && !entry.encrypted && !entry.symlink && output, 'unsafe')
      // Discard descriptor flags, legacy extras, special mode bits and stale comments.
      const mode = entry.directory ? 0x41ed : 0x81a4
      return {
        ...entry,
        flags: EFS,
        raw: utf8.encode(output),
        madeBy: 0x0314,
        attributes: mode * 65536 + (entry.directory ? 16 : 0),
      }
    }),
  )
  verifyZip(result.buffer, keep)
  return result
}
