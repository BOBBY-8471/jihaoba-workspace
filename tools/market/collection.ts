import { addEvidence, clean, dateKey, parseDate, relevant, shortlist } from './analysis.ts'
import { leadOnly, offTopic, outside, searchPlan, signalsFor, superstition } from './sales.ts'
import { config, evidencePayload } from './agent.ts'
import { platformCollector } from './browser.ts'
import type { BrowserHooks } from './browser.ts'
import { platformIds, sourceNames, taskTools } from './types.ts'
import type { Event, Hit, Report } from './types.ts'

export function publicArticle(value: unknown) {
  if (typeof value !== 'string' || value.length > 1200) return
  try {
    const u = new URL(value)
    if (
      !['http:', 'https:'].includes(u.protocol) ||
      u.port ||
      u.username ||
      u.password ||
      !/^[a-z0-9.-]+\.[a-z]{2,24}$/.test(u.hostname) ||
      /(^|\.)(?:local|internal|localhost|home|lan|douyin\.com|iesdouyin\.com|xiaohongshu\.com|xhslink\.com)$/.test(
        u.hostname,
      ) ||
      /(?:^|[?&])(?:access_token|token|key|api_key|authorization|sig|signature|code|session|cookie|xsec_token)=/i.test(
        u.search,
      ) ||
      /sk-[a-z0-9_-]{8,}/i.test(decodeURIComponent(value))
    )
      return
    u.hash = ''
    return u.href
  } catch {
    return
  }
}
function text(v: unknown) {
  return typeof v === 'string' ? clean(v).slice(0, 260) : ''
}
export function searchResults(report: Report, records: unknown) {
  const hits: Hit[] = []
  if (!Array.isArray(records)) return hits
  for (const item of records.slice(0, config.budget.results)) {
    const url = publicArticle(item?.url)
    if (!url) continue
    const title = text(item.title).slice(0, 110) || new URL(url).hostname
    const preview = text(item.snippet)
    const published = parseDate(text(item.publishedAt))
    hits.push({ url, source: 'web', title, preview, published })
  }
  report.hits.push(...hits)
  return shortlist(hits, report)
}
// Preserve the order of consecutive short rows in a comparison table or a product list.
// They often span a use case, two patterns, and a one-line explanation.
function articleBody(raw: string, title: string) {
  const lines = raw
    .split(
      /\n\s*(?:友情链接|推荐阅读|相关阅读|免责声明|上一篇|下一篇|更多推荐|相关推荐|猜你喜欢|版权声明|相关资讯)\s*(?:[：:]|\n|$)/,
    )[0]
    .split(/\n+/)
  const blocks: string[] = []
  let list = ''
  const flush = () => {
    if (list) blocks.push(list)
    list = ''
  }
  for (const rawLine of lines) {
    const line = clean(rawLine)
    if (
      !line ||
      line === title ||
      line.startsWith('[') ||
      /^(?:当前位置|当前位置为|首\s*页|网站导航|导航菜单|返回首页|本文来源|发布时间|更新时间|发布日期)[\s：:>]/.test(
        line,
      )
    ) {
      flush()
      continue
    }
    if (
      list.length + line.length >= 185 ||
      line.length > 65 ||
      leadOnly(line) ||
      outside.test(line) ||
      offTopic.test(line) ||
      superstition.test(line) ||
      !signalsFor(line).length
    ) {
      flush()
      blocks.push(line)
      continue
    }
    list = list ? list + ' ' + line : line
    if (/[。！？；?]$/.test(line)) flush()
  }
  flush()
  return blocks.join('\n')
}

