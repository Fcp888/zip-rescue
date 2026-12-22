import { crc32, utf8, writeRecords } from './binary'

export function demoZip() {
  const folder = [207, 238, 196, 191, 215, 202, 193, 207, 47] // 项目资料/ (GBK)
  const names = [
    new Uint8Array([...folder, 201, 232, 188, 198, 203, 181, 195, 247, ...utf8.encode('.txt')]),
    new Uint8Array([...folder, 187, 225, 210, 233, 188, 199, 194, 188, ...utf8.encode('.txt')]),
    new Uint8Array([...folder, 212, 164, 203, 227, 177, 237, ...utf8.encode('.csv')]),
    ...['Report.txt', 'report.txt', '../evil.txt', '__MACOSX/._foo', '.DS_Store', 'Thumbs.db'].map(
      (s) => utf8.encode(s),
    ),
  ]
  return writeRecords(
    names.map((raw, i) => {
      const payload = utf8.encode(
        [
          '设计说明',
          '会议记录',
          '项目,预算\n设计,1200',
          'Report A',
          'Report B',
          'Zip Slip test only',
        ][i] ?? 'Demo metadata',
      )
      return {
        raw,
        payload,
        flags: 0,
        method: 0,
        crc: crc32(payload),
        size: payload.length,
        date: 0x5821,
        time: 0,
        madeBy: 20,
        attributes: 0,
      }
    }),
  )
}
