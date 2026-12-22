import {
  CENTRAL,
  END,
  LOCAL,
  EFS,
  check,
  crc32,
  equal,
  MAX_BYTES,
  MAX_ENTRIES,
  MAX_NAMES,
  MAX_PATH,
  type RecordData,
} from './binary'

export interface Entry extends RecordData {
  id: number
  offset: number
  dataOffset: number
  compressedSize: number
  efs: boolean
  unicode?: string
  symlink: boolean
  directory: boolean
  encrypted: boolean
}

export function inspectZip(buffer: ArrayBuffer): Entry[] {
  const bytes = new Uint8Array(buffer),
    view = new DataView(buffer)
  const n = bytes.length
  check(n <= MAX_BYTES, 'limit')
  const u16 = (p: number) => view.getUint16(p, true)
  const u32 = (p: number) => view.getUint32(p, true)
  let end = n - 22
  const first = Math.max(0, end - 65535)
  while (end >= first && (u32(end) !== END || end + 22 + u16(end + 20) !== n)) end--
  check(end >= first)
  const count = u16(end + 10),
    length = u32(end + 12),
    start = u32(end + 16)
  check(
    !(end >= 20 && u32(end - 20) === 0x07064b50) &&
      count !== 65535 &&
      length !== 0xffffffff &&
      start !== 0xffffffff,
    'zip64',
  )
  check(!u16(end + 4) && !u16(end + 6) && count === u16(end + 8), 'split')
  check(start + length === end)
  check(count <= MAX_ENTRIES, 'limit')
  let budget = MAX_NAMES
  let remainingSeparators = 100000
  function countSeparators(value: Uint8Array) {
    let depth = 0
    for (const b of value) if (b === 47 || b === 92) depth++
    remainingSeparators -= depth
    check(depth <= 64 && remainingSeparators >= 0, 'limit')
  }
  function extra(p: number, stop: number, raw: Uint8Array) {
    let name: string | undefined
    let checksum: number | undefined
    while (p < stop) {
      check(p + 4 <= stop)
      const id = u16(p),
        size = u16(p + 2)
      check(id !== 1, 'zip64')
      p += 4
      check(p + size <= stop)
      if (id === 0x7075 && size > 5 && bytes[p] === 1) {
        budget -= size
        check(size - 5 <= MAX_PATH && budget >= 0, 'limit')
        checksum ??= crc32(raw)
        if (u32(p + 1) === checksum) {
          countSeparators(bytes.subarray(p + 5, p + size))
          let decoded: string | undefined
          try {
            decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
              bytes.subarray(p + 5, p + size),
            )
          } catch {
            /* Invalid hint. */
          }
          if (decoded) {
            check(!name || name === decoded)
            name = decoded
          }
        }
      }
      p += size
    }
    return name
  }
  let p = start
  const entries: Entry[] = []
  const spans: { offset: number; stop: number }[] = []
  for (let id = 0; id < count; id++) {
    check(p + 46 <= end && u32(p) === CENTRAL)
    const flags = u16(p + 8),
      method = u16(p + 10),
      crc = u32(p + 16),
      compressedSize = u32(p + 20),
      size = u32(p + 24)
    const len = u16(p + 28),
      x = p + 46 + len,
      stop = x + u16(p + 30),
      next = stop + u16(p + 32)
    const attributes = u32(p + 38),
      offset = u32(p + 42)
    check(![size, compressedSize, offset].includes(0xffffffff) && u16(p + 34) !== 65535, 'zip64')
    check(!u16(p + 34), 'split')
    check(len && next <= end && offset + 30 <= start && u32(offset) === LOCAL)
    budget -= len
    check(len <= MAX_PATH && budget >= 0, 'limit')
    const raw = bytes.subarray(p + 46, x)
    countSeparators(raw)
    const localExtra = offset + 30 + len,
      dataOffset = localExtra + u16(offset + 28)
    let dataEnd = dataOffset + compressedSize
    check(
      dataEnd <= start &&
        u16(offset + 26) === len &&
        equal(raw, bytes.subarray(offset + 30, localExtra)),
    )
    check(flags === u16(offset + 6) && method === u16(offset + 8))
    const centralHint = extra(x, stop, raw),
      localHint = extra(localExtra, dataOffset, raw)
    check(!centralHint || !localHint || centralHint === localHint)
    const matches = (pos: number) =>
      u32(pos) === crc && u32(pos + 4) === compressedSize && u32(pos + 8) === size
    const payload = bytes.subarray(dataOffset, dataEnd)
    if (flags & 8) {
      // Descriptors may omit the signature, and a CRC can equal the signature.
      if (dataEnd + 16 <= start && u32(dataEnd) === 0x08074b50 && matches(dataEnd + 4))
        dataEnd += 16
      else {
        check(dataEnd + 12 <= start && matches(dataEnd))
        dataEnd += 12
      }
    } else check(matches(offset + 14))
    const encrypted = !!(flags & 0x2041) || method === 99
    const kind = attributes >>> 28
    const directory = raw.at(-1) === 47 || kind === 4 || !!(attributes & 16)
    entries.push({
      id,
      raw,
      flags,
      method,
      crc,
      size,
      compressedSize,
      offset,
      dataOffset,
      payload,
      attributes,
      date: u16(p + 14),
      time: u16(p + 12),
      madeBy: u16(p + 4),
      efs: !!(flags & EFS),
      unicode: centralHint ?? localHint,
      encrypted,
      symlink: kind === 10,
      directory,
    })
    spans.push({ offset, stop: dataEnd })
    p = next
  }
  check(p === end)
  spans.sort((a, b) => a.offset - b.offset)
  for (let i = 1; i < spans.length; i++) check(spans[i - 1].stop <= spans[i].offset)
  return entries
}
