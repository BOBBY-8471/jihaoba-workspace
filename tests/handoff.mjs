import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'
import { launch, label, offline } from './browser-util.mjs'
import { verifySnapshot } from '../src/backup.ts'
const { browser, options, go, click, btn, page, dialog, get, errors, close, debug, newPage, srv } =
  await launch()
const exit = async (p = page) => {
  await p.locator('[role=dialog] [aria-label=关闭]').first().click()
  await p.locator('[role=dialog]').waitFor({ state: 'hidden' })
}
const file = async (s, delay = 16000) => {
  const [f] = await Promise.all([page.waitForEvent('download', { timeout: delay }), click(s, dialog)])
  assert.equal(await f.failure(), null)
  return { buffer: await readFile(await f.path()), name: f.suggestedFilename() }
}
const watch = async (p, selector) => p.locator(selector).first().waitFor({ state: 'visible', timeout: 18000 })
const settings = async () => {
  await click('个人菜单')
  await click('工作台设置', dialog)
  await btn(/导出完整备份/, dialog).waitFor()
}
try {
  // Server uses separate browser contexts. File mode uses two tabs sharing one browser's IndexedDB.
  const peer = await newPage(offline ? undefined : await browser.newContext(options))
  await go('work/image?platform=小红书')
  await go('work/today', peer)
  await peer.locator('.as-user').click()
  await peer.locator('.item-row').filter({ hasText: '周扬' }).click()
  await peer.locator('main h1').filter({ hasText: '周扬' }).waitFor()
  await go('work/image?platform=小红书', peer)
  await click('预览')
  const header = await dialog.locator('.text-view h2').innerText()
  await peer
    .locator('.shelf-card')
    .filter({ hasText: header })
    .first()
    .getByRole('button', { name: '预览', exact: true })
    .click()
  const confirm = (p) => p.locator('[role=dialog]').getByRole('button', { name: '确认领取' })
  const results = await Promise.allSettled([
    confirm(page).click({ timeout: 3500 }),
    confirm(peer).click({ timeout: 3500 }),
  ])
  assert.ok(results.some((x) => x.status === 'fulfilled'))
  await Promise.all(
    [page, peer].map((p) =>
      p.waitForFunction(() => !document.querySelector('.dialog-footer')?.innerText.includes('确认领取')),
    ),
  )
  const owners = await Promise.all(
    [page, peer].map(async (p) =>
      p.locator('.dialog-footer').getByRole('button', { name: '核对通过' }).count(),
    ),
  )
  assert.equal(owners[0] + owners[1], 1)
  const winner = owners[0] ? page : peer
  const lost = owners[0] ? peer : page
  await watch(lost, '[role=dialog] .dialog-body')
  assert.match(await lost.locator('[role=dialog]').innerText(), /已被领取或移交/)
  await click('更多操作', winner.locator('[role=dialog]'))
  await click('放回专区', winner.locator('[role=dialog]'))
  await click('确认放回', winner.locator('[role=dialog]'))
  await winner.locator('[role=dialog]').waitFor({ state: 'hidden' })
  await peer.close()
  await go('work/today')
  if ((await get('main h1').innerText()).includes('周扬')) {
    await get('.as-user').click()
    await dialog.locator('.item-row').filter({ hasText: '林小雨' }).click()
    await get('main h1').filter({ hasText: '林小雨' }).waitFor()
  }
  console.log(label, '并发领取、状态同步、主动放回通过')
  await go('admin/create')
  await click('自定义')
  await get('input[placeholder*="靓号月低消"]').fill('测试封面 · ' + Date.now())
  await click(/生成 .*份模板草稿/)
  await get('.body-editor').waitFor()
  await click('封面', get('.edit-fields'))
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: 320, height: 400 } })
  await get('.edit-fields input[type=file]').setInputFiles({
    name: '封面.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await btn('恢复模板').waitFor()
  await click('保存草稿')
  await get('.toast')
    .filter({ hasText: /保存至草稿/ })
    .waitFor()
  await go('admin/assets?kind=draft')
  await get('.asset').filter({ hasText: '测试封面' }).first().click()
  await click('封面', dialog)
  await btn('恢复模板', dialog).waitFor()
  await exit()
  console.log(label, '上传整张封面、保存、重开草稿通过')
  await go('work/video?type=cut')
  const cut = get('.shelf-card').filter({ hasText: '模板样片' }).first()
  await click('领取', cut)
  await btn('核对通过', dialog).waitFor()
  await click('播放样片', dialog)
  await btn('暂停样片', dialog).waitFor()
  await click('暂停样片', dialog)
  const verify = dialog.locator('.checkline input[type=checkbox]')
  if (await verify.count()) await verify.first().check()
  await click('核对通过', dialog)
  await btn('我已发布', dialog).waitFor()
  const clip = await file('保存样片', 26000)
  assert.ok(clip.name.endsWith('.webm') && clip.buffer.length > 3000)
  assert.equal(clip.buffer.subarray(0, 4).toString('hex'), '1a45dfa3')
  await click('我已发布', dialog)
  await dialog
    .locator('input[type=file]')
    .setInputFiles({ name: '凭证.png', mimeType: 'image/png', buffer: png })
  await btn('移除截图', dialog).waitFor()
  await click('确认登记', dialog)
  await dialog.getByLabel('咨询总数').waitFor()
  await exit()
  await go('work/video?type=shoot&platform=抖音')
  await click('领取拍摄', get('.shelf-card').filter({ hasText: '工作号与生活号' }).first())
  await dialog.locator('input[type=file]').setInputFiles({ ...clip, mimeType: 'video/webm' })
  await get('.toast')
    .filter({ hasText: /成片已上传|无法读取/ })
    .waitFor()
  assert.match(await get('.toast').innerText(), /成片已上传/)
  await dialog.waitFor({ state: 'hidden' })
  console.log(label, '本地模板样片播放、导出、截图登记和待拍脚本交片通过', clip.buffer.length, 'bytes')
  await go('admin/schedule')
  await settings()
  const zip = await file(/导出完整备份/)
  const files = unzipSync(zip.buffer)
  const { db } = JSON.parse(strFromU8(files['data.json']))
  verifySnapshot(db)
  const uploaded = db.media.find((m) => m.video?.filename === clip.name)
  assert.ok(uploaded)
  assert.ok(Buffer.from(files[uploaded.video.file]).equals(clip.buffer))
  assert.ok(db.tasks.some((t) => t.receipt && Buffer.from(files[t.receipt]).equals(png)))
  assert.ok(db.media.some((m) => m.cover.image && Buffer.from(files[m.cover.image]).equals(png)))
  await dialog.locator('input[type=file]').setInputFiles({ ...zip, mimeType: 'application/zip' })
  await click('确认替换数据', dialog)
  await get('.toast').filter({ hasText: '已恢复备份' }).waitFor()
  await go('work/today')
  const task = get('.task-card')
    .filter({ hasText: uploaded.title })
    .filter({ hasText: uploaded.platform })
    .first()
  await task.getByRole('button', { name: '继续处理' }).click()
  await btn('核对通过', dialog).waitFor({ timeout: 45000 })
  const video = dialog.locator('video')
  await video.waitFor()
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth > 0)
  if (await dialog.locator('.checkline input').count())
    await dialog.locator('.checkline input').first().check()
  await click('核对通过', dialog)
  await btn('我已发布', dialog).waitFor()
  const saved = await file('保存成片')
  assert.ok(saved.buffer.equals(clip.buffer))
  const pack = unzipSync((await file('保存素材')).buffer)
  assert.ok(Buffer.from(pack['成片.webm']).equals(clip.buffer))
  if (srv) verifySnapshot(await srv.read())
  assert.deepEqual(errors, [])
  console.log(label, '恢复图片、视频、回执和成片素材包逐字节一致')
} catch (e) {
  await debug(e)
} finally {
  await close()
}
