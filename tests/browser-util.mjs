import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
import { fixture } from './local-fixture.mjs'
export const offline = process.argv.includes('--offline'),
  mobile = process.argv.includes('--mobile')
export const label = (offline ? '离线版' : '服务版') + (mobile ? '手机' : '电脑')
export async function launch() {
  const srv = offline ? null : await fixture()
  const entry = offline ? pathToFileURL(resolve('交付/吉号吧工作台.html')).href + '#/' : srv.base
  const browser = await chromium.launch({ channel: process.env.JHB_CHROME || 'chrome', headless: true })
  const errors = []
  const options = {
    locale: 'zh-CN',
    offline,
    reducedMotion: 'reduce',
    colorScheme: 'light',
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile,
    hasTouch: mobile,
    acceptDownloads: true,
  }
  const ctx = await browser.newContext(options)
  async function newPage(context = ctx) {
    const page = await context.newPage()
    page.setDefaultTimeout(8000)
    page.on('pageerror', (e) => errors.push(e.stack || e.message))
    page.on('console', (m) => {
      if (m.type() === 'error' && !/409 \(Conflict\)/.test(m.text())) errors.push(m.text().slice(0, 220))
    })
    page.on('request', (r) => {
      if (!/^(blob:|data:|file:|http:\/\/127\.0\.0\.1:)/.test(r.url())) errors.push('出现外部请求 ' + r.url())
    })
    return page
  }
  const page = await newPage()
  const get = (s, p = page) => p.locator(s)
  const btn = (s, scope = page) =>
    scope.getByRole('button', { name: s, exact: typeof s === 'string' }).first()
  const click = async (s, scope = page) => btn(s, scope).click()
  const dialog = get('[role=dialog]')
  async function go(route, p = page) {
    await p.goto(entry + route)
    await p.waitForSelector('main')
    await p.waitForSelector('main h1')
    await p.evaluate(() => document.fonts.ready)
  }
  async function close() {
    try {
      await browser.close()
    } finally {
      await srv?.close()
    }
  }
  async function debug(e, p = page) {
    await mkdir('test-results', { recursive: true })
    await p.screenshot({ path: 'test-results/' + label + '-failure.png' }).catch(() => {})
    console.error(p.url(), errors.join('\n').slice(0, 600), srv?.log?.slice(-500) || '')
    console.error(
      (
        await p
          .locator('body')
          .innerText({ timeout: 1300 })
          .catch(() => '')
      ).slice(-920),
    )
    throw e
  }
  return {
    browser,
    entry,
    ctx,
    srv,
    page,
    errors,
    options,
    get,
    btn,
    click,
    dialog,
    go,
    close,
    debug,
    newPage,
  }
}
