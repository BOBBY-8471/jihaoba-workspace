import type { Browser, BrowserContext, Locator, Page } from 'playwright'
import { addEvidence, clean, dateKey, parseDate, recent, relevant, shortlist } from './analysis.ts'
import { searchPlan } from './sales.ts'
import { sourceNames } from './types.ts'
import type { Event, Hit, Metrics, Platform, Report } from './types.ts'

export type BrowserHooks = {
  start: (title: string, detail: string) => Event
  finish: (event: Event, detail: string, state?: Event['state']) => void
  saveShot: (buffer: Buffer) => number
}

const platforms = {
  douyin: {
    domain: 'douyin.com',
    assets: [
      'douyin.com',
      'douyincdn.com',
      'douyinpic.com',
      'byteimg.com',
      'bytedance.com',
      'bytegoofy.com',
      'bytecdn.cn',
      'bytednsdoc.com',
      'byted-static.com',
      'douyinstatic.com',
      'douyinvod.com',
      'bytedance.net',
      'zijieapi.com',
      'bytetos.com',
      'zjcdn.com',
    ],
    search: (q: string) => 'https://www.douyin.com/search/' + encodeURIComponent(q) + '?type=video',
    links: 'a[href*="/video/"], a[href*="/note/"], a[href*="modal_id="]',
    card: '[data-e2e="search_result-item"], [data-e2e="search-result-item"], li, article',
    title: '[data-e2e="search-card-desc"], [data-e2e="video-desc"], [class*="title"], h2, h3',
    body: '[data-e2e="video-desc"], [data-e2e="detail-desc"], [data-e2e="video-detail-desc"], [class*="video-info"] h1, main h1, h1',
    date: '[data-e2e="video-publish-time"], [data-e2e="video-create-time"], time, [class*="publish-time"]',
    comments:
      '[data-e2e="comment-item"] [data-e2e="comment-level-1"], [data-e2e="comment-item"] [class*="comment-content"], [data-e2e="comment-content"], [data-e2e="comment-level-1"]',
    metrics: {
      点赞: '[data-e2e="video-player-digg"], [data-e2e="detail-video-like"], [data-e2e="like-count"]',
      评论: '[data-e2e="video-player-comment"], [data-e2e="detail-video-comment"], [data-e2e="comment-count"]',
      收藏: '[data-e2e="video-player-collect"], [data-e2e="detail-video-collect"]',
      分享: '[data-e2e="video-player-share"], [data-e2e="detail-video-share"]',
    },
  },
  xiaohongshu: {
    domain: 'xiaohongshu.com',
    assets: ['xiaohongshu.com', 'xhscdn.com', 'xhslink.com'],
    search: (q: string) => 'https://www.xiaohongshu.com/search_result?keyword=' + encodeURIComponent(q),
    links: 'a[href*="/explore/"], a[href*="/search_result/"], a[href*="/discovery/item/"]',
    card: 'section.note-item, .note-item, article',
    title: '.title, .footer .title, h2, h3',
    body: '#detail-desc, .note-content .desc, .note-detail-mask .desc, article .desc, article [data-testid="note-desc"]',
    date: '.note-content .date, .note-content .bottom-container, article time, .note-detail-mask .date',
    comments: '.comment-item .content .note-text, .comment-item .content, .parent-comment .note-text',
    metrics: {
      点赞: '.interact-container .like-wrapper .count, .engage-bar .like-wrapper .count',
      评论: '.interact-container .chat-wrapper .count, .engage-bar .chat-wrapper .count',
      收藏: '.interact-container .collect-wrapper .count, .engage-bar .collect-wrapper .count',
    },
  },
}
export function publicWork(platform: Platform, raw: string) {
  try {
    const site = platforms[platform]
    const base = 'https://www.' + site.domain
    const u = new URL(raw, base)
    if (u.protocol !== 'https:' || u.host !== 'www.' + site.domain || u.username || u.password) return
    if (platform === 'douyin') {
      const match = u.pathname.match(/^\/(video|note)\/(\d{8,24})\/?$/)
      if (match) return base + '/' + match[1] + '/' + match[2]
      const id = u.searchParams.get('modal_id')
      if (u.pathname.startsWith('/search/') && id && /^\d{8,24}$/.test(id)) return base + '/video/' + id
    } else {
      const id = u.pathname.match(
        /^\/(?:explore|search_result|discovery\/item)\/([0-9a-fA-F]{16,32})\/?$/,
      )?.[1]
      if (id) return base + '/explore/' + id
    }
  } catch {
    /* invalid or non-public link */
  }
}
class SourceIssue extends Error {}
export function wallMessage(text: string) {
  if (
    /验证码中间页|安全验证|请完成验证|拖动.*滑块|完成拼图|访问异常|访问受限|访问频繁|请求过于频繁|验证码验证|验证您不是|用户访问被限制|环境存在风险/.test(
      text,
    )
  )
    return '平台要求验证或限制访问，已停止该渠道。'
  if (
    /登录后(?:可|即|再|查|观|浏|才|搜|解)|请先登录|登录查看|登录以继续|扫码登录|打开.*扫码|登录后体验|登录小红书|登录查看更多|登录后才能/.test(
      text,
    )
  )
    return '平台要求登录，已停止该渠道。'
  if (/笔记暂时无法浏览|作品不存在|该内容暂时无法|内容已被删除|该笔记暂时无法/.test(text))
    return '作品当前不可公开阅读。'
}
function readableText(text: string) {
  return clean(text.replace(/https?:\/\/\S+/gi, ' ')).slice(0, 2600)
}
function firstVisible(page: Page, selector: string) {
  return page.locator(selector).filter({ visible: true }).first()
}
async function textOf(page: Page, selector: string) {
  const item = firstVisible(page, selector)
  return (await item.isVisible()) ? (await item.innerText({ timeout: 1200 })).trim() : ''
}
async function snapshot(node: Locator, event: Event, hooks: BrowserHooks) {
  // Capture only the public caption, never the login screen, author, comment section or browser profile.
  try {
    const text = await node.innerText({ timeout: 800 })
    if (
      !text ||
      text.length > 1600 ||
      clean(text).includes('[已脱敏]') ||
      wallMessage(text) ||
      (await node.locator('img,video,iframe,input,canvas').count())
    )
      return
    const shot = await node.screenshot({
      type: 'jpeg',
      quality: 65,
      timeout: 1600,
      animations: 'disabled',
      caret: 'hide',
    })
    if (shot.length < 250000) event.shot = hooks.saveShot(shot)
  } catch {
    /* A transient or hidden caption need not have a screenshot. */
  }
}

