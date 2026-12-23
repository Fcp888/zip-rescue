import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Workbench } from '../src/Workbench'
import { buildAuditReport, reportJson } from '../src/lib/auditReport'
import { EFS, writeRecords } from '../src/lib/binary'
import { demoZip } from '../src/lib/demo'
import { rankEncodings } from '../src/lib/encoding'
import { reportHtml } from '../src/lib/reportHtml'
import { audit, defaults, type Options } from '../src/lib/zipAudit'
import { inspectZip } from '../src/lib/zipInspector'
import type { Translate } from '../src/messages'
import { archives, fixture, hint, record } from './fixtures'

const en: Translate = (_, english) => english
const zh: Translate = (chinese) => chinese

function snapshot(buffer: ArrayBuffer, changes: Partial<Options> = {}, name = 'input.zip') {
  const entries = inspectZip(buffer)
  const options = { ...defaults('utf-8'), ...changes }
  return buildAuditReport(
    name,
    buffer.byteLength,
    audit(entries, options),
    options,
    rankEncodings(entries),
  )
}

it('offers both report formats with a privacy warning while ZIP export is blocked', () => {
  const zip = demoZip()
  const props = {
    entries: inspectZip(zip.buffer),
    name: 'demo.zip',
    size: zip.byteLength,
    close: () => {},
  }
  for (const t of [en, zh]) {
    const html = renderToStaticMarkup(createElement(Workbench, { ...props, t }))
    expect(html).toMatch(/<button class="primary" disabled=""/)
    const group = html.split('role="group"')[1].split('<section')[0]
    expect(group).toContain(t('导出审计报告', 'Export Audit Report'))
    expect(group).toContain(t('分享前请检查敏感信息', 'Check for sensitive information'))
    expect(group).toContain('JSON')
    expect(group).toContain(t('离线 HTML', 'Offline HTML'))
    expect(group).not.toContain('disabled')
  }
})

it('exports the full demo plan as JSON, including the selected codec and original order', () => {
  const zip = demoZip()
  const report = snapshot(zip.buffer, { encoding: 'gbk', sanitize: true })
  const json = JSON.parse(reportJson(report))
  expect(json).toEqual(report)
  expect(json.privacyWarning).toMatch(/excluded/)
  expect(json.archive).toEqual({
    name: 'input.zip',
    sizeBytes: zip.byteLength,
    expandedBytes: inspectZip(zip.buffer).reduce((sum, entry) => sum + entry.size, 0),
  })
  expect(json.summary).toEqual({
    total: 9,
    kept: 6,
    excluded: 3,
    excludedJunk: 3,
    blocked: 0,
    renamed: 2,
  })
  expect(json.encoding).toBe('gbk')
  expect(json.scores).toEqual(rankEncodings(inspectZip(zip.buffer)))
  expect(json.entries).toHaveLength(9)
  expect(json.entries[0].before).toBe('项目资料/设计说明.txt')
  expect(json.entries[4]).toMatchObject({ id: 4, before: 'report.txt', after: 'report_2.txt' })
  expect(json.entries[5]).toMatchObject({ before: '../evil.txt', after: 'evil.txt' })
  expect(json.entries.slice(6).map((e: { after: string | null }) => e.after)).toEqual([
    null,
    null,
    null,
  ])
  expect(json.findingCounts.collision).toEqual({ total: 2, fixed: 1, flagged: 1, excluded: 0 })
  expect(json.findingCounts.junk.excluded).toBe(3)
})

it('reports blocked proposals and unresolved duplicates without claiming a fix', () => {
  const report = snapshot(archives('../CON.txt', 'x', 'x'), { resolve: false })
  expect(report.summary).toMatchObject({ kept: 3, blocked: 2, renamed: 0 })
  expect(report.entries[0]).toMatchObject({ after: '../CON.txt', blocked: true })
  expect(report.findingCounts.device?.flagged).toBe(1)
  expect(report.findingCounts.traversal?.fixed).toBe(0)
  expect(report.findingCounts.duplicate?.flagged).toBe(2)
  expect(report.scores.every(({ score }) => score === null)).toBe(true)
  const html = reportHtml(report, en)
  expect(html).toContain('Blocked</bdi>')
  expect(html).toContain('Zip Slip · Flagged')
  expect(html).toContain('Device name · Flagged')
  expect(html).not.toContain('null')
})

it('counts each hazard independently of exclusions and path fixes', () => {
  const buffer = writeRecords([
    record('../NUL', { method: 8, size: 11 * 1024 ** 2 }),
    record('link', { attributes: 0xa1ff0000 }),
    record('secret', { flags: 1 }),
    record('unknown', { method: 93 }),
    record('Thumbs.db'),
    record('manual'),
  ]).buffer
  const report = snapshot(buffer, { sanitize: true, excluded: new Set([5]) })
  expect(report.summary).toEqual({
    total: 6,
    kept: 1,
    blocked: 0,
    renamed: 1,
    excluded: 5,
    excludedJunk: 1,
  })
  expect(report.entries[0].after).toBe('_NUL')
  for (const issue of ['device', 'traversal', 'windows'] as const)
    expect(report.findingCounts[issue]?.fixed).toBe(1)
  for (const issue of ['symlink', 'encrypted', 'unsupported', 'junk'] as const)
    expect(report.findingCounts[issue]?.excluded).toBe(1)
  expect(report.findingCounts.ratio).toEqual({ total: 1, fixed: 0, flagged: 1, excluded: 0 })
  const html = reportHtml(report, en)
  expect(html).toContain('Excluded junk</dt><dd>1')
  expect(html).toContain('Zip Slip · Planned fix')
  expect(html).toContain('High ratio · Flagged')
  expect(html).toContain('Encrypted · Excluded')
  expect(html).toContain('Symlink · Excluded')
  expect(html).toContain('Selected encoding · UTF-8')
  expect(html).toContain('_NUL')
})

