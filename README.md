<p align="center"><img src="public/archive.svg" width="216" alt="ZIP Rescue"></p>

# ZIP Rescue · ZIP 乱码修复台

[![CI](https://github.com/Fcp888/zip-rescue/actions/workflows/deploy-pages.yml/badge.svg?branch=main)](https://github.com/Fcp888/zip-rescue/actions/workflows/deploy-pages.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-245fec)](https://fcp888.github.io/zip-rescue/)
[![MIT License](https://img.shields.io/badge/License-MIT-047759)](LICENSE)

**修复跨平台 ZIP 文件名，清理系统杂项，在解压前检查风险。** 全部处理在浏览器内完成，文件不会上传。界面默认中文，可切换英文。

[在线体验 / Live Demo](https://fcp888.github.io/zip-rescue/) · [English](#english) · [开发与部署 / Development](#development) · [MIT](LICENSE)

![ZIP Rescue live demo showing GBK vs UTF-8 encoding scoreboard and security audit](docs/demo.png)

## 从示例开始

点击 **试用乱码示例**。应用会在内存中生成一个真正的 ZIP，里面有 9 个条目。前三个名称使用 GBK 原始字节，未设置 UTF-8 标志。比较候选样例，确认文件名后勾选 **修复危险路径**，再点击 **导出 UTF-8 ZIP**。

| 示例中的条目 | 处理结果 |
| --- | --- |
| `项目资料/设计说明.txt` 等三个中文文件 | 按 GBK 或 GB18030 解码，写成 UTF-8 |
| `Report.txt`、`report.txt` | 保留前者，将后者改为 `report_2.txt` |
| `../evil.txt` | 默认阻止导出，明确修复后变成 `evil.txt` |
| `__MACOSX/._foo`、`.DS_Store`、`Thumbs.db` | 默认排除 |

共导出 6 项。示例文件内容只有文本，危险路径用于演示。源 ZIP 始终保持原样。

### 使用自己的压缩包

1. 拖入一个 ZIP。对照候选样例和完整目录树。评分只用于排序，GBK 和 GB18030 等编码可能并列。点击路径可看原始字节、时间、大小和 CRC。
2. 全局编码只影响没有明确标记的名称。单项下拉菜单可覆盖 UTF-8 标志和 Unicode 路径提示。路径出现 `�` 时，请更换编码或取消保留。NFC 开关可合并 macOS 常见的分解字符。
3. 按“待处理”筛选，核对导出路径。修复会去掉盘符、根路径和点路径段，替换非法字符，给设备名加前缀。自动编号会处理同名、大小写冲突和文件与目录冲突。若要保留部分系统文件，先关闭批量清理，再逐项取消勾选。
4. 加密条目、符号链接、不支持的方法或标志会被排除。没有解密或重新加密功能。对异常压缩比的警告请手动核实，必要时排除相关条目。

### 对比另一压缩包 · v1.2.0

打开基准包 A，点击 **对比另一压缩包** 选择目标包 B，或在示例中点击 **对比重打包示例**。A 沿用预览编码和单项设置，B 可独立选编码。按解码路径区分大小写匹配，默认开启 NFC，可忽略两边的系统杂项。修复和排除方案不会改写对比路径。

点击统计标签筛选新增、移除、已更改、仅编码或元数据、未变。**仅比较文件头**，CRC32 或未压缩大小不同即为已更改，两者相同但名称字节、EFS 标志或 DOS 时间不同则仅元数据变化。不会解压或验证内容。重名逐项保留，优先配对相同记录，再配对大小和 CRC 相同的条目。JSON 和 Markdown 包含所有参与对比的路径和压缩包名称，不含文件内容，分享前请检查。

### 导出审计报告

在工作台的 **导出审计报告** 下点击 **JSON** 或 **离线 HTML**，即可保存当前方案。即使 ZIP 仍有待处理项，报告也会列出全部条目的修复前后路径、编码与评分、排除的杂项和风险处理情况。HTML 可直接在浏览器中离线打开。

**隐私提醒**　报告不含文件内容，但会列出压缩包名称和所有路径，包括已排除项。分享前请检查敏感信息。

### 安全与限制

- 支持单卷标准 ZIP 的 Store 与 Deflate。拒绝 ZIP64、分卷、重叠数据、文件头矛盾等情形。无法修复破损的压缩数据。
- 压缩包输入和输出各最多 256 MiB、20,000 项，单路径最多 4096 字节、64 个分隔符。原始名称和 Unicode 提示合计限制为 2 MiB、100,000 个分隔符。反斜杠字节也计入。处理时内存里会同时存在输入、输出和下载副本，低内存设备可能卡顿。
- 导出前重读 ZIP，比对数量、路径、UTF-8 标志、方法、时间、CRC 字段、大小和压缩流的每一个字节。**没有解压重算源内容的 CRC**。损坏数据和恶意文件仍可能原样保留。
- 展开大小依赖文件头。单项声明大小超过 10 MiB 且压缩比超过 100 倍会警告。嵌套压缩包、伪造大小或多个小条目的风险可能漏报。大小写和规范化检查无法覆盖每种文件系统、路径长度或解压工具。
- 输出重建标准权限和目录属性，保留 DOS 时间，丢弃注释、额外字段、可执行位、数据描述符和自解压前缀。请保留原包，特别是带签名或依赖特定权限的归档。

## English

**Recover garbled ZIP filenames, remove clutter and review extraction hazards locally.** ZIP Rescue runs in your browser. There is no upload service or telemetry.

### Try it

Switch to **EN** and select **Try Demo Garbled ZIP**. Compare the samples for GBK and GB18030. The live tree should show `项目资料/设计说明.txt`. Turn on **Sanitize paths** to change `../evil.txt` to `evil.txt`, then **Export UTF-8 ZIP**. The nine original records become six. Three metadata files are removed and `report.txt` becomes `report_2.txt`.

For your own archive, drop one ZIP onto the page. Select a candidate to update the full preview, expand a filename to inspect its bytes, and override individual entries in mixed archives. Scores are heuristics, not probabilities. A replacement character blocks export of that entry. Disable **Strip junk** to hand-pick exclusions. Review the final paths before exporting.

### Compare another ZIP · v1.2.0

Open base A and select **Compare another ZIP** to load target B, or **Compare with repacked demo** in the demo. A shares the preview codec and per-entry overrides. Choose B’s codec independently. Matching uses case-sensitive decoded paths before repair or exclusion. NFC is on by default. **Ignore junk** applies to both archives.

Filter by added, removed, changed, encoding or metadata, or unchanged. **Headers only.** A different CRC32 or uncompressed size counts as changed. With both equal, differences in filename bytes, EFS or DOS timestamps count as metadata only. Contents are never inflated or verified. Duplicate paths retain every occurrence, pairing exact matches first, then equal size and CRC. JSON and Markdown include archive names and all compared paths regardless of the visible filter. Review them before sharing. File contents stay out of both reports.

### Export Audit Report

In the Workbench, click **JSON** for structured data or **Offline HTML** for a standalone report you can open directly in a browser. Both capture the full repair plan, including encoding scores, excluded junk, findings and before/after paths, even when a filter is active or ZIP export is blocked. A planned fix does not verify the output ZIP.

**Privacy warning** — Reports omit file contents but include the archive name and every path, including excluded entries. Check for sensitive information before sharing.

### How it works

- [Inspector](src/lib/zipInspector.ts) reads the end record, central directory, local headers and optional data descriptors. It validates offsets, spans and matching metadata without inflating files.
- [Decoding](src/lib/encoding.ts) uses an explicit override first, then EFS bit 11, then a valid version-1 Info-ZIP Unicode Path hint with a matching name CRC, then the selected codec. Native decoders are probed for UTF-8, GB18030, GBK, Big5, Shift-JIS, EUC-KR, Windows-1252 and IBM866. CP437 has a built-in table. Only unmarked non-ASCII names contribute to the scores.
- [Audit](src/lib/zipAudit.ts) checks traversal, roots, drive letters, [Windows device names](https://learn.microsoft.com/en-us/windows/win32/fileio/naming-a-file), unsafe characters, duplicate paths, case and NFC conflicts. It also identifies AppleDouble, Finder, Explorer and Office lock files. Sanitizing drops traversal components and replaces invalid characters. Conflicts receive numbered suffixes. Encrypted entries, symlinks and unsupported records are excluded. There is no password handling.
- [Repacker](src/lib/zipRepacker.ts) copies compressed streams, CRC fields, sizes and DOS timestamps. It sets EFS in both headers and omits redundant Unicode hints per the [ZIP specification, section 4.6.9](https://pkware.cachefly.net/webdocs/casestudies/APPNOTE.TXT). It rewrites offsets, regularizes permissions and drops comments, extra fields, executable bits, descriptors and preambles. Keep the original if signatures or special metadata matter.
- Before download, it reparses the output, audits paths again and compares the count, names, flags, method, timestamps, sizes, CRC fields and exact compressed bytes. **The source data is never inflated to recompute its CRC.** Existing corruption and malicious contents can survive.

### Limits

Single-volume classic Store/Deflate ZIP only. ZIP64, split archives and conflicting structures are rejected. Both input and output are limited to 256 MiB and 20,000 entries. Names are limited to 4096 bytes and 64 separator bytes per path, with a combined budget of 2 MiB and 100,000 separators including Unicode hints. Backslash bytes count too. The input, output and download may coexist in memory. Large jobs can pause the main thread.

Expanded sizes are estimates from metadata. A ratio above 100× and a declared size above 10 MiB trigger a warning per entry. This can miss nested archives, forged sizes and cumulative expansion. Filesystem case rules, path length limits and extractor behavior vary. Review warnings before extracting untrusted archives.

## Development

使用 Node.js 24 和 npm。Python 3 用于独立解压验证，本地缺少 Python 时仅跳过这项测试，CI 要求执行。  
Use Node.js 24 and npm. Python 3 runs the independent `zipfile` round trip. That test skips locally when Python is unavailable and is required in CI.

```sh
npm ci
npm run dev
npx tsc --noEmit
npm test
npm run build
npm run preview
```

生产文件位于 `dist/`。使用静态 HTTP 服务打开，直接双击 HTML 可能触发浏览器模块限制。生产 CSP 限制脚本和资源来自本站，并禁止网络连接。开发服务器为热更新保留连接。

Serve `dist/` over HTTP. The production build uses relative URLs and injects `default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. The development server needs a connection for hot reload.

在 GitHub 仓库的 **Settings → Pages → Source** 选择 **GitHub Actions**。拉取请求只测试和构建，推送到 `main` 后自动部署。  
Select **GitHub Actions** as the Pages source. The [workflow](.github/workflows/deploy-pages.yml) tests and builds pull requests, then publishes only from `main` using [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

[MIT](LICENSE) © Fcp888
