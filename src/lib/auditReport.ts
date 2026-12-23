import { reportPrivacy } from '../messages'
import type { rankEncodings } from './encoding'
import { pathIssues, type Issue, type Options, type Row } from './zipAudit'

type Counts = { total: number; fixed: number; flagged: number; excluded: number }

function disposition(issue: Issue, row: Row, remaining: Issue[]) {
  if (row.output === null) return 'excluded'
  switch (issue) {
    case 'traversal':
    case 'absolute':
    case 'drive':
    case 'windows':
    case 'device':
      return remaining.includes(issue) ? 'flagged' : 'fixed'
    case 'duplicate':
    case 'collision':
      // Both sides can be flagged. Count only the side actually numbered as a fix.
      return row.numbered ? 'fixed' : 'flagged'
    default:
      return 'flagged'
  }
}

export function buildAuditReport(
  name: string,
  sizeBytes: number,
  rows: Row[],
  options: Options,
  scores: ReturnType<typeof rankEncodings>,
) {
  const { encoding, nfc, strip, sanitize, resolve, overrides } = options
  const summary = {
    total: rows.length,
    kept: 0,
    blocked: 0,
    renamed: 0,
    excluded: 0,
    excludedJunk: 0,
  }
  const findingCounts: Partial<Record<Issue, Counts>> = {}
  let expandedBytes = 0
  const entries = rows.map((row) => {
    const { entry, name: before, output: after, issues, blocked } = row
    expandedBytes += entry.size
    if (after === null) {
      summary.excluded++
      if (issues.includes('junk')) summary.excludedJunk++
    } else {
      summary.kept++
      if (blocked) summary.blocked++
      else if (before !== after) summary.renamed++
    }
    const remaining = after === null ? [] : pathIssues(after)
    const findings = issues.map((issue) => {
      const status = disposition(issue, row, remaining)
      const counts = (findingCounts[issue] ??= { total: 0, fixed: 0, flagged: 0, excluded: 0 })
      counts.total++
      counts[status]++
      return { issue, status } as const
    })
    const override = overrides.get(entry.id)
    return {
      id: entry.id,
      before,
      after,
      blocked,
      encoding: override ?? (entry.efs ? 'utf-8' : entry.unicode ? '0x7075' : encoding),
      encodingSource: override
        ? 'override'
        : entry.efs
          ? 'EFS'
          : entry.unicode
            ? 'hint'
            : 'default',
      findings,
    } as const
  })
  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    privacyWarning: reportPrivacy[1],
    archive: { name, sizeBytes, expandedBytes },
    summary,
    encoding,
    scores: scores.map(({ key, score, invalid, sample }) => ({ key, score, invalid, sample })),
    options: { nfc, strip, sanitize, resolve },
    findingCounts,
    entries,
  }
}

export type AuditReport = ReturnType<typeof buildAuditReport>

export function reportJson(report: AuditReport) {
  return JSON.stringify(report, null, 2)
}
