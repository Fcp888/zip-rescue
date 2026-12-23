import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileArchive,
  FileText,
  Folder,
  FolderOpen,
  Languages,
  ListTree,
  SlidersHorizontal,
  Check,
} from 'lucide-react'
import { audit, defaults, type Options, type Row } from './lib/zipAudit'
import { available, labels, rankEncodings, type Encoding } from './lib/encoding'
import type { Entry } from './lib/zipInspector'
import { repack } from './lib/zipRepacker'
import { buildAuditReport, reportJson } from './lib/auditReport'
import { reportHtml } from './lib/reportHtml'
import { errorMessage, issues, reportPrivacy, show, sizeText, type Translate } from './messages'

const PAGE = 50
type Props = { entries: Entry[]; name: string; size: number; t: Translate; close: () => void }
function save(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try {
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
}
function details(entry: Entry) {
  const { raw, method, time, date, crc, compressedSize, size } = entry
  const hex = Array.from(raw, (b) => b.toString(16).padStart(2, '0')).join(' ')
  const pad = (n: number) => n.toString().padStart(2, '0')
  const stamp = date
    ? [1980 + (date >> 9), pad((date >> 5) & 15), pad(date & 31)].join('-') +
      ' ' +
      [pad(time >> 11), pad((time >> 5) & 63), pad((time & 31) * 2)].join(':')
    : '—'
  return (
    <code>
      {method === 0 ? 'Store' : method === 8 ? 'Deflate' : '#' + method} ·{' '}
      {sizeText(compressedSize)} → {sizeText(size)} · CRC32 {crc.toString(16).padStart(8, '0')} ·{' '}
      {stamp}
      <br />
      {hex}
    </code>
  )
}

function Preview({
  rows,
  options,
  update,
  t,
}: {
  rows: Row[]
  options: Options
  update: (opts: Partial<Options>) => void
  t: Translate
}) {
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [closed, setClosed] = useState(new Set<string>())
  const filtered = useMemo(() => {
    const needle = query.toLowerCase()
    return rows
      .filter((r) => {
        if (filter === 'issues' && !r.issues.length) return false
        if (filter === 'blocked' && !r.blocked) return false
        if (filter === 'omit' && r.output !== null) return false
        return !needle || (r.name + ' ' + (r.output ?? '')).toLowerCase().includes(needle)
      })
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : a.entry.id - b.entry.id))
  }, [rows, query, filter])
  const tree = useMemo(() => {
    // Keep the full paths on each leaf so pagination never loses its parent context.
    const items: (Row | string)[] = []
    const folders = new Set<string>()
    for (const row of filtered) {
      let visible = true
      for (
        let i = row.name.indexOf('/');
        i >= 0 && i < row.name.length - 1;
        i = row.name.indexOf('/', i + 1)
      ) {
        const parent = row.name.slice(0, i + 1)
        if (!folders.has(parent)) {
          items.push(parent)
          folders.add(parent)
        }
        if (closed.has(parent)) {
          visible = false
          break
        }
      }
      if (visible) items.push(row)
    }
    return items
  }, [filtered, closed])
  const pages = Math.max(1, Math.ceil(tree.length / PAGE)),
    current = Math.min(page, pages - 1)
  return (
    <section className="panel preview">
      <div className="toolbar">
        <h3>
          <ListTree />
          {t('文件预览', 'Preview')}{' '}
          <small>
            {filtered.length} / {rows.length}
          </small>
        </h3>
        <input
          type="search"
          placeholder={t('搜索路径', 'Search paths')}
          aria-label={t('搜索路径', 'Search paths')}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setPage(0)
          }}
        />
        <select
          aria-label={t('筛选', 'Filter')}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value)
            setPage(0)
          }}
        >
          <option value="all">{t('全部条目', 'All entries')}</option>
          <option value="issues">{t('有提示', 'Flagged')}</option>
          <option value="blocked">{t('待处理', 'Blocked')}</option>
          <option value="omit">{t('已排除', 'Excluded')}</option>
        </select>
      </div>
      <div className="row headings">
        <span>{t('保留 · 解码路径', 'Keep · Decoded path')}</span>
        <span>{t('单项编码', 'Encoding')}</span>
        <span>{t('检查结果', 'Findings')}</span>
        <span>{t('导出路径', 'Export path')}</span>
      </div>
      {tree.slice(current * PAGE, (current + 1) * PAGE).map((r) => {
        if (typeof r === 'string')
          return (
            <button
              className="folder"
              key={'dir' + r}
              aria-expanded={!closed.has(r)}
              onClick={() => {
                const next = new Set(closed)
                if (!next.delete(r)) next.add(r)
                setClosed(next)
              }}
            >
              {closed.has(r) ? <Folder /> : <FolderOpen />}
              <bdi>{show(r)}</bdi>
            </button>
          )
        const { entry, name, output, locked, issues: tags, blocked } = r
        const { id, efs, unicode, directory } = entry
        const auto = efs ? 'UTF-8 · EFS' : unicode ? '0x7075' : labels[options.encoding]
        const Icon = directory ? Folder : FileText
        const disabled = locked || (options.strip && tags.includes('junk'))
        return (
          <div key={id} className={'row ' + (blocked ? 'blocked' : output === null ? 'omit' : '')}>
            <div className="path">
              <input
                type="checkbox"
                aria-label={t('保留 ', 'Keep ') + name}
                checked={output !== null}
                disabled={disabled}
                onChange={() => {
                  const excluded = new Set(options.excluded)
                  if (!excluded.delete(id)) excluded.add(id)
                  update({ excluded })
                }}
              />
              <details>
                <summary title={t('查看文件头', 'View headers')}>
                  <Icon />
                  <bdi>{show(name)}</bdi>
                </summary>
                {details(entry)}
              </details>
            </div>
            <select
              aria-label={t('单项编码 ', 'Encoding for ') + name}
              value={options.overrides.get(id) ?? ''}
              onChange={(e) => {
                const overrides = new Map(options.overrides)
                if (!e.target.value) overrides.delete(id)
                else overrides.set(id, e.target.value as Encoding)
                update({ overrides })
              }}
            >
              <option value="">
                {t('默认', 'Auto')} · {auto}
              </option>
              {available.map((k) => (
                <option key={k} value={k}>
                  {labels[k]}
                </option>
              ))}
            </select>
            <div className="tags">
              {tags.length ? (
                tags.map((key) => {
                  const [zh, en, color] = issues[key]
                  return (
                    <span key={key} className={'tag ' + color}>
                      {t(zh, en)}
                    </span>
                  )
                })
              ) : (
                <span className="tag green">{t('正常', 'Clear')}</span>
              )}
            </div>
            <div className="output">
              {output === null ? (
                t('已排除', 'Excluded')
              ) : (
                <>
                  {blocked && <span className="tag rose">{t('待处理', 'Blocked')}</span>}
                  <bdi>{show(output)}</bdi>
                </>
              )}
            </div>
          </div>
        )
      })}
      {!tree.length && <p className="empty">{t('没有符合条件的条目', 'No matching entries')}</p>}
      <div className="pager">
        <small>
          {t('点击文件路径可查看原始字节与 CRC。', 'Click a path to see raw bytes and CRC.')}
        </small>
        {pages > 1 && (
          <>
            <button
              disabled={!current}
              aria-label={t('上一页', 'Previous')}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft />
            </button>
            {current + 1} / {pages}
            <button
              disabled={current + 1 === pages}
              aria-label={t('下一页', 'Next')}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
    </section>
  )
}

