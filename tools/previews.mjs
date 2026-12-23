import { seed } from '../src/seed.ts'
import { heartbeat, todayBatches } from '../src/planner.ts'
import { claim, approve, complete, reject } from '../src/flow.ts'
import { lookup } from '../src/model.ts'
import { verifySnapshot } from '../src/backup.ts'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const output = '交付/页面预览'
const entry = pathToFileURL(resolve('交付/吉号吧工作台.html')).href + '#/'
await mkdir(output, { recursive: true })
const browser = await chromium.launch({ channel: process.env.JHB_CHROME || 'chrome' })
const errors = []
const now = Date.now()
const base = now - 65000
const demo = seed(base)
for (let i = 1; i <= 65; i++) heartbeat(demo, base + i * 1000)
const batches = todayBatches(demo, 'mobile', now)
const ids = new Set(batches.map((b) => b.id))
const available = demo.tasks.filter((t) => t.status === 'open' && ids.has(lookup(demo.media, t.mid).batch))
const report = structuredClone(demo)
if (available.length >= 12) {
  for (const [n, t] of available.slice(0, 8).entries()) {
    const row = lookup(report.tasks, t.id),
      m = lookup(report.media, row.mid)
    const member = n % 2 ? 'lin' : 'zhou'
    claim(report, row.id, member)
    approve(report, row.id, member, m.updated, true)
    complete(report, row.id, member, Date.now(), 'https://example.com/jihaoba/demo/' + row.id.slice(0, 8))
  }
  const [a, b] = available.slice(8, 10)
  claim(report, a.id, 'lin')
  claim(report, b.id, 'zhou')
  reject(report, b.id, 'zhou', '封面配色有误', lookup(report.media, b.mid).updated)
}
verifySnapshot(report)
const shot = async (name, url, width = 1440, height = 1040, night = false, click, data = demo) => {
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width, height },
    colorScheme: night ? 'dark' : 'light',
    offline: true,
    reducedMotion: 'reduce',
    isMobile: width < 600,
    hasTouch: width < 600,
    deviceScaleFactor: width < 600 ? 2 : 1,
  })
  try {
    const p = await context.newPage()
    p.on('pageerror', (e) => errors.push(e.message))
    await p.clock.setFixedTime(new Date(now))
    await p.goto(entry + 'admin/schedule')
    await p.locator('main h1').waitFor()
    await p.evaluate(async (data) => {
      await new Promise((resolve, reject) => {
        const req = indexedDB.open('jihaoba-workspace-v1', 1)
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const tx = req.result.transaction('state', 'readwrite')
          tx.objectStore('state').put(data, 'workspace')
          tx.oncomplete = () => {
            req.result.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      })
    }, data)
    await p.goto(entry + url)
    await p.reload()
    await p.locator('main h1').waitFor()
    if (click) await click(p)
    if (url.includes('overview') || url.includes('results')) await p.locator('.trend-view svg').waitFor()
    await p.evaluate(() => document.fonts.ready)
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.cover img')].every((c) => c.naturalWidth > 0),
    )
    await p.waitForTimeout(320)
    if (await p.locator('.toast').count()) await p.locator('.toast').waitFor({ state: 'hidden' })
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1))
      throw Error(name + ' 横向溢出')
    const path = output + '/' + name + '.png'
    await p.screenshot({ path, animations: 'disabled', fullPage: name.includes('调度规则') })
    console.log(path)
  } finally {
    await context.close()
  }
}
try {
  await shot('01-任务调度中心', 'admin/schedule', 1440, 1240)
  await shot('02-任务队列', 'admin/schedule?view=queue', 1440, 1150)
  await shot('03-排期日历', 'admin/schedule?view=calendar', 1440, 1150)
  await shot('04-调度规则', 'admin/schedule?view=rules', 1440, 1100)
  await shot('05-生产矩阵', 'admin/matrix', 1500, 1120, false, null, report)
  await shot('06-选题池', 'admin/ideas', 1440, 1060)
  await shot('07-母稿库', 'admin/ideas?tab=briefs', 1440, 1030, false, async (p) => {
    await p.getByRole('button', { name: '查看母稿', exact: true }).first().click()
  })
  await shot('08-数字员工协作', 'admin/agents', 1460, 1180)
  await shot('09-部门与员工', 'admin/agents?tab=org', 1460, 1080, true)
  await shot('10-员工首页', 'work/today', 390, 880)
  await shot('11-图文货架', 'work/image?platform=小红书', 390, 930)
  await shot('12-视频货架', 'work/video', 390, 930)
  await shot('13-发布作业', 'work/today?stage=posting', 390, 890, false, async (p) => {
    await p.locator('.task-action .btn').first().click()
  })
  await shot('14-直播中心', 'admin/live', 1440, 965)
  await shot('15-车牌经营总览', 'admin/overview', 1440, 1130, false, async (p) => {
    await p.locator('.sector-btn:visible').first().click()
    await p.locator('.mini-pop').getByRole('button', { name: '车牌靓号' }).click()
  })
  await shot('16-效果复盘', 'admin/results', 1440, 1140)
  await shot('17-自主创作', 'work/ideas?filter=unrated', 390, 920, false, async (p) => {
    await p.locator('.idea-row').first().getByRole('button', { name: '视频', exact: true }).click()
  })
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser.close()
}
