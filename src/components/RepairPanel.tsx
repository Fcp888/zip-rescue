import { useMemo } from "react";
import {
  Download,
  RotateCcw,
  SlidersHorizontal,
  WandSparkles,
} from "lucide-react";
import { audit, type Options, type Row } from "../lib/zipAudit";
import { errorMessage, reportPrivacy, type Translate } from "../messages";

export type ExportStatus =
  | { kind: "zip"; error?: unknown }
  | { kind: "report"; failed: boolean }
  | undefined;

type Props = {
  rows: Row[];
  opts: Options;
  status: ExportStatus;
  onUpdate: (partial: Partial<Options>) => void;
  onDownloadZip: () => void;
  onDownloadReport: (format: "json" | "html") => void;
  onReset: () => void;
  t: Translate;
};

export function RepairPanel({
  rows,
  opts,
  status,
  onUpdate,
  onDownloadZip,
  onDownloadReport,
  onReset,
  t,
}: Props) {
  const keep = rows.filter((r) => r.output !== null);
  const blockedRows = keep.filter((r) => r.blocked);
  const blocked = blockedRows.length;
  const warnings = new Set(rows.flatMap((r) => r.issues));
  const hasEncrypted = rows.some((r) => r.entry.encrypted);
  const hasOtherLocked = rows.some((r) => r.locked && !r.entry.encrypted);
  const { pathFixableCount, conflictFixableCount, autoFixableCount } =
    useMemo(() => {
      const blockedIds = new Set(
        rows.filter((r) => r.output !== null && r.blocked).map((r) => r.entry.id),
      );
      if (!blockedIds.size || (opts.sanitize && opts.resolve)) {
        return {
          pathFixableCount: 0,
          conflictFixableCount: 0,
          autoFixableCount: 0,
        };
      }
      const entries = rows.map((r) => r.entry);
      const pathFixable = new Set<number>();
      if (!opts.sanitize) {
        for (const r of audit(entries, { ...opts, sanitize: true })) {
          if (blockedIds.has(r.entry.id) && r.output !== null && !r.blocked) {
            pathFixable.add(r.entry.id);
          }
        }
      }
      const conflictFixable = new Set<number>();
      if (!opts.resolve) {
        for (const r of audit(entries, { ...opts, resolve: true })) {
          if (blockedIds.has(r.entry.id) && r.output !== null && !r.blocked) {
            conflictFixable.add(r.entry.id);
          }
        }
      }
      return {
        pathFixableCount: pathFixable.size,
        conflictFixableCount: conflictFixable.size,
        autoFixableCount: new Set([...pathFixable, ...conflictFixable]).size,
      };
    }, [rows, opts]);

  return (
    <section className="panel plan">
      <h3>
        <SlidersHorizontal />
        {t("修复选项", "Repair options")}
      </h3>
      <div className="checks">
        {(
          [
            ["nfc", t("规范化为 NFC", "Normalize to NFC")],
            ["strip", t("清理系统杂项", "Strip junk")],
            ["resolve", t("重名自动加序号", "Number conflicts")],
            ["sanitize", t("修复危险路径", "Sanitize paths")],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={opts[key]}
              onChange={() => onUpdate({ [key]: !opts[key] })}
            />
            {label}
          </label>
        ))}
      </div>
      {hasEncrypted && (
        <p className="danger">
          {t(
            "检测到加密条目：已自动跳过，不会影响其余正常文件的修复与导出（本工具不解密或重新加密）。",
            "Encrypted entries were skipped automatically so other files can still be repaired (no decryption or re-encryption).",
          )}
        </p>
      )}
      {hasOtherLocked && (
        <p className="danger">
          {t(
            "符号链接和不支持的条目已自动排除，不会写入导出包。",
            "Symlinks and unsupported entries are excluded automatically.",
          )}
        </p>
      )}
      {warnings.has("ratio") && (
        <p className="danger">
          {t(
            "发现极高压缩比，可能是压缩炸弹。请核实来源或取消勾选对应条目。",
            "Extreme ratio detected. Possible ZIP bomb. Verify the source or exclude those entries.",
          )}
        </p>
      )}
      {(pathFixableCount > 0 || conflictFixableCount > 0) && (
        <div className="quick-fix">
          <span>
            {t(
              `有 ${autoFixableCount} 项可用自动规则直接修复：`,
              `${autoFixableCount} blocked items can be fixed automatically:`,
            )}
          </span>
          {pathFixableCount > 0 && (
            <button onClick={() => onUpdate({ sanitize: true })}>
              <WandSparkles />
              {t("一键修复危险路径", "Sanitize unsafe paths")}
            </button>
          )}
          {conflictFixableCount > 0 && (
            <button onClick={() => onUpdate({ resolve: true })}>
              <WandSparkles />
              {t("一键重名加序号", "Number conflicts")}
            </button>
          )}
        </div>
      )}
      <div className="export">
        <div aria-live="polite">
          <b>
            {t("保留", "Keep")} {keep.length} · {t("排除", "Exclude")}{" "}
            {rows.length - keep.length}
          </b>
          {!keep.length ? (
            <p className="danger">
              {t(
                "当前没有可导出的条目（可能全部已加密、不支持或已排除）。",
                "No entries left to export (all items may be encrypted, unsupported, or excluded).",
              )}
            </p>
          ) : blocked > 0 ? (
            <p className="danger">
              {blocked}{" "}
              {t(
                "项待处理，请修复路径、更换编码、解决重名或取消保留。",
                "blocked. Fix paths, encoding or conflicts, or uncheck affected entries.",
              )}
            </p>
          ) : (
            <p>
              {t(
                "保留原始压缩流，导出前自动校验。",
                "Copies compressed streams and verifies before download.",
              )}
            </p>
          )}
        </div>
        <button
          className="primary"
          disabled={!keep.length || blocked > 0}
          onClick={onDownloadZip}
        >
          <Download />
          {t("导出 UTF-8 ZIP", "Export UTF-8 ZIP")}
        </button>
      </div>
      {status?.kind === "zip" && (
        <p role="status" className={"error" in status ? "danger" : "success"}>
          {"error" in status
            ? errorMessage(status.error, t)
            : t(
                "已通过结构和压缩流校验，已开始下载。原压缩包保持不变。",
                "Headers and streams verified. Download started. Your original ZIP is untouched.",
              )}
        </p>
      )}
      <div className="export" role="group" aria-labelledby="report-title">
        <div>
          <b id="report-title">{t("导出审计报告", "Export Audit Report")}</b>
          <p id="report-privacy">{t(...reportPrivacy)}</p>
        </div>
        <div className="report-buttons">
          {(["json", "html"] as const).map((format) => (
            <button
              key={format}
              aria-describedby="report-privacy"
              onClick={() => onDownloadReport(format)}
            >
              <Download />
              {format === "json" ? "JSON" : t("离线 HTML", "Offline HTML")}
            </button>
          ))}
          <button onClick={onReset}>
            <RotateCcw />
            {t("换一个包", "Reset")}
          </button>
        </div>
      </div>
      {status?.kind === "report" && (
        <p role="status" className={status.failed ? "danger" : "success"}>
          {status.failed
            ? t("无法导出审计报告。", "Could not export the audit report.")
            : t("已请求下载审计报告。", "Audit report download requested.")}
        </p>
      )}
    </section>
  );
}