export function readArticle(report: Report, hit: Hit, content: unknown) {
  if (typeof content !== 'string') return '未读取到正文'
  const raw = content
    .slice(0, 28000)
    .replace(/!\[[^\]\n]*\]\([^)\n]*\)/g, ' ')
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, '$1')
    .replace(/https?:\/\/[^\s]+|[*_#\x60]/g, ' ')
    .replace(/<[^>\n]{0,240}>/g, ' ')
  const date = raw.match(
    /(?:发布时间|发布日期|发布于|来源)[：: ]?.{0,20}(20\d\d[年./-]\d\d?[月./-]\d\d?)/,
  )?.[1]
  hit.published = parseDate(date ?? '') ?? hit.published
  if (hit.published && hit.published > dateKey(report.asOf)) return '日期异常，未采用'
  const body = articleBody(raw, hit.title)
  if (!body.split(/\n+|(?<=[。！？；])/u).some((s) => relevant(s, report.task.query)))
    return '正文未命中业务方向'
  const n = report.evidence.length
  addEvidence(report, hit, body, '网页正文')
  return report.evidence.length > n
    ? '已取证 ' + (report.evidence.length - n) + ' 条'
    : '正文重复或无可引用的材料'
}

export type RequestData = {
  queries?: unknown
  sources?: unknown
  text?: unknown
  url?: unknown
  status?: unknown
  failed?: boolean
}
export type RequestTool = (action: string, data: RequestData) => Promise<unknown>

export function collection(report: Report, hooks: BrowserHooks, signal: AbortSignal) {
  const platforms = platformCollector(report, hooks, signal)
  const allowed = new Set(taskTools(report.task, !!report.from))
  const available = new Map<string, Hit>()
  const fetched = new Set<string>()
  const reading = new Map<string, Event>()
  let search: Event | undefined
  let webReady = false
  const request: RequestTool = async (action, data) => {
    signal.throwIfAborted()
    const tool = action.split('.')[0]
    if (!allowed.has(tool) || !config.tools.includes(tool)) throw Error('本轮未选择该工具。')
    if (action === 'web_search.start' && !search) {
      const q = data.queries
      const plan = searchPlan(report.task).queries
      if (
        !Array.isArray(q) ||
        !q.length ||
        q.length !== plan.length ||
        q.length > config.budget.queries ||
        q.some((v, i) => typeof v !== 'string' || clean(v).replace(/\s/g, '') !== plan[i].replace(/\s/g, ''))
      )
        throw Error('无效搜索词。')
      report.queries = q.map(text)
      search = hooks.start('全网 · Web Search', report.queries.join(' · '))
      return { ok: true }
    }
    if (action === 'web_search.finish' && search?.state === 'running') {
      const hits = searchResults(report, data.sources)
      webReady = !data.failed && Array.isArray(data.sources)
      for (const h of hits) available.set(h.url, h)
      hooks.finish(
        search,
        webReady
          ? report.queries!.join(' · ') +
              ' · 返回 ' +
              report.hits.filter((h) => h.source === 'web').length +
              ' 条，选读 ' +
              hits.length +
              ' 条'
          : 'DeepSeek Search 未返回结果，请检查服务权限或网络。',
        webReady ? 'done' : 'warning',
      )
      return {
        hits: hits.map(({ url, title }) => ({ url, title })),
      }
    }
    if (tool === 'web_fetch' && typeof data.url === 'string') {
      const url = data.url
      const hit = available.get(url)
      if (!hit) throw Error('未见于本轮检索。')
      if (action === 'web_fetch.start' && !fetched.has(url) && fetched.size < report.task.limit) {
        fetched.add(url)
        reading.set(url, hooks.start('全网 · Web Fetch', hit.title))
        return { ok: true }
      }
      const event = reading.get(url)
      if (action === 'web_fetch.finish' && event?.state === 'running') {
        const ok = !data.failed && data.status === 200 && typeof data.text === 'string' && !!data.text.trim()
        hit.outcome = ok ? readArticle(report, hit, data.text) : '正文不可读，未采用搜索摘要'
        hooks.finish(event, hit.title + ' · ' + hit.outcome, ok ? 'done' : 'warning')
        return evidencePayload(report, [url])
      }
    }
    for (const p of platformIds) {
      if (action === p + '_search') {
        const hits = await platforms.search(p)
        return {
          hits: hits.map((h) => ({ title: h.title })),
          status: platforms.succeeded.has(p) ? '已检索' : '公开页面暂不可用，本轮跳过',
        }
      }
      if (action === p + '_detail') {
        return evidencePayload(report, await platforms.detail(p))
      }
    }
    throw Error('不允许重复或越序调用。')
  }
  async function onlyPlatforms() {
    const selected = platformIds.filter((p) => report.task.sources.includes(p))
    await Promise.all(
      selected.map(async (p) => {
        const hits = await platforms.search(p)
        if (hits.length) await platforms.detail(p)
      }),
    )
  }
  function finish() {
    signal.throwIfAborted()
    if (!report.from) {
      for (const hit of report.hits) if (!hit.outcome) hit.outcome = '本轮未选读'
      const missing = report.task.sources.filter((p) =>
        p === 'web'
          ? !search || available.size > fetched.size
          : (p === 'douyin' || p === 'xiaohongshu') &&
            (!platforms.attempted.has(p) || (platforms.selected.get(p)?.length && !platforms.visited.has(p))),
      )
      if (missing.length) {
        const ev = hooks.start('渠道覆盖检查', '核对请求的渠道')
        hooks.finish(
          ev,
          missing.map((p) => sourceNames[p]).join('、') + ' 未完成检索或阅读，未补造结果。',
          'warning',
        )
      }
      if (!webReady && !platforms.succeeded.size) throw Error('所有来源均未能读取，请查看执行记录。')
    }
    report.incomplete = !!report.incomplete || report.events.some((e) => e.state === 'warning')
    report.collected = true
    if (!report.evidence.length)
      report.held.push(
        report.hits.length && report.hits.every((h) => h.selection === 'excluded')
          ? '本轮检索结果全部未通过初筛，可在检索结果中查看原因。'
          : '本轮没有可引用的正文，搜索摘要或标题不能单独生成选题。',
      )
  }
  return { request, onlyPlatforms, finish, close: platforms.close }
}