async function context(browser: Browser, platform: Platform) {
  const ctx = await browser.newContext({
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    acceptDownloads: false,
    serviceWorkers: 'block',
    viewport: { width: 1280, height: 840 },
  })
  ctx.setDefaultTimeout(4500)
  ctx.setDefaultNavigationTimeout(12000)
  const site = platforms[platform]
  await ctx.route('**/*', async (route) => {
    const r = route.request(),
      u = new URL(r.url()),
      kind = r.resourceType()
    const ok =
      u.protocol === 'https:' &&
      !u.port &&
      !u.username &&
      !u.password &&
      r.method() === 'GET' &&
      (kind === 'document'
        ? (u.hostname === 'www.' + site.domain &&
            (platform === 'douyin' ? /^\/search\//.test(u.pathname) : u.pathname === '/search_result')) ||
          !!publicWork(platform, u.href)
        : ['stylesheet', 'script', 'xhr', 'fetch', 'font'].includes(kind) &&
          site.assets.some((host) => u.hostname === host || u.hostname.endsWith('.' + host)))
    if (ok) await route.continue()
    else await route.abort()
  })
  await ctx.routeWebSocket('**/*', (sock) => sock.close())
  return ctx
}
async function visit(page: Page, platform: Platform, url: string, selector: string) {
  const res = await page.goto(url, { waitUntil: 'domcontentloaded' })
  if (!res || res.status() >= 400)
    throw new SourceIssue('平台返回 HTTP ' + (res?.status() ?? '异常') + '，跳过本页。')
  if (new URL(page.url()).hostname !== 'www.' + platforms[platform].domain)
    throw new SourceIssue('已离开公开页面，暂停该渠道。')
  const titleIssue = wallMessage(await page.title())
  if (titleIssue) throw new SourceIssue(titleIssue)
  const target = firstVisible(page, selector)
  await target.waitFor({ state: 'visible', timeout: 6400 }).catch(() => {})
  const text = (await page.locator('body').innerText()).slice(0, 4800)
  const wall = wallMessage(await page.title()) ?? wallMessage(text)
  const dialog = await textOf(
    page,
    '[role="dialog"], [class*="login-modal"], .login-container, .login-mask, [class*="verify-wrap"]',
  )
  const locked = wallMessage(dialog)
  if (locked || (wall && (!(await target.isVisible()) || wall.includes('验证'))))
    throw new SourceIssue(locked || wall)
  if (!(await target.isVisible())) {
    if (/暂时没有找到|暂无相关|未找到相关|没有搜到|没有找到相关|暂无搜索结果|没有相关结果/.test(text))
      return false
    throw new SourceIssue('未识别到公开内容，可能需要登录或页面结构已变化。')
  }
  return true
}
export async function publicCards(page: Page, platform: Platform) {
  const site = platforms[platform]
  const entries = await page
    .locator(site.links)
    .filter({ visible: true })
    .evaluateAll(
      (anchors, selectors) =>
        anchors.slice(0, 40).map((a) => {
          const box = a.closest(selectors.card) ?? a
          const caption = box.querySelector<HTMLElement>(selectors.title)
          const text =
            caption?.innerText ||
            (a as HTMLElement).innerText ||
            a.getAttribute('title') ||
            a.getAttribute('aria-label') ||
            ''
          return {
            url: (a as HTMLAnchorElement).href,
            title: text.trim().split('\n').filter(Boolean).slice(0, 2).join(' '),
          }
        }),
      { card: site.card, title: site.title },
    )
  const hits = new Map<string, Hit>()
  for (const row of entries) {
    const url = publicWork(platform, row.url)
    if (!url || hits.has(url)) continue
    const title = readableText(row.title).slice(0, 110)
    if (!title || /^\d[\d.:万+]*$/.test(title)) continue
    hits.set(url, { source: platform, title, url, preview: '公开搜索结果，仅作线索' })
  }
  return [...hits.values()].slice(0, 16)
}
export async function publicDetail(page: Page, platform: Platform) {
  const site = platforms[platform]
  const caption = firstVisible(page, site.body)
  const body = readableText(await caption.innerText())
  const published = parseDate(await textOf(page, site.date))
  const metrics: Metrics = {}
  for (const [name, selector] of Object.entries(site.metrics)) {
    const metric = (await textOf(page, selector))
      .replace(/\s/g, '')
      .match(/^(?:点赞|评论|收藏|分享)?(\d{1,9}(?:\.\d{1,2})?[万亿wWkK]?\+?)$/)
    if (metric) metrics[name as keyof Metrics] = metric[1]
  }
  const comments = await page
    .locator(site.comments)
    .filter({ visible: true })
    .evaluateAll((nodes) =>
      nodes
        .filter((n) => !nodes.some((m) => m !== n && n.contains(m)))
        .slice(0, 8)
        .map((n) => (n as HTMLElement).innerText),
    )
  return {
    body,
    published,
    metrics,
    caption,
    comments: comments
      .map(readableText)
      .filter((t) => t.length >= 6 && t.length <= 145 && !t.includes('[已脱敏]'))
      .slice(0, 3),
  }
}

function issue(error: unknown) {
  if (error instanceof SourceIssue) return error.message
  if (error instanceof Error && error.name === 'TimeoutError') return '页面超时，已跳过。'
  return '公开页面暂不可读，已跳过。'
}
async function launch() {
  const { chromium } = await import('playwright')
  return chromium
    .launch({ channel: process.env.JHB_CHROME || 'chrome', headless: true, timeout: 10000 })
    .catch(() => chromium.launch({ headless: true, timeout: 8000 }))
    .catch(() => {
      throw new SourceIssue('无法启动浏览器，请安装 Chrome 或 Playwright Chromium。')
    })
}

// One ephemeral context per platform. No persisted credentials, alternate login, or secondary searches.
export function platformCollector(report: Report, hooks: BrowserHooks, signal: AbortSignal) {
  let browser: Promise<Browser> | undefined
  const contexts = new Map<Platform, BrowserContext>()
  const selected = new Map<Platform, Hit[]>()
  const visited = new Set<Platform>()
  const attempted = new Set<Platform>()
  const succeeded = new Set<Platform>()
  const close = async () => {
    signal.removeEventListener('abort', cancel)
    await browser?.then((b) => b.close()).catch(() => {})
  }
  const cancel = () => {
    void close()
  }
  signal.addEventListener('abort', cancel, { once: true })
  async function search(platform: Platform) {
    signal.throwIfAborted()
    if (!report.task.sources.includes(platform) || attempted.has(platform))
      throw Error('该平台不在采集范围或已检索。')
    attempted.add(platform)
    const site = platforms[platform],
      name = sourceNames[platform]
    const query = searchPlan(report.task).platform
    const event = hooks.start(name + ' · 搜索作品', 'Playwright · ' + query)
    let page: Page | undefined
    try {
      const b = await (browser ??= launch())
      signal.throwIfAborted()
      const ctx = await context(b, platform)
      contexts.set(platform, ctx)
      page = await ctx.newPage()
      const url = site.search(query)
      const visible = await visit(page, platform, url, site.links)
      const hits = visible ? await publicCards(page, platform) : []
      if (visible && !hits.length) throw new SourceIssue('未能解析公开作品列表，已保留异常记录。')
      signal.throwIfAborted()
      const picks = shortlist(hits, report)
      selected.set(platform, picks)
      report.hits.push(...hits)
      succeeded.add(platform)
      hooks.finish(event, query + ' · 读取 ' + hits.length + ' 条公开结果 · 选中 ' + picks.length + ' 条')
      return picks
    } catch (err) {
      signal.throwIfAborted()
      hooks.finish(event, issue(err), 'warning')
      return []
    } finally {
      await page?.close().catch(() => {})
    }
  }
  async function detail(platform: Platform) {
    const ctx = contexts.get(platform),
      items = selected.get(platform)
    if (!ctx || !items?.length || visited.has(platform)) throw Error('本轮没有可读的平台作品。')
    visited.add(platform)
    for (const [index, hit] of items.entries()) {
      signal.throwIfAborted()
      const event = hooks.start(
        sourceNames[platform] + ' · ' + (platform === 'douyin' ? '视频文案' : '笔记正文'),
        hit.title,
      )
      let page: Page | undefined
      try {
        page = await ctx.newPage()
        if (
          !(await visit(page, platform, hit.url, platforms[platform].body)) ||
          publicWork(platform, page.url()) !== hit.url
        )
          throw new SourceIssue('未找到对应作品的公开正文。')
        const { body, metrics, comments, published, caption } = await publicDetail(page, platform)
        hit.metrics = metrics
        hit.published = published
        if (published && published > dateKey(report.asOf)) throw new SourceIssue('发布时间异常，已略过。')
        if (!relevant(hit.title + ' ' + body, report.task.query) || body.length < 12) {
          hit.outcome = '正文太短或与业务方向不匹配'
          hooks.finish(event, hit.outcome)
          continue
        }
        await snapshot(caption, event, hooks)
        signal.throwIfAborted()
        const n = report.evidence.length
        addEvidence(report, hit, body, platform === 'douyin' ? '视频文案' : '笔记正文', event.shot)
        const bodyCount = report.evidence.length - n
        if (bodyCount) {
          for (const comment of comments) addEvidence(report, hit, comment, '公开评论')
        }
        const notes = report.evidence.length - n - bodyCount
        hit.outcome = bodyCount
          ? '正文 ' +
            bodyCount +
            ' 条 · 公开评论 ' +
            notes +
            ' 条' +
            (recent(published, report.asOf, report.task.days) ? ' · 近期' : '')
          : '正文重复或无可引用的原文'
        hooks.finish(event, hit.outcome)
      } catch (err) {
        signal.throwIfAborted()
        hit.outcome = issue(err)
        hooks.finish(event, hit.outcome, 'warning')
        if (hit.outcome.includes('停止该渠道')) {
          for (const extra of items.slice(index + 1)) extra.outcome = '渠道受限，本轮不再访问'
          break
        }
      } finally {
        await page?.close().catch(() => {})
      }
    }
    return items.map((h) => h.url)
  }
  return { search, detail, close, attempted, succeeded, visited, selected }
}
