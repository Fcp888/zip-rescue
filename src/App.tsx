import { useEffect, useRef, useState } from "react";
import { BookOpen, LockKeyhole, ShieldCheck, X } from "lucide-react";
import { demoZip } from "./lib/demo";
import { inspectZip, type Entry } from "./lib/zipInspector";
import { check, MAX_BYTES } from "./lib/binary";
import { Welcome } from "./components/Welcome";
import { Workbench } from "./Workbench";
import { errorMessage, type Translate } from "./messages";

type LoadedArchive = {
  entries: Entry[];
  name: string;
  size: number;
  id: number;
  demo: boolean;
};

export function App() {
  const [en, setEn] = useState(false);
  const t: Translate = (zh, english) => (en ? english : zh);
  const file = useRef<HTMLInputElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const helpBackdropDown = useRef(false);
  const serial = useRef(0);
  const [archive, setArchive] = useState<LoadedArchive | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [dropWarning, setDropWarning] = useState<[string, string]>();
  const [resetDone, setResetDone] = useState(false);

  useEffect(() => {
    document.documentElement.lang = en ? "en" : "zh-CN";
    document.title = en
      ? "ZIP Rescue · ZIP filename repair"
      : "ZIP Rescue · ZIP 乱码修复与安全检查";
  }, [en]);

  async function open(input?: File) {
    const id = ++serial.current;
    setError(undefined);
    setDropWarning(undefined);
    setResetDone(false);
    setBusy(true);
    try {
      if (input) check(input.size <= MAX_BYTES, "limit");
      const buffer = input ? await input.arrayBuffer() : demoZip().buffer;
      if (id !== serial.current) return;
      setArchive({
        entries: inspectZip(buffer),
        name: input?.name ?? "demo-gbk.zip",
        size: buffer.byteLength,
        demo: !input,
        id,
      });
    } catch (e) {
      if (serial.current === id) setError(e);
    } finally {
      if (serial.current === id) setBusy(false);
    }
  }

  function reset() {
    serial.current++;
    setArchive(null);
    setError(undefined);
    setDropWarning(undefined);
    setBusy(false);
    setResetDone(true);
  }

  const pick = () => file.current?.click();

  return (
    <div
      className="app"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const files = e.dataTransfer.files;
        if (!files.length) {
          setError(undefined);
          setDropWarning([
            "未检测到文件，请拖入单个 .zip 文件。",
            "No file detected. Drop a single .zip file.",
          ]);
          return;
        }
        if (archive) {
          setError(undefined);
          setDropWarning([
            "当前已打开压缩包，请先点击「重新选择」或「换一个包」返回首页后再拖入新 ZIP。",
            "An archive is already open. Click Start over or Reset before dropping another ZIP.",
          ]);
          return;
        }
        if (files.length > 1) {
          setError(undefined);
          setDropWarning([
            `一次仅支持拖入 1 个 .zip 文件（当前检测到 ${files.length} 个）。`,
            `Drop only one .zip file at a time (${files.length} detected).`,
          ]);
          return;
        }
        setDropWarning(undefined);
        open(files[0]);
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        accept=".zip,application/zip"
        onChange={(e) => {
          const input = e.target.files?.[0];
          if (input) open(input);
          e.target.value = "";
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
            {t("仅在本地处理", "Local processing")}
          </div>
          <div className="switch">
            {["中文", "EN"].map((label, i) => (
              <button
                key={label}
                aria-pressed={!!i === en}
                onClick={() => setEn(!!i)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="guide"
            onClick={() => help.current?.showModal()}
            aria-label={t("使用指南", "Guide")}
          >
            <BookOpen />
            <span>{t("使用指南", "Guide")}</span>
          </button>
        </nav>
      </header>
      <main className={archive ? "wide" : ""}>
        {busy && <p role="status">{t("正在读取…", "Reading…")}</p>}
        {resetDone && !archive && (
          <div className="notice" role="status">
            <span>
              {t(
                "已返回首页，可选择新的 ZIP 文件。",
                "Returned home. Ready for another ZIP file.",
              )}
            </span>
            <button
              className="plain"
              aria-label={t("关闭提示", "Dismiss notice")}
              onClick={() => setResetDone(false)}
            >
              <X />
            </button>
          </div>
        )}
        {(!!error || !!dropWarning) && (
          <div className="alert" role="alert">
            <span>{dropWarning ? t(...dropWarning) : errorMessage(error, t)}</span>
            <button
              className="plain"
              aria-label={t("关闭", "Close")}
              onClick={() => {
                setError(undefined);
                setDropWarning(undefined);
              }}
            >
              <X />
            </button>
          </div>
        )}
        {archive ? (
          <Workbench key={archive.id} {...archive} t={t} close={reset} />
        ) : (
          <Welcome t={t} pick={pick} demo={() => open()} />
        )}
      </main>
      <footer>
        <span>
          <LockKeyhole />
          {t(
            "文件始终留在你的设备上，不会上传至服务器。",
            "Your files stay on this device. Nothing is uploaded.",
          )}
        </span>
        <span>ZIP Rescue · v1.2.0 · MIT</span>
      </footer>
      <dialog
        ref={help}
        aria-labelledby="guide-title"
        onClose={() => {
          helpBackdropDown.current = false;
        }}
        onPointerDown={(e) => {
          helpBackdropDown.current = e.target === e.currentTarget;
        }}
        onClick={(e) => {
          if (helpBackdropDown.current && e.target === e.currentTarget) {
            help.current?.close();
          }
          helpBackdropDown.current = false;
        }}
      >
        <h2 id="guide-title">
          {t("使用指南", "Quick guide")}
          <button
            className="plain"
            aria-label={t("关闭", "Close")}
            onClick={() => help.current?.close()}
          >
            <X />
          </button>
        </h2>
        <ol>
          <li>
            {t(
              "选择一个 ZIP，或试用内置乱码示例。只读取文件头和压缩数据，不会解压到磁盘。",
              "Choose one ZIP or try the demo. The app reads headers and compressed data without extracting to disk.",
            )}
          </li>
          <li>
            {t(
              "比较候选编码的样例和分数，以预览中可读的文件名为准。点击路径可查看原始字节，单独指定编码。",
              "Compare the samples and scores. Check readability in the preview. Click a path for raw bytes and use its encoding menu to override the guess.",
            )}
          </li>
          <li>
            {t(
              "核对排除项。含危险路径的条目需要勾选修复或手动排除。符号链接、加密及不支持的条目会强制排除。",
              "Review exclusions. Repair or exclude unsafe paths. Symlinks, encrypted and unsupported entries are always skipped.",
            )}
          </li>
          <li>
            {t(
              "导出时会比对文件头与压缩流。原始数据损坏、病毒和压缩炸弹仍可能存在，请谨慎解压。",
              "Export compares headers and compressed streams. Original corruption, malware or ZIP bombs may remain. Extract with care.",
            )}
          </li>
        </ol>
        <p>
          {t(
            "支持单卷标准 ZIP（存储 / Deflate），不支持 ZIP64。上限为 256 MiB、20,000 项。每条路径最多 4096 字节和 64 个分隔符，名称合计不超过 2 MiB 和 100,000 个分隔符（含 Unicode 提示）。",
            "Single-volume classic ZIP (Store / Deflate), up to 256 MiB and 20,000 entries. No ZIP64. Names including Unicode hints are limited to 4096 bytes and 64 separators per path, 2 MiB and 100,000 separators in total.",
          )}
        </p>
      </dialog>
    </div>
  );
}