it('counts only excluded junk when strip is disabled and includes manually omitted paths', () => {
  const report = snapshot(archives('.DS_Store', 'Thumbs.db', '../x'), {
    strip: false,
    excluded: new Set([1, 2]),
  })
  expect(report.summary).toMatchObject({ kept: 1, excluded: 2, excludedJunk: 1, blocked: 0 })
  expect(report.findingCounts.junk).toEqual({ total: 2, fixed: 0, flagged: 1, excluded: 1 })
  expect(report.findingCounts.traversal?.excluded).toBe(1)
  expect(report.entries[2]).toMatchObject({ before: '../x', after: null })
})

it('distinguishes numbered subtrees from NFC changes and keeps warnings on renamed entries', () => {
  const report = snapshot(archives('Docs/a', 'docs/b', 'docs/c', 'cafe\u0301', 'café'))
  expect(report.entries.map((e) => e.after)).toEqual([
    'Docs/a',
    'docs_2/b',
    'docs_2/c',
    'café',
    'café_2',
  ])
  expect(report.findingCounts.collision).toEqual({ total: 4, fixed: 3, flagged: 1, excluded: 0 })
  expect(report.summary.renamed).toBe(4)
})

it('captures overrides, EFS and Unicode hints separately from the chosen encoding', () => {
  const buffer = writeRecords([record([130]), record('田', { flags: EFS })]).buffer
  const report = snapshot(buffer, { encoding: 'gbk', overrides: new Map([[0, 'cp437']]) })
  expect(report.entries[0]).toMatchObject({
    before: 'é',
    encoding: 'cp437',
    encodingSource: 'override',
  })
  expect(report.entries[1]).toMatchObject({
    before: '田',
    encoding: 'utf-8',
    encodingSource: 'EFS',
  })
  const item = record('../hidden')
  const hinted = snapshot(fixture(item, hint(item.raw, '新')).buffer)
  expect(hinted.entries[0]).toMatchObject({
    before: '新',
    encoding: '0x7075',
    encodingSource: 'hint',
  })
  expect(hinted.findingCounts.shadow?.flagged).toBe(1)
})

it('escapes all HTML contexts including archive name, samples and both sides of a mapping', () => {
  const attack = 'ñ</td><script>alert(\'x\' & "y")</script><img src=x onerror=alert(1)>'
  const name = '</h1><svg onload=alert(2)>.zip'
  const report = snapshot(
    archives(attack, 'bad\u202egpj\n.txt', '<iframe>'),
    { excluded: new Set([2]) },
    name,
  )
  const html = reportHtml(report, en)
  expect(html).not.toMatch(/<(script|img|svg|iframe)\b/i)
  expect(html).toContain('&lt;/h1&gt;&lt;svg onload=alert(2)&gt;.zip')
  expect(html).toContain('&lt;iframe&gt;')
  const escaped = 'ñ&lt;/td&gt;&lt;script&gt;alert(&#39;x&#39; &amp; &quot;y&quot;)&lt;/script&gt;'
  // UTF-8 sample, before and blocked after.
  expect(html.split(escaped).length).toBeGreaterThanOrEqual(4)
  expect(html).toContain('bad\\u202egpj\\u000a.txt')
  expect(html).not.toContain('\u202e')
  const json = JSON.parse(reportJson(report))
  expect(json.entries[0].before).toBe(attack)
  expect(json.entries[1].before).toBe('bad\u202egpj\n.txt')
  expect(json.archive.name).toBe(name)
})

it('omits raw bytes and payloads and renders a self-contained localized document', () => {
  const report = snapshot(fixture(record('安全', {}, 'PRIVATE CONTENT')).buffer)
  const html = reportHtml(report, zh)
  for (const text of [reportJson(report), html])
    expect(text).not.toMatch(/PRIVATE CONTENT|"payload"|"raw"|"dataOffset"/)
  expect(html).toMatch(/^<!doctype html>/i)
  expect(html).toContain('lang="zh-CN"')
  expect(html).toContain('分享前请检查敏感信息')
  expect(html).toContain('安全')
  expect(html).toContain("default-src 'none'")
  expect(html).not.toMatch(/<(script|link|img)\b|https?:|url\(|@import/i)
})

it('handles an empty archive and an all-excluded plan', () => {
  const empty = snapshot(archives())
  expect(empty.summary.total).toBe(0)
  expect(empty.entries).toEqual([])
  expect(reportHtml(empty, en)).toContain('No findings.')
  const excluded = snapshot(archives('.DS_Store'))
  expect(excluded.summary.kept).toBe(0)
  expect(reportHtml(excluded, en)).toContain('.DS_Store')
})
