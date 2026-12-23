import { useMemo, useRef, useState } from "react";
import { ArrowLeft, FileArchive, GitCompareArrows } from "lucide-react";
import { audit, defaults, type Options } from "./lib/zipAudit";
import { rankEncodings } from "./lib/encoding";
import { inspectZip, type Entry } from "./lib/zipInspector";
import { check, MAX_BYTES } from "./lib/binary";
import { CompareResults } from "./CompareResults";
import type { Archive } from "./lib/zipCompare";
import { repack } from "./lib/zipRepacker";
import { buildAuditReport, reportJson } from "./lib/auditReport";
import { reportHtml } from "./lib/reportHtml";
import { saveBlob } from "./lib/download";
import { EncodingPicker } from "./components/EncodingPicker";
import { RepairPanel, type ExportStatus } from "./components/RepairPanel";
import { PreviewTable } from "./components/PreviewTable";
import { errorMessage, sizeText, type Translate } from "./messages";

type Props = {
  entries: Entry[];
  name: string;
  size: number;
  t: Translate;
  close: () => void;
  demo?: boolean;
};

export async function readTarget(file: File): Promise<Archive> {
  check(file.size <= MAX_BYTES, "limit");
  const entries = inspectZip(await file.arrayBuffer());
  return { name: file.name, entries, encoding: rankEncodings(entries)[0].key };
}

export function repackedDemo(entries: Entry[]): Archive {
  const bytes = repack(audit(entries, { ...defaults("gbk"), sanitize: true }));
  return {
    name: "demo-repacked.zip",
    entries: inspectZip(bytes.buffer),
    encoding: "utf-8",
  };
}

export function Workbench({ entries, name, size, t, close, demo }: Props) {
  const scores = useMemo(() => rankEncodings(entries), [entries]);
  const [opts, setOpts] = useState(() => defaults(scores[0].key));
  const picker = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<Archive>();
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<unknown>();
  const [status, setStatus] = useState<ExportStatus>();

  const rows = useMemo(() => audit(entries, opts), [entries, opts]);
  const expandedSize = useMemo(
    () => entries.reduce((sum, e) => sum + e.size, 0),
    [entries],
  );
  const base = name.replace(/\.zip$/i, "");

  function update(partial: Partial<Options>) {
    setOpts((prev) => ({ ...prev, ...partial }));
    setStatus(undefined);
  }

  async function compare(file?: File) {
    setReading(true);
    setReadError(undefined);
    setTarget(undefined);
    try {
      setTarget(file ? await readTarget(file) : repackedDemo(entries));
    } catch (e) {
      setReadError(e);
    } finally {
      setReading(false);
    }
  }

  function downloadZip() {
    try {
      const bytes = repack(rows);
      saveBlob(
        new Blob([bytes], { type: "application/zip" }),
        base + "-rescued.zip",
      );
      setStatus({ kind: "zip" });
    } catch (e) {
      setStatus({ kind: "zip", error: e });
    }
  }

  function downloadReport(format: "json" | "html") {
    try {
      const report = buildAuditReport(name, size, rows, opts, scores);
      const content =
        format === "json" ? reportJson(report) : reportHtml(report, t);
      const type = format === "json" ? "application/json" : "text/html";
      saveBlob(
        new Blob([content], { type: type + ";charset=utf-8" }),
        base + "-audit." + format,
      );
      setStatus({ kind: "report", failed: false });
    } catch {
      setStatus({ kind: "report", failed: true });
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
            {sizeText(size)} · {rows.length} {t("项", "entries")} ·{" "}
            {t("预计解压", "Expanded")} {sizeText(expandedSize)}
          </p>
        </div>
        <div className="summary-actions">
          <input
            hidden
            ref={picker}
            type="file"
            accept=".zip,application/zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) compare(file);
            }}
          />
          <button disabled={reading} onClick={() => picker.current?.click()}>
            <GitCompareArrows />
            {t("对比另一压缩包", "Compare another ZIP")}
          </button>
          {demo && (
            <button disabled={reading} onClick={() => compare()}>
              {t("对比重打包示例", "Compare with repacked demo")}
            </button>
          )}
          <button onClick={close}>
            <ArrowLeft />
            {t("重新选择", "Start over")}
          </button>
        </div>
      </div>
      {reading && (
        <p role="status">{t("正在读取目标压缩包…", "Reading target ZIP…")}</p>
      )}
      {!!readError && (
        <p className="danger" role="alert">
          B · {errorMessage(readError, t)}
        </p>
      )}
      {target && (
        <CompareResults
          base={{
            name,
            entries,
            encoding: opts.encoding,
            overrides: opts.overrides,
          }}
          target={target}
          setBaseEncoding={(encoding) => update({ encoding })}
          setTargetEncoding={(encoding) => setTarget({ ...target, encoding })}
          save={saveBlob}
          close={() => setTarget(undefined)}
          t={t}
        />
      )}
      <div className="layout">
        <aside>
          <EncodingPicker
            entries={entries}
            scores={scores}
            selected={opts.encoding}
            onSelect={(encoding) => update({ encoding })}
            t={t}
          />
        </aside>
        <div className="work">
          <RepairPanel
            rows={rows}
            opts={opts}
            status={status}
            onUpdate={update}
            onDownloadZip={downloadZip}
            onDownloadReport={downloadReport}
            onReset={close}
            t={t}
          />
          <PreviewTable rows={rows} options={opts} update={update} t={t} />
        </div>
      </div>
    </>
  );
}
