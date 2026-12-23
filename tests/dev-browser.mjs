import assert from 'node:assert/strict'
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
import { fixture } from './local-fixture.mjs'

const preview = process.env.JHB_DEV_PREVIEW
const srv = preview ? null : await fixture()
const base = preview || srv.base
const browser = await chromium.launch({ channel: process.env.JHB_CHROME || 'chrome' })
const errors = []
const mobile = process.argv.includes('--mobile')
const ctx = await browser.newContext({
  locale: 'zh-CN',
  reducedMotion: 'reduce',
  colorScheme: 'light',
  isMobile: mobile,
  hasTouch: mobile,
  viewport: mobile ? { width: 390, height: 844 } : { width: 990, height: 836 },
})
const page = await ctx.newPage()
const name = mobile ? 'mobile' : 'desktop'
page.setDefaultTimeout(5500)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})
page.on('request', (r) => {
  const url = new URL(r.url())
  if (
    url.pathname.startsWith('/api/') ||
    (!['data:', 'blob:', 'file:'].includes(url.protocol) && url.origin !== new URL(base).origin)
  )
    errors.push('Unexpected request ' + r.url())
})
page.on('response', (r) => {
  if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
})
const by = (role, name) => page.getByRole(role, { name, exact: true })
const click = (name) => by('button', name).click()
const go = async (path) => {
  await page.goto(base + 'dev' + path)
  await page.locator('.dv-main h1').waitFor()
}
const ready = () => page.locator('.dv-progress [data-status="成功"]').waitFor()
const screenshot = async (key) => {
  await page.evaluate(() => document.fonts.ready)
  if (process.env.JHB_DEV_SHOTS)
    await page.screenshot({ path: 'test-results/dev/' + key + '-' + name + '.png', fullPage: true })
  const ok = await page.evaluate(() => {
    const step = document.querySelector('.dv-steps li:last-child')
    const footer = document.querySelector('.dv-totals')
    return (
      document.documentElement.scrollWidth <= window.innerWidth &&
      (!step || step.getBoundingClientRect().bottom <= footer.getBoundingClientRect().top)
    )
  })
  assert.ok(ok, 'layout overlap or viewport overflow: ' + key)
}
const history = () => page.evaluate(() => JSON.parse(localStorage.getItem('jihaoba.dev.v1')).history)
try {
  await mkdir('test-results/dev', { recursive: true })
  await go('')
  assert.equal(await page.locator('h1').innerText(), '系统总览')
  await click('Token')
  await by('combobox', '统计时段').selectOption('14')
  await screenshot('14days')
  await click('费用')
  await by('combobox', '统计时段').selectOption('1')
  await screenshot('24h')
  await by('checkbox', '包含示例数据').uncheck()
  await page.getByText('暂无执行记录').waitFor()
  assert.equal((await history()).length, 0)
  if (mobile) await click('打开导航')
  await by('link', '模型配置').click()
  await click('添加模型')
  await by('textbox', '模型名称').fill('本地核对')
  await by('textbox', '模型 ID').fill('local-test')
  await by('combobox', '模拟策略').selectOption('深入')
  await by('spinbutton', '输入单价（元 / 百万 Token）').fill('3')
  await by('spinbutton', '输出单价（元 / 百万 Token）').fill('7')
  await screenshot('model-editor')
  await click('保存配置')
  const model = page.locator('.dv-model-row').filter({ hasText: '本地核对' })
  await model.getByText('设为默认').click()
  await page.reload()
  await model.getByText('默认', { exact: true }).waitFor()
  if (mobile) await click('打开导航')
  await by('link', '市场情报 Agent').click()
  assert.match(await by('combobox', '模型选择').locator('option:checked').innerText(), /本地核对/)
  await click('车牌靓号')
  for (const source of ['客户常问', '行业热点', '同行案例']) await by('checkbox', source).uncheck()
  await click('开始调试')
  await page.getByRole('alert').waitFor()
  const material = '两位家庭成员怎么选择好记的车牌号？'
  await by('textbox', '输入资料').fill(material)
  await by('checkbox', '客户常问').check()
  await click('开始调试')
  await by('button', '停止调试').waitFor()
  await screenshot('running')
  await ready()
  await page.locator('.dv-result summary').first().click()
  await screenshot('result')
  const first = (await history())[0]
  assert.equal(first.params.sector, 'plate')
  assert.equal(first.params.model.code, 'local-test')
  assert.equal(first.response[0].origin.text, material)
  await click('原始 JSON')
  const json = JSON.parse(await page.locator('.dv-code pre').innerText())
  assert.equal(json.id, first.id)
  assert.ok(json.response.length > 0)
  await click('输入与 Prompt')
  assert.ok((await page.locator('.dv-output').innerText()).includes(material))
  await click('调用日志')
  assert.ok((await page.locator('.dv-calls').innerText()).includes('local-test'))
  const [d] = await Promise.all([page.waitForEvent('download'), click('导出 JSON')])
  assert.deepEqual(JSON.parse(await readFile(await d.path(), 'utf8')), json)
  await by('combobox', '模型选择').selectOption('qwen')
  await click('编辑提示词')
  const prompt = '根据{{业务线}}的资料，按清单生成 2 条。' + String.fromCharCode(10) + '{{资料}}'
  await by('textbox', '提示词内容').fill(prompt)
  await screenshot('prompt-editor')
  await click('保存为新版本')
  await click('重新运行')
  await by('button', '停止调试').waitFor()
  await ready()
  await click('对比结果')
  const [second, old] = await history()
  assert.equal(second.previous, first.id)
  assert.equal(second.params.model.id, 'qwen')
  assert.equal(second.params.prompt.version, 2)
  assert.deepEqual(old, first)
  assert.equal(second.response.length, 2)
  await page.locator('.dv-compare-grid').waitFor()
  await screenshot('compare')
  assert.equal(await page.locator('.dv-compare-grid section').count(), 2)
  await by('link', '执行详情').click()
  await page.reload()
  await page.getByText(second.id, { exact: true }).first().waitFor()
  await screenshot('trace')
  await by('link', '重新调试').click()
  assert.equal(await by('textbox', '输入资料').inputValue(), material)
  await click('开始调试')
  await click('停止调试')
  await page.locator('.dv-progress [data-status="已停止"]').waitFor()
  await by('link', '执行日志').click()
  await by('combobox', '筛选状态').selectOption('已停止')
  assert.equal(await page.locator('a.dv-tr').count(), 1)
  await click('重置')
  await by('textbox', '搜索日志').fill(first.id)
  assert.equal(await page.locator('a.dv-tr').count(), 1)
  await page.keyboard.press('Control+k')
  await by('textbox', '搜索记录').fill(second.id)
  await page.locator('dialog a').first().click()
  await page.locator('.dv-detail').waitFor()
  assert.ok(page.url().endsWith('/logs/' + second.id))
  await go('/models')
  await click('编辑 本地核对')
  await click('删除')
  await click('确认删除')
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.equal(await model.count(), 0)
  await go('/logs/' + first.id)
  assert.ok((await page.locator('.dv-detail-body').innerText()).includes('local-test'))
  await by('link', '重新调试').click()
  assert.notEqual(await by('combobox', '模型选择').inputValue(), first.params.model.id)
  await go('')
  await screenshot('local')
  assert.equal(await page.locator('a.dv-tr').count(), 3)
  assert.equal(await by('checkbox', '包含示例数据').isChecked(), false)
  const stores = await page.evaluate(async () => ({
    keys: Object.keys(localStorage),
    db: (await indexedDB.databases()).map((d) => d.name),
  }))
  assert.deepEqual(stores, { keys: ['jihaoba.dev.v1'], db: [] })
  assert.deepEqual(errors, [])
  console.log(name + ' · 录入、校验、调试、版本、对比、导出、日志、删除模型、历史快照、数据隔离均通过。')
} catch (error) {
  console.error('URL', page.url(), errors, (await page.locator('body').innerText()).slice(-860))
  await page.screenshot({ path: 'test-results/dev/fail-' + name + '.png', fullPage: true })
  throw error
} finally {
  await browser.close()
  await srv?.close()
}
