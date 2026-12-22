import { deflateRawSync, crc32 } from 'node:zlib'
import { utf8, writeRecords, type RecordData } from '../src/lib/binary'

export function record(
  name: string | number[],
  props: Partial<RecordData> = {},
  text = 'sample payload',
): RecordData {
  const plain = utf8.encode(text)
  return {
    raw: typeof name === 'string' ? utf8.encode(name) : new Uint8Array(name),
    method: 0,
    flags: 0,
    crc: crc32(plain),
    payload: props.method === 8 ? deflateRawSync(plain) : plain,
    size: plain.length,
    time: 0x9c00,
    date: 0x55ef,
    madeBy: 20,
    attributes: 0,
    ...props,
  }
}

// Independent single-entry fixture with optional streaming descriptor and local/central extras.
export function fixture(
  e: RecordData,
  local = Buffer.alloc(0),
  central = Buffer.alloc(0),
  descriptor?: 'plain' | 'signed',
) {
  const name = Buffer.from(e.raw),
    data = Buffer.from(e.payload),
    flags = e.flags | (descriptor ? 8 : 0)
  const l = Buffer.alloc(30),
    c = Buffer.alloc(46),
    end = Buffer.alloc(22)
  l.writeUInt32LE(0x04034b50)
  c.writeUInt32LE(0x02014b50)
  c.writeUInt16LE(e.madeBy, 4)
  const meta = Buffer.alloc(12)
  meta.writeUInt32LE(e.crc)
  meta.writeUInt32LE(data.length, 4)
  meta.writeUInt32LE(e.size, 8)
  l.writeUInt16LE(20, 4)
  l.writeUInt16LE(flags, 6)
  l.writeUInt16LE(e.method, 8)
  l.writeUInt16LE(e.time, 10)
  l.writeUInt16LE(e.date, 12)
  l.writeUInt16LE(name.length, 26)
  l.copy(c, 6, 4, 28)
  if (!descriptor) meta.copy(l, 14)
  meta.copy(c, 16)
  l.writeUInt16LE(local.length, 28)
  c.writeUInt16LE(central.length, 30)
  c.writeUInt32LE(e.attributes, 38)
  const body = Buffer.concat([
    l,
    name,
    local,
    data,
    ...(descriptor === 'signed' ? [Buffer.from('504b0708', 'hex')] : []),
    ...(descriptor ? [meta] : []),
  ])
  const dir = Buffer.concat([c, name, central])
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(body.length, 16)
  return new Uint8Array(Buffer.concat([body, dir, end]))
}
export function hint(raw: Uint8Array, s: string) {
  const content = utf8.encode(s)
  const b = Buffer.alloc(9 + content.length)
  b.writeUInt16LE(0x7075)
  b.writeUInt16LE(content.length + 5, 2)
  b[4] = 1
  b.writeUInt32LE(crc32(raw), 5)
  b.set(content, 9)
  return b
}
export const archives = (...names: string[]) =>
  writeRecords(names.map((n) => record(n, {}, n.endsWith('/') ? '' : undefined))).buffer
