import { launch, offline } from './browser-util.mjs'
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
const { page, go, get, click, close, errors, debug } = await launch()
const widths = [320, 360, 390, 560, 740, 768, 890, 960, 1001, 1140, 1280, 1440, 1680]
const pages = [
  'admin/overview',
  'admin/schedule',
  'admin/schedule?view=queue',
  'admin/schedule?view=calendar',
  'admin/schedule?view=calendar&track=routine',
  'admin/schedule?view=rules',
  'admin/schedule?view=logs',
  'admin/matrix',
  'admin/ideas',
  'admin/ideas?tab=briefs',
  'admin/ideas?tab=picks',
  'admin/create',
  'admin/results',
  'admin/assets',
  'admin/sources',
  'admin/agents',
  'admin/agents?tab=org',
  'admin/agents?tab=monitor',
  'admin/live',
  'admin/team',
  'admin/team?tab=accounts',
  'work/today',
  'work/image',
  'work/video',
  'work/ideas',
  'work/history',
]
let n = 0
async function audit(url, selectors) {
  for (const w of widths) {
    await page.setViewportSize({ width: w, height: w > 560 ? 860 : 750 })
    await page.waitForFunction((width) => window.innerWidth === width, w)
    const issues = await page.evaluate(async (sel) => {
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => a.playState === 'running' && a.effect.getTiming().iterations !== Infinity)
          .map((a) => a.finished),
      )
      const full = document.documentElement.scrollWidth
      const problems = []
      if (full > innerWidth + 1) problems.push('document ' + full + ' vs ' + innerWidth)
      for (const item of [...document.querySelectorAll(sel)]) {
        const b = item.getBoundingClientRect()
        if (
          item.closest('.matrix-scroll,.cal-scroll,.s-nav,.chip-wrap,.shelf-filter,.tabs-nav') ||
          item.offsetWidth === 0 ||
          getComputedStyle(item).visibility === 'hidden'
        )
          continue
        if (b.right > innerWidth + 2 || b.left < -2 || item.scrollWidth > item.clientWidth + 3) {
          const bad =
            item.className +
            ' "' +
            item.textContent.slice(0, 10) +
            '" ' +
            Math.round(b.left) +
            '..' +
            Math.round(b.right) +
            ' (' +
            item.clientWidth +
            '/' +
            item.scrollWidth +
            ')'
          if (!problems.includes(bad)) problems.push(bad)
        }
      }
      return problems
    }, selectors)
    if (issues.length) errors.push([url, w, issues.slice(0, 4)])
    n++
  }
}

const main =
  '.top-inner,.switcher,.panel,.metric,.top-actions,.section-title,.page-heading,.task-action,.worker-stats,.workspace,.record,.asset,.team-line,.filters,.wizard-track,.run-row,.rank-row,.nav-section,.work-row-inner,.channel-option,.title-group,.date,.btn.primary,.workspace-note,.s-auto-text,.s-number,.s-today-foot,.s-tools,.q-line,.s-log,.s-automatic,.routine-item,.s-stack,.sticky-actions,.shelf-card,.portal,.quota-links,.brief-row,.idea-row,.goal-line,.a-role'
const modal =
  '.dialog,.dialog-head,.dialog-body,.dialog-footer,.form-grid,.task-info,.action-field,.text-view,.source-check,.text-tools,.detail-pairs,.item-row,.node-run,.channel-choose,.master-paper'
try {
  for (const route of pages) {
    await go(route)
    if (route.includes('overview') || route.includes('results'))
      await get('.trend-view svg').first().waitFor()
    await audit(route, main)
  }
  await go('admin/schedule')
  await click('新建任务')
  await get('.dialog').waitFor()
  await audit('order', modal)
  await go('admin/schedule?view=queue')
  await get('.q-line').first().click()
  await audit('job', modal)
  await go('admin/ideas?tab=briefs')
  await click('查看母稿')
  await audit('brief', modal)
  await go('work/image')
  await click('预览')
  await audit('preview', modal)
  await go('work/today')
  await get('.task-action .btn').first().click()
  await audit('task', modal)
  console.log(n, '次响应式布局检查，', errors.length, '项异常')
  await mkdir('test-results', { recursive: true })
  await writeFile(
    'test-results/layout' + (offline ? '-offline' : '') + '.json',
    JSON.stringify(errors, null, 1),
  )
  if (errors.length) console.log(JSON.stringify(errors).slice(0, 3500))
  assert.equal(errors.length, 0)
} catch (e) {
  await debug(e)
} finally {
  await close()
}
