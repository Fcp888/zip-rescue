import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  BookOpen,
  BrushCleaning,
  CirclePlay,
  FolderOpen,
  Languages,
  LockKeyhole,
  ShieldCheck,
  ShieldHalf,
  X,
} from 'lucide-react'
import { demoZip } from './lib/demo'
import { inspectZip, type Entry } from './lib/zipInspector'
import { check, MAX_BYTES } from './lib/binary'
import { errorMessage, type Translate } from './messages'
import { Workbench } from './Workbench'
import './style.css'

function Welcome({ t, pick, demo }: { t: Translate; pick: () => void; demo: () => void }) {
  const [drag, setDrag] = useState(false)
  return (
    <>
      <div className="intro">
        <h1>{t('ZIP 乱码修复台', 'ZIP filename repair')}</h1>
        <p>
          {t(
            '修复文件名乱码，清理系统杂项，排查压缩包中的安全隐患。',
            'Recover readable filenames, remove clutter and check for unsafe paths.',
          )}
        </p>
      </div>
      <section
        className={'drop ' + (drag ? 'drag' : '')}
        onDragOver={() => setDrag(true)}
        onDragLeave={() => setDrag(false)}
        onDrop={() => setDrag(false)}
        onClick={pick}
      >
        <img width="258" height="134" src="./archive.svg" alt="" draggable="false" />
        <h2>{t('拖放 ZIP 文件到这里', 'Drop a ZIP file here')}</h2>
        <p>{t('支持单个 .zip 文件，最大 256 MiB', 'One .zip file, up to 256 MiB')}</p>
        <div className="actions">
          <button
            className="primary"
            onClick={(e) => {
              e.stopPropagation()
              pick()
            }}
          >
            <FolderOpen />
            {t('选择 ZIP 文件', 'Choose ZIP file')}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation()
              demo()
            }}
          >
            <CirclePlay />
            {t('试用乱码示例', 'Try Demo Garbled ZIP')}
          </button>
        </div>
      </section>
      <div className="features">
        {(
          [
            [
              Languages,
              'blue',
              t('文件名转码', 'Filename decoding'),
              t(
                '对比 GBK、Big5、Shift-JIS 等编码，逐项预览并转为 UTF-8。',
                'Compare GBK, Big5, Shift-JIS and more. Preview each name before UTF-8 export.',
              ),
            ],
            [
              BrushCleaning,
              'green',
              t('系统杂项清理', 'Clutter removal'),
              t(
                '识别并移除 __MACOSX、.DS_Store 和 Thumbs.db 等隐藏文件。',
                'Filter out __MACOSX, .DS_Store, Thumbs.db and other system files.',
              ),
            ],
            [
              ShieldHalf,
              'amber',
              t('安全风险检查', 'Archive safety'),
              t(
                '检查路径穿越、重名冲突、符号链接与异常压缩比。',
                'Flag path traversal, name conflicts, symlinks and extreme compression ratios.',
              ),
            ],
          ] as const
        ).map(([Icon, color, title, body]) => (
          <article key={color}>
            <h3>
              <span className={'tile ' + color}>
                <Icon />
              </span>
              {title}
            </h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </>
  )
}

function App() {
  const [en, setEn] = useState(false)
  const t: Translate = (zh, english) => (en ? english : zh)
  const file = useRef<HTMLInputElement>(null),
    help = useRef<HTMLDialogElement>(null)
  const [archive, setArchive] = useState<{
    entries: Entry[]
    name: string
    size: number
    id: number
    demo: boolean
  } | null>(null)
  const serial = useRef(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>()
  useEffect(() => {
    document.documentElement.lang = en ? 'en' : 'zh-CN'
    document.title = en ? 'ZIP Rescue · ZIP filename repair' : 'ZIP Rescue · ZIP 乱码修复与安全检查'
  }, [en])
  async function open(input?: File) {
    const id = ++serial.current
    setError(undefined)
    setBusy(true)
    try {
      if (input) check(input.size <= MAX_BYTES, 'limit')
      const buffer = input ? await input.arrayBuffer() : demoZip().buffer
      if (id !== serial.current) return
      setArchive({
        entries: inspectZip(buffer),
        name: input?.name ?? 'demo-gbk.zip',
        size: buffer.byteLength,
        demo: !input,
        id,
      })
    } catch (e) {
      if (serial.current === id) setError(e)
    } finally {
      if (serial.current === id) setBusy(false)
    }
  }
  const pick = () => file.current?.click()
  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (!archive && e.dataTransfer.files.length === 1) open(e.dataTransfer.files[0])
        else if (!archive) setError(new Error())
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => {
          const input = e.target.files?.[0]
          if (input) open(input)
          e.target.value = ''
        }}
      />
      <header>
        <nav>
          <div className="brand">
            <img src="./logo.svg" width="34" height="34" alt="" />
            ZIP Rescue
          </div>
          <div className="local">
            <ShieldCheck />
            {t('仅在本地处理', 'Local processing')}
          </div>
          <div className="switch">
            {['中文', 'EN'].map((label, i) => (
              <button key={label} aria-pressed={!!i === en} onClick={() => setEn(!!i)}>
                {label}
              </button>
            ))}
          </div>
          <button
            className="guide"
            onClick={() => help.current?.showModal()}
            aria-label={t('使用指南', 'Guide')}
          >
            <BookOpen />
            <span>{t('使用指南', 'Guide')}</span>
          </button>
        </nav>
      </header>
      <main className={archive ? 'wide' : ''}>
        {busy && <p role="status">{t('正在读取…', 'Reading…')}</p>}
        {!!error && (
          <div className="alert" role="alert">
            {errorMessage(error, t)}
            <button
              className="plain"
              aria-label={t('关闭', 'Close')}
              onClick={() => setError(undefined)}
            >
              <X />
            </button>
          </div>
        )}
        {archive ? (
          <Workbench
            key={archive.id}
            {...archive}
            t={t}
            close={() => {
              setArchive(null)
              setError(undefined)
            }}
          />
        ) : (
          <Welcome t={t} pick={pick} demo={() => open()} />
        )}
      </main>
      <footer>
        <span>
          <LockKeyhole />
          {t(
            '文件始终留在你的设备上，不会上传至服务器。',
            'Your files stay on this device. Nothing is uploaded.',
          )}
        </span>
        <span>ZIP Rescue · v1.2.0 · MIT</span>
      </footer>
      <dialog ref={help}>
        <h2>
          {t('使用指南', 'Quick guide')}
          <button
            className="plain"
            aria-label={t('关闭', 'Close')}
            onClick={() => help.current?.close()}
          >
            <X />
          </button>
        </h2>
        <ol>
          <li>
            {t(
              '选择一个 ZIP，或试用内置乱码示例。只读取文件头和压缩数据，不会解压到磁盘。',
              'Choose one ZIP or try the demo. The app reads headers and compressed data without extracting to disk.',
            )}
          </li>
          <li>
            {t(
              '比较候选编码的样例和分数，以预览中可读的文件名为准。点击路径可查看原始字节，单独指定编码。',
              'Compare the samples and scores. Check readability in the preview. Click a path for raw bytes and use its encoding menu to override the guess.',
            )}
          </li>
          <li>
            {t(
              '核对排除项。含危险路径的条目需要勾选修复或手动排除。符号链接、加密及不支持的条目会强制排除。',
              'Review exclusions. Repair or exclude unsafe paths. Symlinks, encrypted and unsupported entries are always skipped.',
            )}
          </li>
          <li>
            {t(
              '导出时会比对文件头与压缩流。原始数据损坏、病毒和压缩炸弹仍可能存在，请谨慎解压。',
              'Export compares headers and compressed streams. Original corruption, malware or ZIP bombs may remain. Extract with care.',
            )}
          </li>
        </ol>
        <p>
          {t(
            '支持单卷标准 ZIP（存储 / Deflate），不支持 ZIP64。上限为 256 MiB、20,000 项。每条路径最多 4096 字节和 64 个分隔符，名称合计不超过 2 MiB 和 100,000 个分隔符（含 Unicode 提示）。',
            'Single-volume classic ZIP (Store / Deflate), up to 256 MiB and 20,000 entries. No ZIP64. Names including Unicode hints are limited to 4096 bytes and 64 separators per path, 2 MiB and 100,000 separators in total.',
          )}
        </p>
      </dialog>
    </div>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
