import assert from 'node:assert/strict'
import { preview } from 'vite'
import { chromium } from 'playwright'
import { marketHandler } from '../tools/market/api.ts'

// Called with the transient service from market-harness.mjs. Only the static review build is shared.
export async function checkMarketPage(service, id) {
  const server = await preview({
    configFile: false,
    logLevel: 'error',
    build: { outDir: 'portable/review' },
    preview: { host: '127.0.0.1', port: 0 },
    plugins: [
      {
        name: 'market-fixture',
        configurePreviewServer(v) {
          v.middlewares.use(marketHandler(() => service))
        },
      },
    ],
  })
  let browser
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true })
    const p = await browser.newPage({ viewport: { width: 990, height: 836 } })
    const errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.setDefaultTimeout(4500)
    await p.goto('http://127.0.0.1:' + server.httpServer.address().port + '/dev/debug/market?id=' + id)
    const btn = (name) => p.getByRole('button', { name })
    await btn(/^热点池/).click()
    await p.getByText('手机靓号过户提醒', { exact: true }).first().waitFor()
    await btn(/^衍生选题/).click()
    await p.getByText('手机靓号过户前要核对哪些合约条件？', { exact: true }).waitFor()
    await p.evaluate(() => document.fonts.ready)
    for (const width of [990, 390]) {
      await p.setViewportSize({ width, height: 836 })
      await p.screenshot({ path: 'test-results/dev/market-ideas-' + width + '.png', fullPage: true })
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width)
    }
    await btn(/^来源热点/).click()
    await p.getByText('手机靓号过户提醒', { exact: true }).first().waitFor()
    await btn('复用原文').click()
    assert(await p.getByLabel('检索关键词').isDisabled())
    await btn('用原文重新分析').click()
    await btn('取消').last().click()
    await btn('取消复用').click()
    await btn('新任务').click()
    assert(await p.getByLabel('获客方向').isDisabled())
    await p.getByLabel('检索关键词').fill('手机靓号')
    await p.getByText('全网搜索 · 3 次', { exact: true }).waitFor()
    await p.getByLabel('获客方向').selectOption('business')
    await p.getByText('全网搜索 · 1 次', { exact: true }).waitFor()
    await btn('开始运行').click()
    await p.getByRole('dialog').getByText('手机靓号 做生意 怎么选 客户好记 尾号', { exact: true }).waitFor()
    await btn('取消').last().click()
    await btn('录入公开作品').click()
    await p.getByLabel('作品链接').fill('https://www.douyin.com/video/7778888888888888888?keep=no')
    await p.getByLabel('作品标题').fill('手机靓号过户')
    await p.getByLabel('原文摘录').fill('办理手机靓号过户之前，应当确认双方的身份和号码使用要求。')
    await btn('保存调试快照').click()
    await p.getByText('开发者录入的公开摘录，来源未联网核实。').waitFor()
    const last = service.get(service.index().history[0].id)
    assert.equal(last.manual, true)
    assert.equal(last.hotspots.length, 1)
    assert(!last.hotspots[0].url.includes('?'))
    assert.equal(last.model, undefined)
    assert.deepEqual(errors, [])
    console.log('UI: hotspots, ideas, source navigation, reuse, confirmation, offline capture.')
  } finally {
    await browser?.close()
    await server.close()
  }
}
