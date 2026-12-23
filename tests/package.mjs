import { mkdtemp, writeFile, mkdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, resolve, sep, join } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { unzipSync, strFromU8 } from 'fflate'
import { fixture } from './local-fixture.mjs'
import { verifySnapshot } from '../src/backup.ts'

const temp = await mkdtemp(join(tmpdir(), 'jihaoba-package-'))
const output = join(temp, '吉号吧工作台')
let srv, browser
try {
  const demo = unzipSync(await readFile('交付/吉号吧工作台-演示包.zip'))
  assert.deepEqual(Object.keys(demo).sort(), ['吉号吧工作台.html', '第三方许可.txt', '使用说明.txt'].sort())
  const packageFiles = unzipSync(await readFile('交付/吉号吧工作台-本机调度版.zip'))
  assert.ok(Object.keys(packageFiles).length > 40)
  for (const [k, v] of Object.entries(packageFiles)) {
    assert.doesNotMatch(k, /\.sqlite|node_modules|\.local|test-results|\.env/)
    const full = resolve(temp, k)
    assert.ok(full.startsWith(output + sep))
    await mkdir(dirname(full), { recursive: true })
    await writeFile(full, v)
  }
  assert.match(strFromU8(packageFiles['吉号吧工作台/tools/start.mjs']), /JHB_PORT \|\| 5189/)
  assert.ok(Buffer.from(packageFiles['吉号吧工作台/吉号吧工作台.html']).equals(demo['吉号吧工作台.html']))
  assert.match(strFromU8(packageFiles['吉号吧工作台/启动本机调度版.cmd']), /tools\\start.mjs --open/)
  assert.match(strFromU8(packageFiles['吉号吧工作台/停止本机调度版.cmd']), /tools\\start.mjs --stop/)
  srv = await fixture(output)
  const r = await fetch(srv.base)
  assert.equal(r.headers.get('X-Jihaoba-Version'), '2.0.0')
  assert.equal((await fetch(srv.base + 'src/seed.ts')).status, 404)
  const db = await srv.read()
  verifySnapshot(db)
  browser = await chromium.launch({ channel: process.env.JHB_CHROME || 'chrome' })
  const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1280, height: 860 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  await page.goto(srv.base)
  await page.locator('main h1').waitFor({ timeout: 9500 })
  assert.equal(await page.locator('main h1').innerText(), '任务调度中心')
  assert.equal(await page.locator('.s-number').count(), 4)
  await page.getByRole('button', { name: '新建任务', exact: true }).first().click()
  await page.getByRole('dialog').getByText('内容与平台', { exact: true }).waitFor()
  await page.getByRole('button', { name: '关闭', exact: true }).click()
  await page.getByRole('link', { name: '数字员工', exact: true }).click()
  await page.getByRole('button', { name: '部门与员工', exact: true }).click()
  assert.equal(await page.locator('.a-role').count(), 14)
  assert.deepEqual(errors, [])
  console.log('两个 ZIP 均已校验。本机调度包在独立目录解压启动成功，无需安装 npm 依赖。')
} finally {
  await browser?.close()
  await srv?.close()
  if (temp.startsWith(join(tmpdir(), 'jihaoba-package-')))
    await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