export function Workbench({ entries, name, size, t, close }: Props) {
  const scores = useMemo(() => rankEncodings(entries), [entries])
  const [opts, setOpts] = useState(() => defaults(scores[0].key))
  const [status, setStatus] = useState<
    { kind: 'zip'; error?: unknown } | { kind: 'report'; failed: boolean }
  >()
  const rows = useMemo(() => audit(entries, opts), [entries, opts])
  function update(partial: Partial<Options>) {
    setOpts({ ...opts, ...partial })
    setStatus(undefined)
  }
  const keep = rows.filter((r) => r.output !== null)
  const blocked = keep.filter((r) => r.blocked).length
  const warnings = new Set(rows.flatMap((r) => r.issues))
  const base = name.replace(/\.zip$/i, '')
  function download() {
    try {
      const bytes = repack(rows)
      save(new Blob([bytes], { type: 'application/zip' }), base + '-rescued.zip')
      setStatus({ kind: 'zip' })
    } catch (e) {
      setStatus({ kind: 'zip', error: e })
    }
  }
  function downloadReport(format: 'json' | 'html') {
    try {
      const report = buildAuditReport(name, size, rows, opts, scores)
      const content = format === 'json' ? reportJson(report) : reportHtml(report, t)
      const type = format === 'json' ? 'application/json' : 'text/html'
      save(new Blob([content], { type: type + ';charset=utf-8' }), base + '-audit.' + format)
      setStatus({ kind: 'report', failed: false })
    } catch {
      setStatus({ kind: 'report', failed: true })
    }
  }
  return (
    <>
      <div className="summary">
        <span className="tile blue">
          <FileArchive />
        </span>
        <div>
          <h2>
            <bdi>{name}</bdi>
          </h2>
          <p>
            {sizeText(size)} · {rows.length} {t('项', 'entries')} · {t('预计解压', 'Expanded')}{' '}
            {sizeText(entries.reduce((s, e) => s + e.size, 0))}
          </p>
        </div>
        <button onClick={close}>
          <ArrowLeft />
          {t('重新选择', 'Start over')}
        </button>
      </div>
      <div className="layout">
        <aside>
          <section className="panel score">
            <h3>
              <Languages />
              {t('编码对比', 'Encoding scores')}
            </h3>
            <p>
              {scores[0].score === null
                ? t('仅含 ASCII 或已声明编码的名称。', 'Only ASCII or explicitly named entries.')
                : t(
                    '按未标记的名称估分，请以预览为准。',
                    'Scores are estimates for unmarked names. Check the preview.',
                  )}
            </p>
            <div className="choices">
              {scores.map(({ key, score, sample, invalid }) => (
                <button
                  key={key}
                  aria-pressed={opts.encoding === key}
                  onClick={() => update({ encoding: key })}
                >
                  <span>
                    {labels[key]}
                    {opts.encoding === key && <Check />}
                    <strong>{score ?? '—'}</strong>
                  </span>
                  {sample && <small title={show(sample)}>{show(sample)}</small>}
                  {!!invalid && (
                    <small className="danger">
                      {invalid} {t('项含替换字符', 'with replacements')}
                    </small>
                  )}
                </button>
              ))}
            </div>
          </section>
        </aside>
        <div className="work">
          <section className="panel plan">
            <h3>
              <SlidersHorizontal />
              {t('修复选项', 'Repair options')}
            </h3>
            <div className="checks">
              {(
                [
                  ['nfc', t('规范化为 NFC', 'Normalize to NFC')],
                  ['strip', t('清理系统杂项', 'Strip junk')],
                  ['resolve', t('重名自动加序号', 'Number conflicts')],
                  ['sanitize', t('修复危险路径', 'Sanitize paths')],
                ] as const
              ).map(([key, label]) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={opts[key]}
                    onChange={() => update({ [key]: !opts[key] })}
                  />
                  {label}
                </label>
              ))}
            </div>
            {rows.some((r) => r.locked) && (
              <p className="danger">
                {t(
                  '加密、符号链接和不支持的条目已排除。不会解密或重新加密。',
                  'Encrypted entries, symlinks and unsupported items are excluded. No decryption or re-encryption.',
                )}
              </p>
            )}
            {warnings.has('ratio') && (
              <p className="danger">
                {t(
                  '极高压缩比，可能是压缩炸弹。请核实来源或排除对应条目。',
                  'Extreme ratio. Possible ZIP bomb. Verify the source or exclude these entries.',
                )}
              </p>
            )}
            <div className="export">
              <div aria-live="polite">
                <b>
                  {t('保留', 'Keep')} {keep.length} · {t('排除', 'Exclude')}{' '}
                  {rows.length - keep.length}
                </b>
                {blocked > 0 ? (
                  <p className="danger">
                    {blocked}{' '}
                    {t(
                      '项待处理，请修复路径、更换编码、解决重名或取消保留。',
                      'blocked. Fix paths, encoding or conflicts, or uncheck affected entries.',
                    )}
                  </p>
                ) : (
                  <p>
                    {t(
                      '保留原始压缩流，导出前自动校验。',
                      'Copies compressed streams and verifies before download.',
                    )}
                  </p>
                )}
              </div>
              <button className="primary" disabled={!keep.length || blocked > 0} onClick={download}>
                <Download />
                {t('导出 UTF-8 ZIP', 'Export UTF-8 ZIP')}
              </button>
            </div>
            {status?.kind === 'zip' && (
              <p role="status" className={'error' in status ? 'danger' : 'success'}>
                {'error' in status
                  ? errorMessage(status.error, t)
                  : t(
                      '已通过结构和压缩流校验，已请求下载。',
                      'Headers and streams verified. Download requested.',
                    )}
              </p>
            )}
            <div className="export" role="group" aria-labelledby="report-title">
              <div>
                <b id="report-title">{t('导出审计报告', 'Export Audit Report')}</b>
                <p id="report-privacy">{t(...reportPrivacy)}</p>
              </div>
              <div className="report-buttons">
                {(['json', 'html'] as const).map((format) => (
                  <button
                    key={format}
                    aria-describedby="report-privacy"
                    onClick={() => downloadReport(format)}
                  >
                    <Download />
                    {format === 'json' ? 'JSON' : t('离线 HTML', 'Offline HTML')}
                  </button>
                ))}
              </div>
            </div>
            {status?.kind === 'report' && (
              <p role="status" className={status.failed ? 'danger' : 'success'}>
                {status.failed
                  ? t('无法导出审计报告。', 'Could not export the audit report.')
                  : t('已请求下载审计报告。', 'Audit report download requested.')}
              </p>
            )}
          </section>
          <Preview rows={rows} options={opts} update={update} t={t} />
        </div>
      </div>
    </>
  )
}
