import type { Entry } from './zipInspector'
export const labels = {
  'utf-8': 'UTF-8',
  gb18030: 'GB18030',
  gbk: 'GBK',
  big5: 'Big5',
  shift_jis: 'Shift-JIS',
  'euc-kr': 'EUC-KR',
  cp437: 'CP437',
  'windows-1252': 'Windows-1252',
  ibm866: 'IBM866',
}
export type Encoding = keyof typeof labels
const high =
  'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ '
const decoders = new Map<Encoding, (bytes: Uint8Array) => string>()
for (const key of Object.keys(labels) as Encoding[]) {
  if (key === 'cp437') {
    decoders.set(key, (b) =>
      Array.from(b, (x) => (x < 128 ? String.fromCharCode(x) : high[x - 128])).join(''),
    )
  } else {
    try {
      const decoder = new TextDecoder(key, { ignoreBOM: true })
      decoders.set(key, (b) => decoder.decode(b))
    } catch {
      /* Hide unsupported native codecs. */
    }
  }
}
export const available = Array.from(decoders.keys())

export function nameEncoding(e: Entry, encoding: Encoding, override?: Encoding): Encoding | '0x7075' {
  return override ?? (e.efs ? 'utf-8' : e.unicode ? '0x7075' : encoding)
}

export function decode(e: Entry, encoding: Encoding, override?: Encoding) {
  const key = nameEncoding(e, encoding, override)
  return key === '0x7075' ? e.unicode! : decoders.get(key)!(e.raw)
}

// Relative ranking only. Several legacy codecs can decode the same bytes cleanly.
function quality(path: string, key: Encoding) {
  if (path.includes('\ufffd')) return 0
  let value = 76
  if (key === 'utf-8') value += 24
  else if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(path))
    value += 12
  if (/[文件项目资料会议记录设计说明预算照片报告檔案說明報告書]/u.test(path)) value += 6
  if (
    /[\u0000-\u001f\u007f-\u009f\u2500-\u259f\uE000-\uF8FF]|Ã.|Â.|锟斤拷|[ｦ-ﾟ]{3}|[À-ÿ]{3}/u.test(
      path,
    )
  )
    value -= 42
  if (/[:?*"<>|\\]|(^|\/)\.\.(\/|$)|^\//.test(path)) value -= 8
  return Math.min(value, 100)
}
export function rankEncodings(entries: Entry[]) {
  const uncertain = entries.filter((e) => !e.efs && !e.unicode && e.raw.some((b) => b >= 128))
  return available
    .map((key) => {
      let sum = 0,
        invalid = 0,
        sample = ''
      for (const e of uncertain) {
        const s = decode(e, key)
        if (!sample) sample = s
        sum += quality(s, key)
        if (s.includes('\ufffd')) invalid++
      }
      const score = uncertain.length ? Math.round(sum / uncertain.length) : null
      return { key, score, sample, invalid }
    })
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.invalid - b.invalid)
}
