import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  GitCompareArrows,
  X,
} from "lucide-react";
import { available, type Encoding } from "./lib/encoding";
import {
  compareArchives,
  statuses,
  type Archive,
  type Status,
} from "./lib/zipCompare";
import {
  compareMarkdown,
  comparePrivacy,
  comparisonCells,
  comparisonNote,
  statusLabels,
} from "./lib/compareReport";
import { encodingName, show, type Translate } from "./messages";

type Props = {
  base: Archive;
  target: Archive;
  setBaseEncoding: (encoding: Encoding) => void;
  setTargetEncoding: (encoding: Encoding) => void;
  close: () => void;
  save: (blob: Blob, filename: string) => void;
  t: Translate;
};
const PAGE = 50;

export function CompareResults({
  base,
  target,
  setBaseEncoding,
  setTargetEncoding,
  close,
  save,
  t,
}: Props) {
  const [nfc, setNfc] = useState(true);
  const [ignoreJunk, setIgnoreJunk] = useState(false);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [page, setPage] = useState(0);
  const [failed, setFailed] = useState(false);
  const report = useMemo(
    () => compareArchives(base, target, { nfc, ignoreJunk }),
    [
      base.entries,
      base.encoding,
      base.name,
      base.overrides,
      target,
      nfc,
      ignoreJunk,
    ],
  );
  const { rows, summary } = report;
  const filtered =
    filter === "all" ? rows : rows.filter((row) => row.status === filter);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const current = Math.min(page, pages - 1);
  const label = (s: Status) => t(statusLabels[s][0], statusLabels[s][1]);

  function download(format: "json" | "md") {
    try {
      const json = format === "json";
      const content = json
        ? JSON.stringify(report, null, 2)
        : compareMarkdown(report, t);
      const type =
        (json ? "application/json" : "text/markdown") + ";charset=utf-8";
      save(
        new Blob([content], { type }),
        base.name.replace(/\.zip$/i, "") + "-compare." + format,
      );
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }
  function selector(
    title: string,
    archive: Archive,
    change: (key: Encoding) => void,
  ) {
    return (
      <label>
        <b>{title}</b>
        <bdi>{show(archive.name)}</bdi>
        <select
          aria-label={title + t(" 编码", " encoding")}
          value={archive.encoding}
          onChange={(e) => {
            change(e.target.value as Encoding);
            setPage(0);
          }}
        >
          {available.map((key) => (
            <option key={key} value={key}>
              {encodingName(key, t)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <section className="panel compare" aria-labelledby="compare-title">
      <div className="toolbar">
        <h3 id="compare-title">
          <GitCompareArrows />
          {t("压缩包对比", "Archive comparison")}
        </h3>
        <button
          className="plain"
          onClick={close}
          aria-label={t("关闭对比", "Close comparison")}
        >
          <X />
        </button>
      </div>
      <div className="checks">
        {selector(t("基准 A", "Base A"), base, setBaseEncoding)}
        {selector(t("目标 B", "Target B"), target, setTargetEncoding)}
        <label>
          <input
            type="checkbox"
            checked={nfc}
            onChange={(e) => {
              setNfc(e.target.checked);
              setPage(0);
            }}
          />
          {t("规范化为 NFC", "Normalize to NFC")}
        </label>
        <label>
          <input
            type="checkbox"
            checked={ignoreJunk}
            onChange={(e) => {
              setIgnoreJunk(e.target.checked);
              setPage(0);
            }}
          />
          {t("忽略系统杂项", "Ignore junk")}
        </label>
      </div>
      <p>
        {t(...comparisonNote)}{" "}
        {t(
          "A 沿用预览中的编码和单项设置。",
          "A shares the preview encoding and per-entry overrides.",
        )}
      </p>
      {rows.some((r) => r.path.includes("\ufffd")) && (
        <p className="danger">
          {t(
            "路径含替换字符，可能误匹配。请核对编码。",
            "Replacement characters may cause false matches. Check the encodings.",
          )}
        </p>
      )}
      <div
        className="pills"
        aria-label={t("对比筛选", "Comparison filters")}
        role="group"
      >
        {(["all", ...statuses] as const).map((s) => (
          <button
            key={s}
            aria-pressed={filter === s}
            onClick={() => {
              setFilter(s);
              setPage(0);
            }}
          >
            {s === "all" ? t("全部", "All") : label(s)}
            <span
              className={"tag " + (s === "all" ? "slate" : statusLabels[s][2])}
            >
              {s === "all" ? rows.length : summary[s]}
            </span>
          </button>
        ))}
      </div>
      <div className="compare-scroll" key={filter + current}>
        <table aria-labelledby="compare-title">
          <thead>
            <tr>
              <th>{t("解码路径", "Decoded path")}</th>
              <th>{t("状态", "Status")}</th>
              <th>{t("编码", "Encoding")} A → B</th>
              <th>CRC32</th>
              <th>{t("未压缩大小（字节）", "Size (bytes)")}</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(current * PAGE, (current + 1) * PAGE).map((row) => {
              const { notes, encoding, crc, size } = comparisonCells(row, t);
              return (
                <tr key={row.base ? "a" + row.base.id : "b" + row.target!.id}>
                  <td>
                    <bdi>{show(row.path)}</bdi>
                    {notes && <small>{notes}</small>}
                  </td>
                  <td>
                    <span className={"tag " + statusLabels[row.status][2]}>
                      {label(row.status)}
                    </span>
                  </td>
                  <td>{encoding}</td>
                  <td>{crc}</td>
                  <td>{size}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!filtered.length && (
        <p className="empty">
          {t("没有符合条件的条目", "No matching entries")}
        </p>
      )}
      {pages > 1 && (
        <div className="pager">
          <button
            disabled={!current}
            aria-label={t("对比上一页", "Previous comparison page")}
            onClick={() => setPage(current - 1)}
          >
            <ChevronLeft />
          </button>
          {current + 1} / {pages}
          <button
            disabled={current + 1 === pages}
            aria-label={t("对比下一页", "Next comparison page")}
            onClick={() => setPage(current + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="export" role="group" aria-labelledby="compare-export">
        <div>
          <b id="compare-export">
            {t("导出对比报告", "Export Compare Report")}
          </b>
          <p id="compare-privacy">{t(...comparePrivacy)}</p>
        </div>
        <div className="report-buttons">
          {(["json", "md"] as const).map((format) => (
            <button
              key={format}
              aria-describedby="compare-privacy"
              onClick={() => download(format)}
            >
              <Download />
              {format === "json" ? "JSON" : "Markdown"}
            </button>
          ))}
        </div>
      </div>
      {failed && (
        <p role="alert" className="danger">
          {t("无法导出对比报告。", "Could not export comparison report.")}
        </p>
      )}
    </section>
  );
}
