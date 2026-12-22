import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { inspectZip } from '../src/lib/zipInspector'
import { audit, defaults } from '../src/lib/zipAudit'
import { repack } from '../src/lib/zipRepacker'

const python = ['python3', 'python'].find(
  (bin) =>
    spawnSync(bin, ['-c', 'import sys;sys.exit(sys.version_info.major != 3)'], { stdio: 'ignore' })
      .status === 0,
)
it.skipIf(!python && !process.env.CI)(
  'round trips a Python zipfile archive back through zipfile',
  () => {
    const dir = mkdtempSync('interop-')
    try {
      function run(code: string) {
        const result = spawnSync(python!, ['-c', code], { cwd: dir, stdio: 'inherit' })
        expect(result.status).toBe(0)
      }
      run(String.raw`
import zipfile as z
with z.ZipFile("source.zip","w") as a:
    a.writestr("cafe\u0301/hello.txt", b"hello"*400, z.ZIP_DEFLATED)
    a.writestr("CON.txt", b"stored")
    a.writestr(".DS_Store", b"ignore")
    a.writestr("../evil.txt", b"safe")
`)
      const input = new Uint8Array(readFileSync(join(dir, 'source.zip')))
      const rows = audit(inspectZip(input.buffer), { ...defaults('utf-8'), sanitize: true })
      writeFileSync(join(dir, 'result.zip'), repack(rows))
      run(String.raw`
import zipfile as z
with z.ZipFile("result.zip") as a:
    assert a.testzip() is None
    assert a.namelist()==["caf\u00e9/hello.txt","_CON.txt","evil.txt"]
    assert [a.read(i) for i in a.infolist()]==[b"hello"*400,b"stored",b"safe"]
    assert all(i.flag_bits==0x800 for i in a.infolist())
    assert a.infolist()[0].compress_type==z.ZIP_DEFLATED
`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  },
)
