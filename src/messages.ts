import { ZipError, type ErrorCode } from "./lib/binary";
import type { Encoding } from "./lib/encoding";
import type { Issue } from "./lib/zipAudit";

export type Translate = (zh: string, en: string) => string;

export function show(name: string) {
  return name.replace(
    /[\x00-\x1f\x7f-\x9f\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069]/g,
    (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  );
}

export const reportPrivacy = [
  "报告含压缩包名称和全部路径（包括已排除项），分享前请检查敏感信息。",
  "Reports include the archive name and all paths, even excluded ones. Check for sensitive information before sharing.",
] as const;

export const encodingDescriptions: Record<
  Encoding,
  { name: [string, string]; hint: [string, string] }
> = {
  gb18030: {
    name: ["简体中文 (GB18030)", "Simplified Chinese (GB18030)"],
    hint: ["国标全集 · 兼容 GBK", "Full GB standard · GBK compatible"],
  },
  gbk: {
    name: ["简体中文 (GBK)", "Simplified Chinese (GBK)"],
    hint: ["Windows 旧版中文压缩包", "Legacy Windows Chinese"],
  },
  "utf-8": {
    name: ["通用 UTF-8", "UTF-8"],
    hint: ["macOS / Linux / 新版工具", "macOS / Linux / Modern"],
  },
  big5: {
    name: ["繁体中文 (Big5)", "Traditional Chinese (Big5)"],
    hint: ["港澳台旧版压缩包", "Legacy HK / Taiwan"],
  },
  shift_jis: {
    name: ["日文 (Shift-JIS)", "Japanese (Shift-JIS)"],
    hint: ["日本 Windows 压缩包", "Legacy Windows Japanese"],
  },
  "euc-kr": {
    name: ["韩文 (EUC-KR)", "Korean (EUC-KR)"],
    hint: ["韩国 Windows 压缩包", "Legacy Windows Korean"],
  },
  cp437: {
    name: ["DOS 英文/符号 (CP437)", "DOS Latin (CP437)"],
    hint: ["老式 ZIP 默认编码", "Classic ZIP default"],
  },
  "windows-1252": {
    name: ["西欧语言 (Windows-1252)", "Western European (Windows-1252)"],
    hint: ["欧洲旧版 Windows", "Legacy Western Windows"],
  },
  ibm866: {
    name: ["俄文 (IBM866)", "Cyrillic (IBM866)"],
    hint: ["西里尔文 DOS / 旧版工具", "Legacy Cyrillic / DOS"],
  },
};

export function encodingName(key: Encoding, t: Translate) {
  return t(...encodingDescriptions[key].name);
}

export function encodingHint(key: Encoding, t: Translate) {
  return t(...encodingDescriptions[key].hint);
}

export const issues: Record<Issue, [string, string, string]> = {
  junk: ["系统杂项", "Junk", "slate"],
  traversal: ["路径穿越", "Zip Slip", "rose"],
  absolute: ["绝对路径", "Absolute", "rose"],
  drive: ["盘符", "Drive", "rose"],
  windows: ["非法路径", "Invalid path", "amber"],
  device: ["设备名", "Device name", "amber"],
  duplicate: ["路径重复", "Duplicate", "amber"],
  collision: ["重名冲突", "Name conflict", "amber"],
  symlink: ["符号链接", "Symlink", "rose"],
  encrypted: ["已加密", "Encrypted", "rose"],
  ratio: ["异常压缩比", "High ratio", "rose"],
  unsupported: ["不支持", "Unsupported", "slate"],
  lossy: ["解码有损", "Lossy", "rose"],
  shadow: ["备用路径危险", "Unsafe alias", "rose"],
};

const messages: Record<ErrorCode, [string, string]> = {
  format: [
    "无法读取：这不是有效的标准 ZIP 文件，或文件已损坏（也可能是重命名后的 RAR/7z）。请确认原文件可正常打开。",
    "Invalid or corrupted classic ZIP file (or a renamed RAR/7z). Make sure the original archive opens normally.",
  ],
  split: [
    "暂不支持分卷 ZIP（如 .z01/.zip.001），请先合并为单个 .zip 再试。",
    "Split ZIP volumes are unsupported. Combine them into one .zip first.",
  ],
  zip64: [
    "暂不支持 ZIP64 大包格式，请用压缩工具另存为标准 ZIP 后再试。",
    "ZIP64 archives are unsupported. Re-save as a classic ZIP and try again.",
  ],
  limit: [
    "超过处理上限（256 MiB / 20,000 项，单路径 4096 字节 / 64 层目录）。请查看使用指南。",
    "Size, entry count or path limit exceeded (256 MiB / 20,000 entries). See the guide.",
  ],
  unsafe: [
    "仍有待处理的风险项，或未保留任何条目。请修复路径、更换编码或取消勾选问题条目。",
    "Resolve flagged entries and keep at least one item before exporting.",
  ],
  verify: [
    "导出前自检未通过，已停止下载以保护你的文件。",
    "Pre-download verification failed. Export stopped.",
  ],
  read: [
    "无法处理文件，请一次选择一个 .zip 文件并检查可用内存。",
    "Could not process file. Choose one .zip file and check available memory.",
  ],
};

export function errorMessage(error: unknown, t: Translate) {
  return t(...messages[error instanceof ZipError ? error.code : "read"]);
}

export function dosStamp({ date, time }: { date: number; time: number }) {
  const pad = (v: number) => String(v).padStart(2, "0");
  const day = date
    ? [1980 + (date >> 9), pad((date >> 5) & 15), pad(date & 31)].join("-")
    : "—";
  return (
    day +
    " " +
    [pad(time >> 11), pad((time >> 5) & 63), pad((time & 31) * 2)].join(":")
  );
}

export function sizeText(n: number) {
  const unit = Math.min(4, Math.floor(Math.log2(n || 1) / 10));
  return (
    (n / 1024 ** unit).toFixed(unit ? 1 : 0) +
    " " +
    ["B", "KiB", "MiB", "GiB", "TiB"][unit]
  );
}
