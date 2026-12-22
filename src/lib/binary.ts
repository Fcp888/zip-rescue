export const utf8 = new TextEncoder()
export const EFS = 0x0800
export const MAX_BYTES = 256 * 1024 ** 2
export const MAX_ENTRIES = 20000
export const MAX_NAMES = 2 * 1024 ** 2
export const MAX_PATH = 4096
export const LOCAL = 0x04034b50,
  CENTRAL = 0x02014b50,
  END = 0x06054b50

const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let v = i
  for (let j = 0; j < 8; j++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0)
  return v
})
export function crc32(bytes: Uint8Array) {
  let v = 0xffffffff
  for (const b of bytes) v = (v >>> 8) ^ table[(v ^ b) & 255]
  return (v ^ 0xffffffff) >>> 0
}
export function equal(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false
  return true
}
export type ErrorCode = 'format' | 'zip64' | 'split' | 'limit' | 'verify' | 'unsafe' | 'read'
export class ZipError extends Error {
  constructor(public code: ErrorCode) {
    super(code)
  }
}
export function check(value: unknown, code: ErrorCode = 'format'): asserts value {
  if (!value) throw new ZipError(code)
}

export interface RecordData {
  raw: Uint8Array
  payload: Uint8Array
  flags: number
  method: number
  size: number
  crc: number
  time: number
  date: number
  attributes: number
  madeBy: number
}

// Internal layout primitive. Production callers must first apply the export policy.
export function writeRecords(entries: RecordData[]) {
  const cdStart = entries.reduce((n, e) => n + 30 + e.raw.length + e.payload.length, 0)
  const end = cdStart + entries.reduce((n, e) => n + 46 + e.raw.length, 0)
  check(entries.length <= MAX_ENTRIES && end + 22 <= MAX_BYTES, 'limit')
  const bytes = new Uint8Array(end + 22)
  const view = new DataView(bytes.buffer)
  const u16 = (p: number, x: number) => view.setUint16(p, x, true)
  const u32 = (p: number, x: number) => view.setUint32(p, x, true)
  let local = 0,
    central = cdStart
  for (const e of entries) {
    check(e.raw.length > 0 && e.raw.length <= MAX_PATH, 'limit')
    u32(local, LOCAL)
    u32(central, CENTRAL)
    u16(central + 4, e.madeBy)
    for (const p of [local + 4, central + 6]) {
      u16(p, 20)
      u16(p + 2, e.flags)
      u16(p + 4, e.method)
      u16(p + 6, e.time)
      u16(p + 8, e.date)
      u32(p + 10, e.crc)
      u32(p + 14, e.payload.length)
      u32(p + 18, e.size)
      u16(p + 22, e.raw.length)
    }
    u32(central + 38, e.attributes)
    u32(central + 42, local)
    bytes.set(e.raw, central + 46)
    bytes.set(e.raw, local + 30)
    bytes.set(e.payload, local + 30 + e.raw.length)
    central += 46 + e.raw.length
    local += 30 + e.raw.length + e.payload.length
  }
  u32(end, END)
  u16(end + 8, entries.length)
  u16(end + 10, entries.length)
  u32(end + 12, end - cdStart)
  u32(end + 16, cdStart)
  return bytes
}
