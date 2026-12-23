import { Children, createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CompareResults } from '../src/CompareResults'
import { Workbench, readTarget, repackedDemo } from '../src/Workbench'
import { MAX_BYTES } from '../src/lib/binary'
import { demoZip } from '../src/lib/demo'
import { inspectZip } from '../src/lib/zipInspector'
import type { Translate } from '../src/messages'
import { archives } from './fixtures'

const en: Translate = (_, english) => english
const zh: Translate = (chinese) => chinese
const demo = demoZip()
const props = {
  entries: inspectZip(demo.buffer),
  name: 'demo-gbk.zip',
  size: demo.length,
  demo: true,
  close: () => {},
  t: en,
}

// Run one synchronous interaction per React server render pass. A state update
// schedules the next pass, so the assertions cover the resulting markup too.
type Control = {
  children?: ReactNode
  'aria-label'?: string
  onClick?: () => void
  onChange?: (e: { target: { checked: boolean } }) => void
}
function findControl(view: ReactNode, text: string): Control {
  let found: Control | undefined
  function visit(node: ReactNode) {
    Children.forEach(node, (child) => {
      if (!isValidElement<Control>(child)) return
      const { children } = child.props
      if (
        child.type === 'button' &&
        (child.props['aria-label'] === text || Children.toArray(children).includes(text))
      )
        found = child.props
      else if (child.type === 'label' && Children.toArray(children).includes(text)) {
        const input = Children.toArray(children).find(
          (c) => isValidElement(c) && c.type === 'input',
        )
        if (isValidElement<Control>(input)) found = input.props
      } else visit(children)
    })
  }
  visit(view)
  if (!found) throw new Error('Missing control ' + text)
  return found
}
function interact(render: () => ReactElement, ...actions: ((view: ReactElement) => void)[]) {
  let step = 0
  function Harness() {
    const view = render()
    if (step < actions.length) actions[step++](view)
    return view
  }
  const html = renderToStaticMarkup(createElement(Harness))
  expect(step).toBe(actions.length)
  return html
}

it('opens the repacked demo in both languages while the original repair plan remains blocked', () => {
  for (const t of [en, zh]) {
    const before = renderToStaticMarkup(createElement(Workbench, { ...props, t }))
    expect(before).toContain(t('对比另一压缩包', 'Compare another ZIP'))
    expect(before).not.toContain('demo-repacked.zip')
    const html = interact(
      () => Workbench({ ...props, t }),
      (view) => findControl(view, t('对比重打包示例', 'Compare with repacked demo')).onClick!(),
    )
    expect(html).toContain('demo-repacked.zip')
    expect(html).toContain(t('仅编码或元数据', 'Encoding or metadata'))
    expect(html).toContain(t('导出对比报告', 'Export Compare Report'))
    expect(html).toContain(t('导出审计报告', 'Export Audit Report'))
    expect(html).toMatch(/<button class="primary" disabled=""/)
    expect(html).toContain('项目资料/设计说明.txt')
    expect(html).toContain('/no-EFS → UTF-8/EFS')
    expect(html).toContain('report_2.txt')
    expect(html).toContain('CRC32')
    expect(html).toContain(t('未压缩大小（字节）', 'Size (bytes)'))
  }
})

it('reads a user target through the inspector and rejects malformed or oversized ZIPs', async () => {
  const html = renderToStaticMarkup(createElement(Workbench, { ...props, demo: false }))
  expect(html).not.toContain('Compare with repacked demo')
  expect(html).toContain('type="file"')
  const target = await readTarget(new File([archives('a', 'b')], 'another.zip'))
  expect(target.name).toBe('another.zip')
  expect(target.entries).toHaveLength(2)
  await expect(readTarget(new File(['bad'], 'bad.zip'))).rejects.toMatchObject({ code: 'format' })
  const large = new File([], 'large.zip')
  Object.defineProperty(large, 'size', { value: MAX_BYTES + 1 })
  const read = vi.spyOn(large, 'arrayBuffer')
  await expect(readTarget(large)).rejects.toMatchObject({ code: 'limit' })
  expect(read).not.toHaveBeenCalled()
})

it('filters the table and downloads both full reports with the selected junk policy', async () => {
  const save = vi.fn<(blob: Blob, filename: string) => void>()
  const target = repackedDemo(props.entries)
  const html = interact(
    () =>
      CompareResults({
        base: { name: props.name, entries: props.entries, encoding: 'gbk' },
        target,
        setBaseEncoding: vi.fn(),
        setTargetEncoding: vi.fn(),
        close: vi.fn(),
        t: en,
        save,
      }),
    (view) => findControl(view, 'Ignore junk').onChange!({ target: { checked: true } }),
    (view) => findControl(view, 'Encoding or metadata').onClick!(),
    (view) => {
      findControl(view, 'JSON').onClick!()
      findControl(view, 'Markdown').onClick!()
    },
  )
  expect(html).toContain('GBK/no-EFS → UTF-8/EFS')
  expect(html).not.toContain('report_2.txt')
  const [[json, jsonName], [md, mdName]] = save.mock.calls
  expect(jsonName).toBe('demo-gbk-compare.json')
  expect(mdName).toBe('demo-gbk-compare.md')
  const data = JSON.parse(await json.text())
  expect(data.summary).toEqual({ added: 2, removed: 2, metadata_only: 4, changed: 0, unchanged: 0 })
  expect(data.options.ignoreJunk).toBe(true)
  const text = await md.text()
  expect(text).toContain('report_2.txt')
  expect(text).not.toContain('.DS_Store')
  expect(text).not.toContain('Report A')
})

it('paginates results, resets the page on filtering and escapes hostile path markup', async () => {
  const base = await readTarget(new File([archives()], 'base.zip'))
  const paths = Array.from({ length: 50 }, (_, i) => 'first-' + i)
  const target = await readTarget(new File([archives(...paths, '<img src=x>')], 'target.zip'))
  const render = () =>
    CompareResults({
      base,
      target,
      setBaseEncoding: vi.fn(),
      setTargetEncoding: vi.fn(),
      close: vi.fn(),
      t: en,
      save: vi.fn(),
    })
  const next = (view: ReactElement) => findControl(view, 'Next comparison page').onClick!()
  const second = interact(render, next)
  expect(second).toContain('&lt;img src=x&gt;')
  expect(second).not.toContain('<img')
  expect(second).not.toContain('first-0')
  const first = interact(render, next, (view) => findControl(view, 'Added').onClick!())
  expect(first).toContain('first-0')
  expect(first).not.toContain('&lt;img')
})
