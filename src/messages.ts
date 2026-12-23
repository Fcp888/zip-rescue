import { ZipError, type ErrorCode } from './lib/binary'
import type { Issue } from './lib/zipAudit'
export type Translate = (zh: string, en: string) => string
export function show(name: string) {
  return name.replace(
    /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
}
export const reportPrivacy = [
  '报告含压缩包名称和全部路径（包括已排除项），分享前请检查敏感信息。',
  'Reports include the archive name and all paths, even excluded ones. Check for sensitive information before sharing.',
] as const
export const issues: Record<Issue, [string, string, string]> = {
  junk: ['系统杂项', 'Junk', 'slate'],
  traversal: ['路径穿越', 'Zip Slip', 'rose'],
  absolute: ['绝对路径', 'Absolute', 'rose'],
  drive: ['盘符', 'Drive', 'rose'],
  windows: ['非法路径', 'Invalid path', 'amber'],
  device: ['设备名', 'Device name', 'amber'],
  duplicate: ['路径重复', 'Duplicate', 'amber'],
  collision: ['重名冲突', 'Name conflict', 'amber'],
  symlink: ['符号链接', 'Symlink', 'rose'],
  encrypted: ['已加密', 'Encrypted', 'rose'],
  ratio: ['异常压缩比', 'High ratio', 'rose'],
  unsupported: ['不支持', 'Unsupported', 'slate'],
  lossy: ['解码有损', 'Lossy', 'rose'],
  shadow: ['备用路径危险', 'Unsafe alias', 'rose'],
}
const messages: Record<ErrorCode, [string, string]> = {
  format: [
    'ZIP 结构无效、文件头不一致或格式不受支持。',
    'Invalid ZIP structure, inconsistent headers or unsupported format.',
  ],
  split: ['不支持分卷 ZIP，请先合并。', 'Split ZIPs are unsupported. Join the volumes first.'],
  zip64: ['暂不支持 ZIP64，请使用标准 ZIP。', 'ZIP64 is unsupported. Use a classic ZIP.'],
  limit: [
    '超过大小、条目数或路径限制。请查看使用指南。',
    'Size, entry count or path limit exceeded. See the guide.',
  ],
  unsafe: ['请处理标记项并保留至少一项。', 'Resolve flagged entries and keep at least one item.'],
  verify: ['自检失败，已停止导出。', 'Verification failed. Export stopped.'],
  read: [
    '无法处理文件，请一次选择一个 ZIP 并检查可用内存。',
    'Could not process file. Choose one ZIP and check available memory.',
  ],
}
export function errorMessage(error: unknown, t: Translate) {
  return t(...messages[error instanceof ZipError ? error.code : 'read'])
}
export function dosStamp({ date, time }: { date: number; time: number }) {
  const pad = (v: number) => String(v).padStart(2, '0')
  const day = date ? [1980 + (date >> 9), pad((date >> 5) & 15), pad(date & 31)].join('-') : '—'
  return day + ' ' + [pad(time >> 11), pad((time >> 5) & 63), pad((time & 31) * 2)].join(':')
}
export function sizeText(n: number) {
  const unit = Math.min(4, Math.floor(Math.log2(n || 1) / 10))
  return (n / 1024 ** unit).toFixed(unit ? 1 : 0) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][unit]
}
