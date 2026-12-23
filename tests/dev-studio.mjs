import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { fixture } from './local-fixture.mjs'

const preview = process.env.JHB_DEV_PREVIEW
const srv = preview ? null : await fixture()
const base = preview || srv.base
const browser = await chromium.launch({ channel: process.env.JHB_CHROME || 'chrome' })
const mobile = process.argv.includes('--mobile')
const viewport = mobile ? { width: 390, height: 844 } : { width: 990, height: 836 }
const ctx = await browser.newContext({
  locale: 'zh-CN',
  colorScheme: 'light',
  isMobile: mobile,
  hasTouch: mobile,
  reducedMotion: 'reduce',
  viewport,
})
const page = await ctx.newPage()
const errors = []
const name = mobile ? 'mobile' : 'desktop'
page.setDefaultTimeout(8500)
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (['error', 'warning'].includes(m.type())) errors.push(m.text())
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
const role = (r, name) => page.getByRole(r, { name, exact: true })
const button = (name) => role('button', name)
const click = (name) => button(name).click()
const follow = (name) => role('link', name).click()
const box = (name) => role('textbox', name)
const num = (label, value) => role('spinbutton', label).fill(String(value))
const select = (label, value) => role('combobox', label).selectOption(value)
const ready = async (state) => {
  await page.locator('.dv-progress [data-status="' + state + '"]').waitFor()
}
const go = async (path) => {
  await page.goto(base + 'dev' + path)
  await page.locator('.dv-main h1').waitFor()
}
const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('jihaoba.dev.v1')))
const shot = async (id) => {
  await page.evaluate(() => document.fonts.ready)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'overflow: ' + id,
  )
  if (process.env.JHB_DEV_SHOTS)
    await page.screenshot({ path: 'test-results/dev/deep-' + name + '-' + id + '.png', fullPage: true })
}
async function expectData(body) {
  await page.waitForFunction('(' + body.toString() + ')(JSON.parse(localStorage.getItem("jihaoba.dev.v1")))')
}
try {
  await go('')
  await page.locator('.dv-milestone').nth(2).click()
  await page.locator('.dv-waterfall').waitFor()
  await click('输出')
  assert.ok(JSON.parse(await page.locator('dialog pre').innerText()).length > 0)
  await click('下一节点')
  await click('参数')
  await page.getByText('节点参数', { exact: true }).waitFor()
  await page.keyboard.press('Escape')
  await go('')
  await role('checkbox', '包含示例数据').uncheck()
  await go('/debug')
  await box('输入资料').fill('临时调试：工作号码怎么选？')
  await follow('A/B 实验')
  await page.locator('.dv-lab-input textarea').waitFor()
  assert.equal(await page.locator('.dv-lab-input textarea').inputValue(), '临时调试：工作号码怎么选？')
  await page.goBack()
  assert.equal(await box('输入资料').inputValue(), '临时调试：工作号码怎么选？')
  await box('输入资料').fill('')
  await follow('配置节点 3 热点去重')
  await button('添加节点').waitFor()
  assert.equal(await button('选择节点 3 热点去重').getAttribute('aria-pressed'), 'true')
  await click('添加节点')
  await page.locator('dialog .dv-choice').filter({ hasText: '关键词保留' }).click()
  assert.equal(await button('保存版本').isDisabled(), true)
  await page.locator('.dv-inspector textarea').fill('尾号，号码，热线')
  await role('checkbox', '执行后暂停（断点）').check()
  await follow('使用已保存版本调试')
  await page.locator('.dv-steps').waitFor()
  assert.equal(await page.locator('.dv-steps li').count(), 6)
  await page.goBack()
  await page.locator('.dv-inspector textarea').waitFor()
  assert.equal(await page.locator('.dv-inspector textarea').inputValue(), '尾号，号码，热线')
  await click('上移')
  await click('撤销')
  await click('重做')
  await click('下移')
  await click('选择节点 7 选题评分')
  await num('需求明确度', 34)
  assert.equal(await button('保存版本').isDisabled(), true)
  await num('需求明确度', 35)
  await num('最低入选分', 85)
  await click('保存版本')
  await expectData((d) => d.flows.市场情报?.[0].version === 2)
  await page.reload()
  await page.locator('.dv-block').first().waitFor()
  assert.equal(await page.locator('.dv-block').count(), 7)
  await click('历史版本')
  await page
    .locator('dialog')
    .getByText(/新增关键词保留/)
    .waitFor()
  await click('关闭')
  await shot('graph')
  await click('试运行')
  await ready('已暂停')
  await page.reload()
  await ready('已暂停')
  const first = (await data()).history[0]
  assert.equal(first.steps.length, 4)
  assert.equal(first.request, '')
  await click('检查节点 4 关键词保留')
  assert.ok((await page.locator('dialog .dv-node-content').innerText()).includes('未包含指定词'))
  await shot('pause')
  await click('输入')
  assert.equal(JSON.parse(await page.locator('dialog pre').innerText()).length, 7)
  await click('关闭')
  await click('下一步')
  await ready('运行中')
  await ready('已暂停')
  await click('继续运行')
  await ready('成功')
  const complete = (await data()).history[0]
  assert.equal(first.id, complete.id)
  assert.ok(complete.response.length > 0)
  await click('检查节点 7 选题评分')
  await follow('从此节点重跑')
  await num('最低入选分', 100)
  await click('从此处运行')
  await ready('成功')
  const branch = (await data()).history[0]
  assert.equal(branch.previous, first.id)
  assert.equal(branch.inputTokens, 0)
  assert.ok(branch.steps.slice(0, -1).every((s) => s.reused))
  assert.ok(branch.steps.at(-1).dropped.length)
  await click('调用日志')
  await page
    .locator('.dv-calls')
    .getByText(/复用已有模型返回/)
    .waitFor()
  await shot('replay')
  await go('/data?view=topics')
  await select('入选状态', 'rejected')
  await page.locator('.dv-data-entry').first().click()
  await page
    .locator('dialog')
    .getByText(/未入选/)
    .first()
    .waitFor()
  await click('关闭')
  await select('入选状态', 'accepted')
  await page.locator('.dv-data-entry').first().click()
  await follow('作为下游输入')
  await box('输入资料').waitFor()
  assert.equal(await role('combobox', '选择 Agent').inputValue(), '营销策划')
  assert.ok((await box('输入资料').inputValue()).length > 10)
  await click('保存为数据集')
  await box('数据集名称').fill('选题转母稿样本')
  await click('保存数据集')
  await click('开始调试')
  await ready('成功')
  const planning = (await data()).history[0]
  assert.ok(planning.params.originId)
  assert.ok(planning.params.inputTitle)
  assert.equal(planning.response[0].title, planning.params.inputTitle)
  await go('/data?view=sets')
  await select('目标 Agent', '小红书')
  await follow('A/B 对比')
  await box('B 组提示词内容').waitFor()
  assert.ok(await page.locator('.dv-lab-input textarea').inputValue())
  await select('B 组模型', 'deepseek')
  await box('B 组提示词内容').fill('根据{{资料}}写一份清单，标题用问句')
  await click('运行两组')
  await button('采用 B 组').waitFor()
  const [a, b] = (await data()).history
  assert.equal(a.group, b.group)
  assert.deepEqual(a.raw, b.raw)
  assert.notEqual(a.response[0].title, b.response[0].title)
  assert.equal((await data()).prompts.小红书, undefined)
  await shot('lab')
  await click('提示词差异')
  await page.locator('.dv-diff [data-mark="+"]').first().waitFor()
  await click('输出差异')
  await page.locator('.dv-diff [data-mark="+"]').first().waitFor()
  await click('并排预览')
  await click('采用 B 组')
  await click('确认采用')
  await expectData((d) => d.profiles.小红书?.prompt === 2)
  await go('/prompts?agent=' + encodeURIComponent('小红书'))
  await click('版本差异')
  await page.locator('.dv-diff [data-mark="+"]').first().waitFor()
  await click('编辑模板')
  await box('提示词模板').fill('精简内容，生成 1 条。')
  await click('保存为新版本')
  await expectData((d) => d.prompts.小红书[0].version === 3)
  await go('/agents?agent=' + encodeURIComponent('小红书'))
  assert.equal(await role('combobox', '默认提示词').inputValue(), '2')
  await role('switch', '启用 Agent').click()
  await click('保存配置')
  await follow('进入调试台')
  assert.equal(await button('开始调试').isDisabled(), true)
  await go('/queue')
  await click('暂停队列')
  await click('新建任务')
  await select('重复周期', '300000')
  await click('加入队列')
  await expectData((d) => d.queue.length === 1 && d.queuePaused)
  await click('暂停任务')
  await click('恢复队列')
  await click('恢复任务')
  await expectData((d) => !!d.history[0].scheduled)
  await click('移除')
  await click('确认移除')
  await expectData((d) => !d.queue.length)
  await go('/debug?agent=' + encodeURIComponent('营销策划'))
  await page.locator('.dv-advanced').click()
  await select('故障注入', 'once')
  await num('超时（毫秒）', 1300)
  await num('超时重试次数', 1)
  await click('开始调试')
  await ready('成功')
  await click('调用日志')
  assert.equal(await page.locator('.dv-calls .dv-attempts>div').count(), 2)
  await page.locator('.dv-advanced').click()
  await select('故障注入', 'always')
  await num('超时重试次数', 0)
  await click('重新运行')
  await ready('失败')
  const failed = (await data()).history[0]
  await go('/monitor')
  await box('搜索调用').fill(failed.id)
  assert.equal(await page.locator('a.dv-monitor-row').count(), 1)
  await click('费用分布')
  await click('查看调用')
  await click('异常记录')
  await click('标记已处理')
  await select('处理状态', 'closed')
  await follow('调整并重试')
  await select('故障注入', 'none')
  await click('从此处运行')
  await ready('成功')
  assert.equal((await data()).history[0].previous, failed.id)
  await go('/monitor')
  await shot('calls')
  await page.locator('a.dv-monitor-row').first().click()
  await page.locator('dialog .dv-attempts').waitFor()
  await click('关闭')
  await go('')
  await shot('overview')
  // A first-version record has the old shape without per-node row keys.
  const original = await data()
  const old = structuredClone(planning)
  delete old.params.flow
  delete old.attempts
  delete old.generated
  old.steps = old.steps.map(({ name, detail, count, ms }) => ({ name, detail, count, ms }))
  const { models, defaultId, prompts, anchor, showExamples, dark } = original
  await page.evaluate((saved) => localStorage.setItem('jihaoba.dev.v1', JSON.stringify(saved)), {
    models,
    defaultId,
    prompts,
    anchor,
    showExamples,
    dark,
    history: [old],
  })
  await go('/logs/' + old.id + '?node=2')
  await page
    .locator('dialog')
    .getByText(/这是旧版记录/)
    .waitFor()
  await follow('载入原参数调试')
  assert.equal(await box('输入资料').inputValue(), old.params.material)
  assert.equal((await data()).history[0].id, old.id)
  assert.equal((await data()).prompts.小红书[0].version, 3)
  assert.ok(Array.isArray((await data()).queue))
  await page.evaluate((saved) => localStorage.setItem('jihaoba.dev.v1', JSON.stringify(saved)), original)
  await go('')
  assert.equal((await data()).showExamples, false)
  const stores = await page.evaluate(async () => ({
    keys: Object.keys(localStorage),
    db: (await indexedDB.databases()).map((d) => d.name),
  }))
  assert.deepEqual(stores, { keys: ['jihaoba.dev.v1'], db: [] })
  assert.deepEqual(errors, [])
  console.log(
    name +
      ' · 工作流版本、过滤、断点刷新、单步、评分复用、资料传递、A/B 草稿与采纳、队列、故障定位和费用均通过。',
  )
} catch (error) {
  console.error(page.url(), errors, (await page.locator('body').innerText()).slice(-950))
  await page.screenshot({ path: 'test-results/dev/deep-fail-' + name + '.png', fullPage: true })
  throw error
} finally {
  await browser.close()
  await srv?.close()
}
