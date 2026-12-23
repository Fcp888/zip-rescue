import { dosStamp, show, type Translate } from '../messages'
import { labels } from './encoding'
import {
  statuses,
  type Comparison,
  type ComparisonRow,
  type Header,
  type Status,
} from './zipCompare'

export const statusLabels: Record<Status, [string, string, string]> = {
  added: ['新增', 'Added', 'green'],
  removed: ['移除', 'Removed', 'rose'],
  changed: ['已更改', 'Changed', 'amber'],
  metadata_only: ['仅编码或元数据', 'Encoding or metadata', 'blue'],
  unchanged: ['未变', 'Unchanged', 'slate'],
}

export const comparisonNote = [
  '仅对比 ZIP 文件头。CRC32 或未压缩大小不同即标为已更改，不解压或验证文件内容。',
  'ZIP headers only. A different CRC32 or uncompressed size counts as changed. Contents are never inflated or verified.',
] as const

export const comparePrivacy = [
  '报告包含压缩包名称和所有对比路径，不含文件内容。分享前请检查敏感信息。',
  'Reports include archive names and all compared paths, without file contents. Review before sharing.',
] as const

function encoding(h: Header) {
  return (h.encoding === '0x7075' ? h.encoding : labels[h.encoding]) + (h.efs ? '/EFS' : '/no-EFS')
}

export function comparisonCells(row: ComparisonRow, t: Translate) {
  const { base: a, target: b, baseCount, targetCount, rawNameChanged } = row
  function diff(value: (h: Header) => string) {
    const left = a ? value(a) : '—'
    const right = b ? value(b) : '—'
    return left === right ? left : left + ' → ' + right
  }
  const notes = []
  if (baseCount > 1 || targetCount > 1) {
    notes.push(
      t('重名', 'Duplicates') +
        ' A×' +
        baseCount +
        ' / B×' +
        targetCount +
        ' (' +
        diff((h) => '#' + (h.id + 1)) +
        ')',
    )
  }
  if (rawNameChanged) notes.push(t('名称字节不同', 'Name bytes differ'))
  if (a && b && (a.date !== b.date || a.time !== b.time)) notes.push('DOS ' + diff(dosStamp))
  return {
    notes: notes.join(' · '),
    encoding: diff(encoding),
    crc: diff((h) => h.crc32),
    size: diff((h) => String(h.size)),
  }
}

// Character references survive GFM table splitting and inline Markdown parsing.
// Escape controls first so even a line break or bidi override remains visible.
function escapeMarkdown(value: string) {
  return show(value).replace(
    /[\\|\x60<>&*[\]~!#@:$]|(?<![a-z0-9])_|_(?![a-z0-9])/gi,
    (c) => '&#' + c.charCodeAt(0) + ';',
  )
}

export function compareMarkdown(report: Comparison, t: Translate) {
  const { base, target, summary, options } = report
  const status = (s: Status) => t(statusLabels[s][0], statusLabels[s][1])
  const on = (v: boolean) => (v ? t('开', 'on') : t('关', 'off'))
  const lines = [
    '# ZIP Rescue · ' + t('压缩包对比', 'Archive comparison'),
    '',
    '- A · ' + escapeMarkdown(base.name) + ' (' + labels[base.encoding] + ')',
    '- B · ' + escapeMarkdown(target.name) + ' (' + labels[target.encoding] + ')',
    '- NFC ' +
      on(options.nfc) +
      ' · ' +
      t('忽略系统杂项', 'Ignore junk') +
      ' ' +
      on(options.ignoreJunk),
    '',
    t(...comparisonNote),
    '',
    t(...comparePrivacy),
    '',
    statuses.map((s) => status(s) + ' ' + summary[s]).join(' · '),
    '',
    t(
      '| 路径 | 状态 | 编码 A → B | CRC32 | 大小 (B) | 详情 |',
      '| Path | Status | Encoding A → B | CRC32 | Size (bytes) | Details |',
    ),
    '| --- | --- | --- | --- | --- | --- |',
  ]
  for (const row of report.rows) {
    const { encoding, crc, size, notes } = comparisonCells(row, t)
    lines.push(
      '| ' +
        [escapeMarkdown(row.path), status(row.status), encoding, crc, size, notes].join(' | ') +
        ' |',
    )
  }
  return lines.join('\n') + '\n'
}
