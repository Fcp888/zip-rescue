import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Welcome } from "../src/components/Welcome";
import { RepairPanel } from "../src/components/RepairPanel";
import { Workbench } from "../src/Workbench";
import { EFS, ZipError, writeRecords } from "../src/lib/binary";
import { demoZip } from "../src/lib/demo";
import { audit, defaults } from "../src/lib/zipAudit";
import { inspectZip } from "../src/lib/zipInspector";
import { errorMessage, type Translate } from "../src/messages";
import { fixture, record } from "./fixtures";

const zh: Translate = (chinese) => chinese;
const en: Translate = (_, english) => english;

it("renders the 1-2-3 flow and prominent demo CTA on the landing page", () => {
  const html = renderToStaticMarkup(
    createElement(Welcome, { t: zh, pick: () => {}, demo: () => {} }),
  );
  expect(html).toContain('class="steps"');
  expect(html).toContain("选择或拖入 ZIP");
  expect(html).toContain("核对推荐编码");
  expect(html).toContain("一键导出新包");
  expect(html).toContain("试用乱码示例");
});

it("shows human encoding labels, recommended badge, live before/after preview and quick-fix CTA", () => {
  const zip = demoZip();
  const html = renderToStaticMarkup(
    createElement(Workbench, {
      entries: inspectZip(zip.buffer),
      name: "demo-gbk.zip",
      size: zip.byteLength,
      demo: true,
      close: () => {},
      t: zh,
    }),
  );
  expect(html).toContain("简体中文 (GB18030)");
  expect(html).toContain("简体中文 (GBK)");
  expect(html).toContain("日文 (Shift-JIS)");
  expect(html).toContain("繁体中文 (Big5)");
  expect(html).toContain("rec-badge");
  expect(html).toContain("推荐");
  expect(html).toContain("乱码原名 → 修复后预览");
  expect(html).toContain("项目资料/设计说明.txt");
  expect(html).toContain("一键修复危险路径");
  expect(html).toContain("换一个包");
});

it("explains encrypted-only archives clearly without crashing export UI", () => {
  const zip = fixture(record("secret.txt", { flags: 1 }));
  const html = renderToStaticMarkup(
    createElement(Workbench, {
      entries: inspectZip(zip.buffer),
      name: "secret.zip",
      size: zip.byteLength,
      close: () => {},
      t: en,
    }),
  );
  expect(html).toContain("Encrypted entries were skipped automatically");
  expect(html).toContain("No entries left to export");
  expect(html).toMatch(/<button class="primary" disabled=""/);
});

it("provides friendly actionable messages for common archive errors", () => {
  expect(errorMessage(new ZipError("format"), zh)).toContain(
    "不是有效的标准 ZIP",
  );
  expect(errorMessage(new ZipError("split"), zh)).toContain("分卷 ZIP");
  expect(errorMessage(new ZipError("zip64"), zh)).toContain("ZIP64");
  expect(errorMessage(new ZipError("limit"), zh)).toContain("256 MiB");
});

it("wires every modular CSS @import target under src/styles", () => {
  const entry = readFileSync(resolve("src/styles/index.css"), "utf8");
  const targets = [...entry.matchAll(/@import\s+['"]\.\/([^'"]+)['"]/g)].map(
    (m) => m[1],
  );
  expect(targets.length).toBeGreaterThanOrEqual(5);
  for (const file of targets) {
    expect(existsSync(resolve("src/styles", file))).toBe(true);
  }
});

it("deduplicates auto-fixable count and skips unfixable lossy or slash-mismatch items", () => {
  const zip = writeRecords([
    record("../a.txt", { flags: EFS }),
    record("dup.txt", { flags: EFS }),
    record("dup.txt", { flags: EFS }),
    record([214, 208]), // invalid UTF-8 -> lossy
  ]);
  const opts = { ...defaults("utf-8"), sanitize: false, resolve: false };
  const rows = audit(inspectZip(zip.buffer), opts);
  const html = renderToStaticMarkup(
    createElement(RepairPanel, {
      rows,
      opts,
      status: undefined,
      onUpdate: () => {},
      onDownloadZip: () => {},
      onDownloadReport: () => {},
      onReset: () => {},
      t: zh,
    }),
  );
  // Only ../a.txt (sanitize) and the second dup.txt (resolve) are unblocked by auto rules.
  expect(html).toContain("有 2 项可用自动规则直接修复");

  // Lossy entry with path hazard must not show quick-fix button.
  const lossyZip = fixture(record([46, 46, 47, 214, 208]));
  const lossyOpts = { ...defaults("utf-8"), sanitize: false, resolve: true };
  const lossyRows = audit(inspectZip(lossyZip.buffer), lossyOpts);
  const lossyHtml = renderToStaticMarkup(
    createElement(RepairPanel, {
      rows: lossyRows,
      opts: lossyOpts,
      status: undefined,
      onUpdate: () => {},
      onDownloadZip: () => {},
      onDownloadReport: () => {},
      onReset: () => {},
      t: zh,
    }),
  );
  expect(lossyHtml).not.toContain("quick-fix");
});
