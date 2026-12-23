// Use a disposable Windows user-scoped file and simulated provider, never the live key or provider.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rmdir, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mock } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { marketHandler } from '../tools/market/api.ts'
import { createKeyStore } from '../tools/market/keys.ts'
import { config } from '../tools/market/agent.ts'

const dir = await mkdtemp(join(tmpdir(), 'jhb-key-check-'))
const file = join(dir, 'test.dpapi')
const keys = createKeyStore(file, () => undefined)
const sample = () => 'sk-' + randomUUID().replaceAll('-', '')
const first = sample(),
  second = sample(),
  rejected = sample()
let models = 0,
  messages = 0
const submissions = []
const check = async (body) => keys.manage(body, config.model)
mock.method(globalThis, 'fetch', async (url, opt) => {
  assert.equal(opt.redirect, 'error')
  if (url === 'https://api.deepseek.com/models') {
    models++
    assert.equal(opt.body, undefined)
    if (opt.headers.Authorization === 'Bearer ' + rejected)
      return new Response('Untrusted provider body ' + rejected, { status: 401 })
    assert.ok([first, second].some((k) => opt.headers.Authorization === 'Bearer ' + k))
    return Response.json({ data: [{ id: config.model }] })
  }
  assert.equal(url, 'https://api.deepseek.com/anthropic/v1/messages')
  assert.ok(opt.headers['x-api-key'] === first)
  const body = JSON.parse(opt.body)
  assert.equal(body.max_tokens, 16)
  assert.equal(body.model, config.model)
  assert.equal(body.messages.length, 1)
  assert.equal(body.messages[0].content, '只回复大写英文字母 OK。')
  assert.equal(body.tools, undefined)
  messages++
  return Response.json({
    content: [{ type: 'text', text: 'OK' }],
    usage: { input_tokens: 13, output_tokens: 1 },
  })
})
let server, browser
try {
  assert.equal(keys.status().key, false)
  await assert.rejects(check({ action: 'message' }), /确认/)
  await assert.rejects(check({ action: 'check' }), /先添加/)
  await assert.rejects(check({ action: 'checkSave', key: 'invalid' }), /完整/)
  await assert.rejects(check({ action: 'checkSave', key: rejected }), /401/)
  assert.equal(keys.status().key, false)
  assert.equal(messages, 0)
  const env = createKeyStore(file, () => ({ source: 'environment', value: first }))
  assert.equal(env.status().canStoreKey, false)
  await assert.rejects(env.manage({ action: 'save', key: second }, config.model), /服务端/)
  server = await preview({
    configFile: false,
    logLevel: 'error',
    build: { outDir: 'portable/review' },
    preview: { host: '127.0.0.1', port: 0 },
    plugins: [
      {
        name: 'test-key-config',
        configurePreviewServer(v) {
          v.middlewares.use(
            marketHandler(() => {
              throw Error('No task or business DB allowed')
            }, keys),
          )
        },
      },
    ],
  })
  const base = 'http://127.0.0.1:' + server.httpServer.address().port
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const p = await browser.newPage({ viewport: { width: 990, height: 836 } })
  const pageErrors = []
  p.on('pageerror', (e) => pageErrors.push(e.message))
  p.on('response', (res) => {
    if (res.url().includes('/__jhb_market/')) submissions.push(res.text().catch(() => ''))
  })
  p.setDefaultTimeout(6000)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const field = p.getByLabel('DeepSeek API Key', { exact: true })
  await p.goto(base + '/dev/models?deepseek=1')
  await field.waitFor()
  assert.equal(await field.getAttribute('type'), 'password')
  assert.ok(await btn('测试并保存').isDisabled())
  await p.evaluate(() => document.fonts.ready)
  for (const width of [990, 390]) {
    await p.setViewportSize({ width, height: 836 })
    assert.ok(await p.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth))
    await p.screenshot({ path: 'test-results/dev/key-add-' + width + '.png' })
  }
  await field.fill(first)
  await btn('测试并保存').click()
  await p.getByText(/密钥已加密保存。认证通过/).waitFor()
  assert.ok(!(await readFile(file)).includes(first))
  assert.ok((await createKeyStore(file, () => undefined).load()) === first)
  await p.reload()
  await btn('测试连接').click()
  await p.getByText(/认证通过/).waitFor()
  await btn('更换密钥').click()
  await field.fill(rejected)
  await btn('测试并替换').click()
  await p.getByText(/原密钥未更换/).waitFor()
  assert.ok((await keys.load()) === first)
  await btn('取消').click()
  await btn('试发消息').click()
  assert.equal(messages, 0)
  await btn('确认发送一次').click()
  await p.getByText(/模型已回复 OK · 14 Token/).waitFor()
  assert.equal(messages, 1)
  await btn('更换密钥').click()
  await field.fill(second)
  await btn('测试并替换').click()
  await p.getByText(/密钥已加密保存。认证通过/).waitFor()
  assert.ok((await keys.load()) === second)
  await assert.rejects(check({ action: 'remove' }), /确认/)
  await btn('移除密钥').click()
  await btn('确认移除').click()
  await field.waitFor()
  assert.equal(keys.status().key, false)
  const before = models
  await field.fill(first)
  await btn('仅保存').click()
  await p.getByText(/尚未测试连接/).waitFor()
  assert.equal(models, before)
  const visible = JSON.stringify([
    await p.evaluate(() => [localStorage, sessionStorage, document.body.innerText, location.href]),
    await Promise.all(submissions),
  ])
  assert.ok(![first, second, rejected].some((k) => visible.includes(k)))
  assert.deepEqual(pageErrors, [])
  console.log(
    'Key UI passed: add, reload, check, failed and successful replacement, paid-call opt-in, removal, offline save and redaction.',
  )
} finally {
  await browser?.close()
  await server?.close()
  mock.restoreAll()
  await unlink(file).catch(() => {})
  await rmdir(dir)
}
