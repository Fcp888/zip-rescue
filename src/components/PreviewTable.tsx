import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Folder,
  FolderOpen,
  ListTree,
} from "lucide-react";
import { available, type Encoding } from "../lib/encoding";
import type { Options, Row } from "../lib/zipAudit";
import type { Entry } from "../lib/zipInspector";
import {
  dosStamp,
  encodingName,
  issues,
  show,
  sizeText,
  type Translate,
} from "../messages";

const PAGE = 50;

type Props = {
  rows: Row[];
  options: Options;
  update: (opts: Partial<Options>) => void;
  t: Translate;
};

function entryDetails(entry: Entry) {
  const { raw, method, date, crc, compressedSize, size } = entry;
  const hex = Array.from(raw, (b) => b.toString(16).padStart(2, "0")).join(" ");
  const stamp = date ? dosStamp(entry) : "—";
  return (
    <code>
      {method === 0 ? "Store" : method === 8 ? "Deflate" : "#" + method} ·{" "}
      {sizeText(compressedSize)} → {sizeText(size)} · CRC32{" "}
      {crc.toString(16).padStart(8, "0")} · {stamp}
      <br />
      {hex}
    </code>
  );
}

export function PreviewTable({ rows, options, update, t }: Props) {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [closed, setClosed] = useState(new Set<string>());

  const filtered = useMemo(() => {
    const needle = query.toLowerCase();
    return rows
      .filter((r) => {
        if (filter === "issues" && !r.issues.length) return false;
        if (filter === "blocked" && !r.blocked) return false;
        if (filter === "omit" && r.output !== null) return false;
        return (
          !needle ||
          (r.name + " " + (r.output ?? "")).toLowerCase().includes(needle)
        );
      })
      .sort((a, b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : a.entry.id - b.entry.id,
      );
  }, [rows, query, filter]);

  const tree = useMemo(() => {
    // Keep the full paths on each leaf so pagination never loses its parent context.
    const items: (Row | string)[] = [];
    const folders = new Set<string>();
    for (const row of filtered) {
      let visible = true;
      for (
        let i = row.name.indexOf("/");
        i >= 0 && i < row.name.length - 1;
        i = row.name.indexOf("/", i + 1)
      ) {
        const parent = row.name.slice(0, i + 1);
        if (!folders.has(parent)) {
          items.push(parent);
          folders.add(parent);
        }
        if (closed.has(parent)) {
          visible = false;
          break;
        }
      }
      if (visible) items.push(row);
    }
    return items;
  }, [filtered, closed]);

  const pages = Math.max(1, Math.ceil(tree.length / PAGE));
  const current = Math.min(page, pages - 1);

  return (
    <section className="panel preview">
      <div className="toolbar">
        <h3>
          <ListTree />
          {t("文件预览", "Preview")}{" "}
          <small>
            {filtered.length} / {rows.length}
          </small>
        </h3>
        <input
          type="search"
          placeholder={t("搜索路径", "Search paths")}
          aria-label={t("搜索路径", "Search paths")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
        />
        <select
          aria-label={t("筛选", "Filter")}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setPage(0);
          }}
        >
          <option value="all">{t("全部条目", "All entries")}</option>
          <option value="issues">{t("有提示", "Flagged")}</option>
          <option value="blocked">{t("待处理", "Blocked")}</option>
          <option value="omit">{t("已排除", "Excluded")}</option>
        </select>
      </div>
      <div className="row headings">
        <span>{t("保留 · 解码路径", "Keep · Decoded path")}</span>
        <span>{t("单项编码", "Encoding")}</span>
        <span>{t("检查结果", "Findings")}</span>
        <span>{t("导出路径", "Export path")}</span>
      </div>
      {tree.slice(current * PAGE, (current + 1) * PAGE).map((r) => {
        if (typeof r === "string") {
          return (
            <button
              className="folder"
              key={"dir" + r}
              aria-expanded={!closed.has(r)}
              onClick={() => {
                const next = new Set(closed);
                if (!next.delete(r)) next.add(r);
                setClosed(next);
              }}
            >
              {closed.has(r) ? <Folder /> : <FolderOpen />}
              <bdi>{show(r)}</bdi>
            </button>
          );
        }
        const { entry, name, output, locked, issues: tags, blocked } = r;
        const { id, efs, unicode, directory } = entry;
        const auto = efs
          ? "UTF-8 · EFS"
          : unicode
            ? "0x7075"
            : encodingName(options.encoding, t);
        const Icon = directory ? Folder : FileText;
        const disabled = locked || (options.strip && tags.includes("junk"));
        const changed = output !== null && output !== name;
        return (
          <div
            key={id}
            className={
              "row " + (blocked ? "blocked" : output === null ? "omit" : "")
            }
          >
            <div className="path">
              <input
                type="checkbox"
                aria-label={t("保留 ", "Keep ") + name}
                checked={output !== null}
                disabled={disabled}
                onChange={() => {
                  const excluded = new Set(options.excluded);
                  if (!excluded.delete(id)) excluded.add(id);
                  update({ excluded });
                }}
              />
              <details>
                <summary title={t("查看文件头", "View headers")}>
                  <Icon />
                  <bdi>{show(name)}</bdi>
                </summary>
                {entryDetails(entry)}
              </details>
            </div>
            <select
              aria-label={t("单项编码 ", "Encoding for ") + name}
              value={options.overrides.get(id) ?? ""}
              onChange={(e) => {
                const overrides = new Map(options.overrides);
                if (!e.target.value) overrides.delete(id);
                else overrides.set(id, e.target.value as Encoding);
                update({ overrides });
              }}
            >
              <option value="">
                {t("默认", "Auto")} · {auto}
              </option>
              {available.map((k) => (
                <option key={k} value={k}>
                  {encodingName(k, t)}
                </option>
              ))}
            </select>
            <div className="tags">
              {tags.length ? (
                tags.map((key) => {
                  const [zh, en, color] = issues[key];
                  return (
                    <span key={key} className={"tag " + color}>
                      {t(zh, en)}
                    </span>
                  );
                })
              ) : (
                <span className="tag green">{t("正常", "Clear")}</span>
              )}
            </div>
            <div className={"output" + (changed ? " changed" : "")}>
              {output === null ? (
                t("已排除", "Excluded")
              ) : (
                <>
                  {blocked && (
                    <span className="tag rose">{t("待处理", "Blocked")}</span>
                  )}
                  <bdi>{show(output)}</bdi>
                </>
              )}
            </div>
          </div>
        );
      })}
      {!tree.length && (
        <p className="empty">
          {t("没有符合条件的条目", "No matching entries")}
        </p>
      )}
      <div className="pager">
        <small>
          {t(
            "点击文件路径可查看原始字节与 CRC。",
            "Click a path to see raw bytes and CRC.",
          )}
        </small>
        {pages > 1 && (
          <>
            <button
              disabled={!current}
              aria-label={t("上一页", "Previous")}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft />
            </button>
            {current + 1} / {pages}
            <button
              disabled={current + 1 === pages}
              aria-label={t("下一页", "Next")}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
