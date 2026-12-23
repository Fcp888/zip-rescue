import { issues, reportPrivacy, show, sizeText, type Translate } from '../messages'
import { labels } from './encoding'
import type { AuditReport } from './auditReport'
import type { Issue } from './zipAudit'

type Cell = string | number

// Only insert untrusted values into text nodes, including score samples and output paths.
function escapeText(value: Cell) {
  return show(String(value))
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function table(headers: string[], rows: Cell[][]) {
  const head = headers.map((h) => `<th scope="col">${escapeText(h)}</th>`).join('')
  const body = rows
    .map((row) => {
      const cells = row.map((c) => `<td><bdi>${escapeText(c)}</bdi></td>`).join('')
      return `<tr>${cells}</tr>`
    })
    .join('\n')
  return `<div class="scroll"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`
}

export function reportHtml(report: AuditReport, t: Translate) {
  const { archive, summary, scores, encoding, findingCounts, entries, options } = report
  const title = t('ZIP Rescue · 审计报告', 'ZIP Rescue · Audit report')
  const status = {
    fixed: t('计划修复', 'Planned fix'),
    flagged: t('已标记', 'Flagged'),
    excluded: t('已排除', 'Excluded'),
  }
  function issueLabel(key: Issue) {
    if (key === 'collision') return t('大小写或路径冲突', 'Case or path collision')
    const [zh, en] = issues[key]
    return t(zh, en)
  }
  const enabled = [
    options.nfc && 'NFC',
    options.strip && t('清理系统杂项', 'Strip junk'),
    options.sanitize && t('修复危险路径', 'Sanitize paths'),
    options.resolve && t('重名自动加序号', 'Number conflicts'),
  ]
    .filter(Boolean)
    .join(' · ')
  const metrics = [
    [t('条目', 'Entries'), summary.total],
    [t('保留', 'Kept'), summary.kept],
    [t('其中待处理', 'Blocked'), summary.blocked],
    [t('计划改名', 'Renamed'), summary.renamed],
    [status.excluded, summary.excluded],
    [t('其中系统杂项', 'Excluded junk'), summary.excludedJunk],
  ]
  const counts = Object.entries(findingCounts).map(([key, c]) => [
    issueLabel(key as Issue),
    c.total,
    c.fixed,
    c.flagged,
    c.excluded,
  ])
  const sources = {
    default: '',
    override: t(' · 单项指定', ' · override'),
    EFS: ' · EFS',
    hint: ' · Unicode',
  }
  const mapping = entries.map(
    ({ id, before, after, blocked, encoding, encodingSource, findings }) => [
      id,
      before,
      after ?? '—',
      after === null
        ? status.excluded
        : blocked
          ? t('待处理', 'Blocked')
          : before === after
            ? t('保留', 'Kept')
            : t('改名', 'Renamed'),
      (encoding === '0x7075' ? encoding : labels[encoding]) + sources[encodingSource],
      findings
        .map(({ issue, status: state }) => issueLabel(issue) + ' · ' + status[state])
        .join(' / ') || '—',
    ],
  )

  return `<!doctype html>
<html lang="${t('zh-CN', 'en')}">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body{max-width:1100px;margin:auto;padding:2rem 4%;font:15px/1.55 system-ui,sans-serif;color:#18263e;overflow-wrap:anywhere}
header{color:#245fec;font-weight:700}h1{margin:.4em 0;font-size:1.65rem}h2{font-size:1.15rem;margin:1.6em 0 .5em}
p{margin:.5em 0;color:#465975}.privacy{padding:.7em 1em;background:#fff2db;color:#804400;border-left:3px solid #bc6b00}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:8px}
dl div{background:#f1f6ff;padding:.7em;border-radius:8px}dt{font-size:13px}dd{margin:0;font-size:1.4rem;font-weight:650}
.scroll{overflow:auto}table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}
th,td{padding:.6em;border-bottom:1px solid #dfe5ef;vertical-align:top}th{background:#edf2fa;white-space:nowrap}
td{min-width:4em;max-width:24em;white-space:pre-wrap}td:first-child{min-width:auto}
tr:nth-child(even){background:#f8faff}tr{break-inside:avoid}
@media print{body{padding:0}.scroll{overflow:visible}table{font-size:9pt}td,th{min-width:0;white-space:pre-wrap}h2{break-after:avoid}}
</style>
</head>
<body>
<header>${title}</header>
<h1><bdi>${escapeText(archive.name)}</bdi></h1>
<p>${sizeText(archive.sizeBytes)} · ${t('预计解压', 'Estimated expanded size')} ${sizeText(archive.expandedBytes)} · ${escapeText(report.generatedAt)}</p>
<p class="privacy">${t(...reportPrivacy)}</p>
<dl>${metrics.map(([label, n]) => `<div><dt>${escapeText(label)}</dt><dd>${escapeText(n)}</dd></div>`).join('')}</dl>
<p>${t('当前修复计划，尚未验证导出结果。', 'This snapshot shows proposed changes. It does not verify ZIP output.')}</p>
<p>${t('已启用', 'Enabled options')} · ${enabled || '—'}</p>
<h2>${t('检查结果', 'Findings')}</h2>
${
  counts.length
    ? table(
        [
          t('类别', 'Issue'),
          t('涉及条目', 'Affected entries'),
          status.fixed,
          status.flagged,
          status.excluded,
        ],
        counts,
      )
    : t('未发现问题。', 'No findings.')
}
<p>${t('每项可有多个标记。重名时只将实际加序号的路径计入修复。', 'An entry can have multiple findings. Only numbered paths count as conflict fixes.')}</p>
<h2>${t('所选编码', 'Selected encoding')} · ${labels[encoding]}</h2>
${table(
  [
    t('候选编码', 'Encoding'),
    t('估分', 'Score'),
    t('含替换字符的条目', 'Entries with replacements'),
    t('样例', 'Sample'),
  ],
  scores.map(({ key, score, invalid, sample }) => [
    labels[key],
    score ?? '—',
    invalid,
    sample || '—',
  ]),
)}
<h2>${t('条目对照', 'Entry mapping')}</h2>
${table(
  [
    'ID',
    t('解码路径', 'Before'),
    t('计划路径', 'After (planned)'),
    t('状态', 'Status'),
    t('编码', 'Encoding'),
    t('检查结果', 'Findings'),
  ],
  mapping,
)}
</body></html>`
}
