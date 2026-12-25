import { useState } from "react";
import {
  BrushCleaning,
  CirclePlay,
  FolderOpen,
  Languages,
  ShieldHalf,
} from "lucide-react";
import type { Translate } from "../messages";

type Props = {
  t: Translate;
  pick: () => void;
  demo: () => void;
};

export function Welcome({ t, pick, demo }: Props) {
  const [drag, setDrag] = useState(false);
  const steps = [
    [
      t("选择或拖入 ZIP", "Drop or choose a ZIP"),
      t(
        "支持本地文件，也可直接试玩示例",
        "Use your file or try the built-in demo",
      ),
    ],
    [
      t("核对推荐编码", "Confirm auto-matched encoding"),
      t(
        "对照「乱码 → 修复后」预览，一眼放心",
        "Side-by-side preview before exporting",
      ),
    ],
    [
      t("一键导出新包", "Export clean UTF-8 ZIP"),
      t(
        "自动清理杂项、检查风险并自检压缩流",
        "Strip junk, check hazards, verify streams",
      ),
    ],
  ] as const;
  const features = [
    [
      Languages,
      "blue",
      t("文件名转码", "Filename decoding"),
      t(
        "覆盖简体中文 (GBK/GB18030)、繁体 (Big5)、日文 (Shift-JIS) 等常见编码，自动推荐并转为 UTF-8。",
        "Supports GBK, GB18030, Big5, Shift-JIS and more with auto-ranking and UTF-8 export.",
      ),
    ],
    [
      BrushCleaning,
      "green",
      t("系统杂项清理", "Clutter removal"),
      t(
        "自动识别并跳过 __MACOSX、.DS_Store、Thumbs.db 和临时锁文件。",
        "Filter out __MACOSX, .DS_Store, Thumbs.db and Office lock files automatically.",
      ),
    ],
    [
      ShieldHalf,
      "amber",
      t("安全风险检查", "Archive safety"),
      t(
        "解压前拦截路径穿越、重名冲突、符号链接、加密条目与异常压缩比。",
        "Flag path traversal, name conflicts, symlinks, encrypted entries and high ratios.",
      ),
    ],
  ] as const;

  return (
    <>
      <div className="intro">
        <h1>{t("ZIP 乱码修复台", "ZIP filename repair")}</h1>
        <p>
          {t(
            "三步把跨平台乱码压缩包修好：选包、看预览、导出干净的 UTF-8 ZIP。",
            "Fix garbled cross-platform ZIP filenames in three steps: open, preview, export clean UTF-8.",
          )}
        </p>
      </div>
      <ol className="steps" aria-label={t("使用步骤", "Steps")}>
        {steps.map(([title, desc], i) => (
          <li key={i}>
            <span className="step-num" aria-hidden="true">
              {i + 1}
            </span>
            <div>
              <strong>{title}</strong>
              <small>{desc}</small>
            </div>
          </li>
        ))}
      </ol>
      <section
        className={"drop " + (drag ? "drag" : "")}
        onDragOver={() => setDrag(true)}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
        }}
        onDrop={() => setDrag(false)}
        onClick={pick}
      >
        <img
          width="258"
          height="134"
          src="./archive.svg"
          alt=""
          draggable="false"
        />
        <h2>{t("拖放 ZIP 文件到这里", "Drop a ZIP file here")}</h2>
        <p>
          {t(
            "全程在浏览器本地处理，不上传服务器 · 支持单个 .zip（最大 256 MiB）",
            "Processed 100% locally in your browser · One .zip file up to 256 MiB",
          )}
        </p>
        <div className="actions">
          <button
            className="primary"
            onClick={(e) => {
              e.stopPropagation();
              pick();
            }}
          >
            <FolderOpen />
            {t("选择 ZIP 文件", "Choose ZIP file")}
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              demo();
            }}
          >
            <CirclePlay />
            {t("试用乱码示例", "Try Demo Garbled ZIP")}
          </button>
        </div>
      </section>
      <div className="features">
        {features.map(([Icon, color, title, body]) => (
          <article key={color}>
            <h3>
              <span className={"tile " + color}>
                <Icon />
              </span>
              {title}
            </h3>
            <p>{body}</p>
          </article>
        ))}
      </div>
    </>
  );
}
