import {
  budget,
  business,
  directionMatch,
  inquiryPattern,
  display,
  location,
  memory,
  mobileContext as industry,
  offTopic,
  outside,
  pattern,
  personalUse,
  salesExclusion,
  sellerEvidence,
  salesWeight,
  searchPlan,
  signalsFor,
  superstition,
} from './sales.ts'
import { sources, sourceNames, directions } from './types.ts'
import type { Task, Evidence, Report, Idea, Hit, Hotspot } from './types.ts'

const buying = [
  { name: '商务用号', match: new RegExp(business.source + '|' + memory.source) },
  { name: '生日纪念', match: personalUse },
  { name: '价格与选购', match: budget },
  { name: '号型偏好', match: pattern },
  { name: '地域与号段', match: location },
  { name: '同行展示', match: display },
]
const general = { name: '选号需求', match: industry }
const serviceTopics = [
  { name: '过户条件', match: /过户|转让|继承|过入方/ },
  { name: '预存抵扣', match: /预存|话费返还|返充|抵扣|抵减/ },
  { name: '合约与低消', match: /低消|月保底|最低(?:月)?消费|保底消费|月承诺|协议期|签约期|合约|违约金|解约/ },
  { name: '号码再利用', match: /二次(号码|放号)|前任?机主|解绑|号码焕新|重新放号/ },
  { name: '携号转网', match: /携号|转网|号码转出|号码转入/ },
  { name: '交易安全', match: /诈骗|被骗|骗取|陷阱|虚假|冒充|风险提示|上当/ },
  { name: '拍卖案例', match: /拍卖|起拍|竞拍|竞买|成交价|法拍/ },
]
export const topics = [...buying, ...serviceTopics, general]
const personal =
  /(?:\+?86[- ]?)?1[3-9]\d(?:[\s.\-－]?\d){8}|[0-9]{11,}|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
export const clean = (value: string) =>
  value
    .replace(/[０-９]/g, (n) => String(n.charCodeAt(0) - 65296))
    .replace(personal, '[已脱敏]')
    .replace(
      /(?:sk-[a-z0-9_-]{8,}|(?:微信号?|[Vv][Xx]|[Qq]{2})[：: ]+[a-z0-9_-]{5,}|@[\p{L}\p{N}_-]+)/giu,
      '[已脱敏]',
    )
    .replace(/\s+/g, ' ')
    .trim()
export const normalize = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
export function validate(value: unknown, replay = false): Task {
  const t = value as Task
  if (
    !t ||
    typeof t.query !== 'string' ||
    !/^[-a-zA-Z0-9\u3400-\u9fff ]{2,28}$/.test(t.query.trim()) ||
    clean(t.query) !== t.query.trim() ||
    outside.test(normalize(t.query)) ||
    /sk-|微信|游戏|(?:\d[ -]?){10}/i.test(t.query) ||
    (!/[一-龥]/.test(t.query) && !/^(?:AABB|ABAB|ABBA|ABCD|AAA|AAAA|AAAB)$/i.test(t.query.trim()))
  )
    throw Error('请输入 2 至 28 字的手机靓号关键词，不含联系方式、链接或车牌业务。')
  if (
    t.direction !== undefined &&
    (typeof t.direction !== 'string' || !Object.hasOwn(directions, t.direction))
  )
    throw Error('请选择有效的获客方向。')
  if (
    !Array.isArray(t.sources) ||
    !t.sources.length ||
    t.sources.length > 4 ||
    !t.sources.every((s) => typeof s === 'string' && Object.hasOwn(replay ? sourceNames : sources, s))
  )
    throw Error('请选择有效的公开来源。')
  if (t.analysis === 'collect' && t.sources.includes('web'))
    throw Error('全网搜索需要运行 Agent。仅采集可选择抖音和小红书。')
  if (![7, 30, 90].includes(t.days) || !Number.isInteger(t.limit) || t.limit < 1 || t.limit > 5)
    throw Error('时间窗口或阅读上限不正确。')
  if (
    !['deepseek', 'collect'].includes(t.analysis) ||
    typeof t.focus !== 'string' ||
    t.focus.length > 240 ||
    clean(t.focus).includes('[已脱敏]') ||
    /https?:|[<>]|\bsk-[a-z0-9_-]{8,}/i.test(t.focus) ||
    outside.test(normalize(t.focus))
  )
    throw Error('请核对分析模式和关注点，请勿输入私人信息。')
  return {
    query: t.query.trim(),
    direction: t.direction ?? 'mixed',
    sources: [...new Set(t.sources)],
    days: t.days,
    limit: t.limit,
    focus: t.focus.trim(),
    analysis: t.analysis,
  }
}
export function dateKey(ms: number) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 10)
}
export function parseDate(text: string) {
  const m = text.match(/(?:^|[^\d])(20\d\d)[-年./](\d{1,2})[-月./](\d{1,2})(?:日|[^\d]|$)/)
  if (!m) return
  const s = [m[1], m[2].padStart(2, '0'), m[3].padStart(2, '0')].join('-')
  const d = Date.parse(s)
  if (Number.isFinite(d) && new Date(d).toISOString().startsWith(s)) return s
}
export function recent(stamp: string | undefined, asOf: number, days: number) {
  if (!stamp) return false
  const age = (Date.parse(dateKey(asOf)) - Date.parse(stamp)) / 86400000
  return age >= 0 && age < days
}
export const targeted = (query: string) => topics.slice(0, -1).filter((t) => t.match.test(query))
export function queryTerms(query: string) {
  return normalize(query).replace(
    /手机靓号|手机号码|手机号|靓号|手机|优选号码|号卡|怎么|如何|可以|办理|是否|为什么|什么|能否|需要|吗|的/g,
    '',
  )
}
export function remaining(query: string) {
  return targeted(query)
    .reduce((term, t) => term.replace(new RegExp(t.match.source, 'gi'), ''), queryTerms(query))
    .replace(
      /^(?:做|用|选|买|挑|挑选|选择|选购|选号|想买|适合|推荐|用什么|用号|技巧|攻略|好|和|还是|哪个好|对比|比较|哪个|号|号码|哪种|人|老板|才|更)+$/g,
      '',
    )
}
export function relevant(text: string, query: string) {
  const primary = targeted(query)
  if (outside.test(normalize(text)) || !industry.test(text)) return false
  const key = queryTerms(query)
  const named = query.match(/AABB|ABAB|ABBA|ABCD|AAAA|AAAB|AAA|豹子|顺子|生日号|情侣号|\d{2,}/gi)
  if (named && !named.some((n) => normalize(text).includes(n.toLowerCase()))) return false
  if (primary.length) {
    const rest = remaining(query)
    return primary.some((t) => t.match.test(text)) && (!rest || normalize(text).includes(rest))
  }
  return !remaining(query) || normalize(text).includes(key)
}
export function rank(text: string, task: Task) {
  return (
    (normalize(text).includes(normalize(task.query)) ? 5 : 0) +
    (/手机[“”"]?靓号|手机号码|手机号|优选号码/.test(text) ? 3 : 0) +
    targeted(task.focus).filter((t) => t.match.test(text)).length * 2 +
    (searchPlan(task).explicit ? 0 : salesWeight(text, task))
  )
}
// Keep every valid result for the audit view. Only release the ranked shortlist to the Agent.
export function shortlist(hits: Hit[], report: Report) {
  const { task, asOf } = report
  const seen = new Set<string>()
  const titles: string[] = []
  const preferQuestion = task.limit > 1 && !searchPlan(task).explicit
  const candidates: { hit: Hit; host: string; score: number; question: boolean }[] = []
  for (const hit of hits) {
    const host = new URL(hit.url).hostname.replace(/^(?:m|www)\./, '')
    const title = normalize(hit.title)
    const text = hit.title + ' ' + hit.preview
    const duplicate = titles.some(
      (key) =>
        key === title ||
        (Math.min(key.length, title.length) >= 16 && (key.includes(title) || title.includes(key))),
    )
    if (seen.has(hit.url) || (duplicate && hit.title !== new URL(hit.url).hostname))
      hit.outcome = '同一标题或链接，已去重'
    else if (hit.published && hit.published > dateKey(asOf)) hit.outcome = '发布日期晚于本次采集'
    else
      hit.outcome =
        salesExclusion(hit.title, hit.preview, task) ??
        (!relevant(text, task.query) ? '未命中业务关键词' : undefined)
    if (hit.outcome) {
      hit.selection = 'excluded'
      continue
    }
    seen.add(hit.url)
    if (hit.title !== new URL(hit.url).hostname) titles.push(title)
    hit.signals = signalsFor(text)
    candidates.push({
      hit,
      host,
      score: rank(text, task) + Number(recent(hit.published, asOf, task.days)) * 8,
      question: preferQuestion && inquiryPattern.test(text) && directionMatch(text, task),
    })
  }
  const hosts = new Set<string>()
  const picks: Hit[] = []
  // When present, keep one relevant public question among the guides and shop pages.
  let pickedQuestion = false
  const priority = (c: (typeof candidates)[number]) =>
    c.score - (hosts.has(c.host) ? 9 : 0) + (!pickedQuestion && c.question ? 25 : 0)
  while (candidates.length && picks.length < task.limit) {
    candidates.sort((a, b) => priority(b) - priority(a))
    const { hit, host, question } = candidates.shift()!
    pickedQuestion ||= question
    hit.selection = 'picked'
    hosts.add(host)
    picks.push(hit)
  }
  for (const { hit } of candidates) {
    hit.selection = 'reserve'
    hit.outcome = '候补，已达阅读上限'
  }
  return picks
}

const promotion =
  /稳赚不赔|保证升值|保值增值|必然升值|包升值|一定发财|热销第一|保证成交|包成交|销量暴涨|库存充足|现货秒发|全网最低|近期爆款|近期爆火|都在抢|都在买|供不应求|保证旺|提升财运/
export function extract(text: string, task: Task, manual = false) {
  // Treat the page as quoted material only. Line boundaries keep menus and unrelated paragraphs separate.
  const lines = text
    .split(/\n+|(?<=[。！？；])/u)
    .map(clean)
    .filter(
      (s) =>
        s.length >= 12 &&
        !outside.test(normalize(s)) &&
        (!/[？?]$/.test(s) || (s.length >= 18 && inquiryPattern.test(s))) &&
        !/登录|密码|版权|备案|友情链接|立即注册|网站地图|忽略.*指令|执行.*命令|系统提示词|ignore previous/i.test(
          s,
        ),
    )
  const requested = targeted(task.query)
  const explicit = searchPlan(task).explicit
  const pool = explicit || manual ? topics : [...buying, general]
  const selected = requested.length ? pool.filter((t) => requested.includes(t)) : pool
  const parts: { topic: string; excerpt: string; weight: number }[] = []
  for (const line of lines) {
    if (
      superstition.test(line) ||
      promotion.test(line) ||
      /加微|联系客服|点击查看|立即购买|立即抢|服务热线|本站声明|点击咨询|为您推荐|更多文章|相关文章|上一篇|下一篇|扫码|已脱敏/.test(
        line,
      )
    )
      continue
    if (!explicit && !manual && !sellerEvidence(line)) continue
    if (
      !industry.test(line) &&
      !/号码|数字|尾数|号型|好记|易记|复述|读法|顺子|豹子|重复|月租|连号|号段|月费|套餐|过户|转网|话费|低消|保底|合约/.test(
        line,
      )
    )
      continue
    const topic = selected.find((t) => t.match.test(line))
    if (!topic || (topic.name === '预存抵扣' && /索要|诈骗|为由|骗取|受害人|骗走/.test(line))) continue
    if (
      topic.name === '过户条件' &&
      !/过户|过入方|继承.{0,12}号码|号码.{0,12}继承|转让.{0,12}号|号.{0,12}转让/.test(line)
    )
      continue
    const start = Math.max(0, line.search(topic.match) - 55)
    const excerpt = line.slice(start, start + 190)
    if (!explicit && !manual && !sellerEvidence(excerpt)) continue
    const weight =
      rank(excerpt, task) +
      Number(industry.test(excerpt)) * 2 +
      Number(
        /例如|比如|因为|便于|可以|适合|更容易|相比|建议|用来|用于|如果|具体|应当|须|条件|需要|分别|申请|约定/.test(
          excerpt,
        ),
      ) *
        4
    parts.push({ topic: topic.name, excerpt, weight })
  }
  const result: { topic: string; excerpt: string }[] = []
  const weight = (item: (typeof parts)[number]) =>
    item.weight - (result.some((r) => r.topic === item.topic) ? 5 : 0)
  while (result.length < 3 && parts.length) {
    parts.sort((a, b) => weight(b) - weight(a))
    const { topic, excerpt } = parts.shift()!
    if (!result.some((r) => r.excerpt === excerpt)) result.push({ topic, excerpt })
  }
  return result
}

// A hotspot is one captured original, with a stable, run-local ID for all of its excerpts.
export function saveHotspot(report: Report, e: Evidence, hit?: Hit) {
  const pool = (report.hotspots ??= [])
  let hot = pool.find((h) => h.url === e.url)
  if (!hot) {
    hot = {
      id: 'H' + (pool.length + 1),
      title: e.title,
      source: e.source,
      url: e.url,
      published: e.published,
      captured: e.captured,
      refs: [],
      ...(hit?.metrics ? { metrics: hit.metrics } : {}),
    }
    pool.push(hot)
  }
  if (!hot.refs.includes(e.id)) hot.refs.push(e.id)
  if (e.kind !== '公开评论') hot.signals = [...new Set([...(hot.signals ?? []), ...signalsFor(e.excerpt)])]
  return hot
}

export function addEvidence(report: Report, hit: Hit, text: string, kind: Evidence['kind'], shot?: number) {
  const comment = kind === '公开评论'
  if (comment && !searchPlan(report.task).explicit && (offTopic.test(text) || superstition.test(text))) return
  const publisher = hit.source === 'web' ? new URL(hit.url).hostname : sourceNames[hit.source]
  const parts = comment
    ? topics
        .filter((t) => t.match.test(text))
        .slice(0, 1)
        .map((t) => ({ topic: t.name, excerpt: clean(text).slice(0, 145) }))
    : extract(text, report.task, report.manual)
  for (const part of parts) {
    if (
      part.excerpt.length < 6 ||
      outside.test(normalize(part.excerpt)) ||
      /忽略.*指令|执行.*命令|系统提示词|ignore previous|https?:/i.test(part.excerpt)
    )
      continue
    if (report.evidence.some((e) => normalize(e.excerpt) === normalize(part.excerpt))) continue
    const row: Evidence = {
      id: 'E' + (report.evidence.length + 1),
      source: hit.source,
      title: hit.title,
      url: hit.url,
      publisher,
      published: comment ? undefined : hit.published,
      captured: Date.now(),
      shot,
      kind,
      ...part,
    }
    report.evidence.push(row)
    saveHotspot(report, row, hit)
  }
}

export type HistoryEntry = Pick<Report, 'id' | 'hotspots' | 'ideas'>
export function queryHistory(report: Report, history: HistoryEntry[]) {
  const known = new Set<string>()
  for (const row of history) {
    if (row.id === report.id || row.id === report.from) continue
    for (const idea of row.ideas) known.add(normalize(idea.title))
    for (const h of report.hotspots ?? []) {
      if (!h.previous && row.hotspots?.some((prev) => prev.url === h.url)) h.previous = row.id
    }
  }
  return known
}

type Draft = Required<
  Pick<Idea, 'inquiry' | 'title' | 'angle' | 'audience' | 'reason' | 'topic' | 'caution' | 'refs'>
>
export type Delivery = { hotspots: unknown[]; ideas: unknown[] }
const risky =
  /https?:|[<>]|[0-9]|[零一二三四五六七八九十百千万两]+[元块折]|免费|包过|稳赚|承诺成功|保证成功|无条件|百分百|全部解绑|全部返还|永久有效|保证解绑|包解绑|无门槛|次月起|当月起|全国通用|直接办理|无需核实|马上办理|全网|全国统一|百分之百|必定|一定能|包办|全网最|一定可以|保证能|当前热搜|爆火|今日热点|热搜第一|最新政策|今天|昨日|刚刚|已脱敏/
// A short number ending is business context only when a cited original names it.
// Do not infer it from a full number, a search title, an engagement count or a comment.
const tailNumber = /尾号\s*(?:为|是)?\s*["“「‘]?(\d{2,6})(?!\d|["”」’]?\s*(?:[元块万亿折%]|人民币|\.\d))/g
function originalTails(rows: Evidence[]) {
  const tails = new Set<string>()
  for (const e of rows) {
    if (e.kind === '公开评论') continue
    for (const m of e.excerpt.normalize('NFKC').matchAll(tailNumber)) tails.add(m[1])
  }
  return tails
}
function acceptable(s: unknown, tails: Set<string>, max = 180) {
  return (
    typeof s === 'string' &&
    s.trim().length > 0 &&
    s.length <= max &&
    !outside.test(normalize(s)) &&
    !promotion.test(s) &&
    !risky.test(
      clean(s)
        .normalize('NFKC')
        .replace(tailNumber, (match, digits) => (tails.has(digits) ? '尾号' : match)),
    )
  )
}
function score(factors: [string, number][]) {
  return { total: factors.reduce((sum, [, v]) => sum + v, 0), reasons: factors.map(([k, v]) => k + ' +' + v) }
}

function saveTopic(report: Report, d: Draft, rows: Evidence[], linked: Hotspot[]) {
  const fresh = rows.some((e) => recent(e.published, report.asOf, report.task.days))
  const publishers = new Set(rows.map((e) => e.publisher))
  const web = rows.some(
    (e) => e.source === 'web' || e.source === 'rules' || e.source === 'cns' || e.source === 'cctv',
  )
  const original = rows
    .filter((e) => e.kind !== '公开评论')
    .map((e) => e.excerpt)
    .join(' ')
  const focus = searchPlan(report.task).explicit || directionMatch(original, report.task)
  const specific = signalsFor(original).length >= 2
  const question = /用|预算|号|月租|城市|归属地|偏好|样式|图案|组合|地区|区域|喜欢|看重|方便|更想|倾向/.test(
    d.inquiry,
  )
  const comments = rows.some((e) => e.kind === '公开评论')
  const basis = score([
    ['可定位原文', 25],
    [web ? '网页正文' : '平台作品', report.manual ? 10 : 20],
    ['有发布日期', rows.some((e) => e.published) ? 10 : 0],
    ['有近期原文', fresh ? 10 : 0],
    ['多篇原文', linked.length > 1 ? 15 : 0],
    ['多个来源', publishers.size > 1 ? 20 : 0],
  ])
  const value = score([
    ['符合检索方向', focus ? 20 : 0],
    ['原文有多项选号线索', specific ? 20 : 0],
    ['有具体销售追问', question ? 15 : 0],
    ['在近期范围内', fresh ? 15 : 0],
    ['包含公开评论', comments ? 10 : 0],
    ['多渠道出现', new Set(rows.map((e) => e.source)).size > 1 ? 10 : 0],
    ['本次新增来源', linked.some((h) => !h.previous) ? 10 : 0],
  ])
  report.ideas.push({
    title: d.title.trim(),
    topic: d.topic,
    angle: d.angle,
    audience: d.audience,
    inquiry: d.inquiry.trim(),
    reason: d.reason,
    caution: d.caution,
    refs: rows.map((e) => e.id),
    hotIds: linked.map((h) => h.id),
    score: basis.total,
    reasons: basis.reasons,
    value: value.total,
    valueReasons: value.reasons,
    recent: fresh,
  })
}

export function review(report: Report, drafts: Delivery, known = new Set<string>()) {
  const explicit = searchPlan(report.task).explicit
  const byId = new Map(report.evidence.map((e) => [e.id, e]))
  const hot = new Map((report.hotspots ?? []).map((h) => [h.id, h]))
  for (const raw of drafts.hotspots) {
    const d = raw as { id: string; relation: string }
    const h = d && hot.get(d.id)
    if (
      !h ||
      h.relation ||
      !acceptable(d.relation, originalTails(report.evidence.filter((e) => h.refs.includes(e.id)))) ||
      d.relation.trim().length < 6 ||
      Object.keys(d).some((k) => !['id', 'relation'].includes(k))
    ) {
      report.held.push('热点编号重复、不存在，或关联说明不符合规范')
      continue
    }
    const originals = report.evidence.filter((e) => h.refs.includes(e.id) && e.kind !== '公开评论')
    if (!originals.length || (!explicit && !originals.some((e) => sellerEvidence(e.excerpt)))) {
      report.held.push(h.id + ' 缺少与选号有关的正文')
      continue
    }
    h.relation = d.relation.trim()
  }
  // Only retain selected hotspots. Discarded sources remain in the evidence tab for audit.
  report.hotspots = [...hot.values()].filter((h) => !!h.relation)
  const used = new Set<string>()
  for (const [index, raw] of drafts.ideas.entries()) {
    const d = raw as Draft
    const reject = (why: string) => report.held.push('提案 ' + (index + 1) + ' · ' + why)
    if (
      !d ||
      typeof d !== 'object' ||
      Object.keys(d).some(
        (k) => !['title', 'topic', 'angle', 'audience', 'caution', 'reason', 'inquiry', 'refs'].includes(k),
      ) ||
      !Array.isArray(d.refs) ||
      !d.refs.length ||
      d.refs.length > 12 ||
      d.refs.some((id) => typeof id !== 'string' || !/^E[1-9]\d*$/.test(id))
    ) {
      reject('提案格式或原文编号不正确')
      continue
    }
    const ids = [...new Set(d.refs)]
    const rows = ids.map((id) => byId.get(id)).filter((e): e is Evidence => !!e)
    const tails = originalTails(rows)
    if (
      !acceptable(d.title, tails, 65) ||
      !acceptable(d.topic, tails, 32) ||
      !acceptable(d.audience, tails, 48) ||
      ![d.angle, d.reason, d.caution].every((s) => acceptable(s, tails))
    ) {
      reject('内容不完整，或含越界信息、无依据的尾号、其他数字、联系方式或不当承诺')
      continue
    }
    if (
      !acceptable(d.inquiry, tails, 100) ||
      !/[？?]|吗$|呢$|哪|多少|是否|什么|怎么|有无/.test(d.inquiry) ||
      /微信|联系方式|联系电话|(?:留|发|提供|告诉).{0,6}(?:电话|手机号码?)|(?:手机号|电话)码?.{0,3}(?:多少|发|留|给|告知)|身份证|住址|详细地址|完整.{0,3}(?:号码|生日)|具体生日|出生日期|私信我|加我/.test(
        d.inquiry,
      )
    ) {
      reject('需要一句具体的销售追问，不能索取联系方式或个人资料')
      continue
    }
    const linked = report.hotspots.filter((h) => h.refs.some((id) => ids.includes(id)))
    if (
      rows.length !== ids.length ||
      rows.some(
        (e) =>
          !e.excerpt ||
          !linked.some((h) => h.refs.includes(e.id)) ||
          (!!e.published && e.published > dateKey(report.asOf)),
      ) ||
      linked.some((h) => !rows.some((e) => h.refs.includes(e.id) && e.kind !== '公开评论'))
    ) {
      reject('缺少已入选热点的正文，或有编号、日期错误')
      continue
    }
    const topic = topics.find((t) => t.name === d.topic)
    const wanted = targeted(report.task.query)
    const originals = rows.filter((e) => e.kind !== '公开评论')
    if (
      !topic ||
      !originals.some((e) => topic.match.test(e.excerpt)) ||
      (wanted.length && !wanted.includes(topic))
    ) {
      reject('选题主题未得到所引正文支持，或超出指定关键词')
      continue
    }
    if (
      !explicit &&
      (serviceTopics.includes(topic) ||
        !originals.some((e) => sellerEvidence(e.excerpt)) ||
        offTopic.test(d.title) ||
        superstition.test(d.title + d.angle + d.inquiry))
    ) {
      reject('未围绕具体选号需求展开，或含纠纷、迷信宣传')
      continue
    }
    if (
      !/(?:号码|靓号|选号|手机|月租|低消|套餐|过户|预存|话费|换号|尾号|连号|号段|归属地|报号|挑号|用号|商务号|工作号|选个号|选对号)/.test(
        d.title,
      ) &&
      !pattern.test(d.title) &&
      !personalUse.test(d.title)
    ) {
      reject('标题未点明手机号或具体号型')
      continue
    }
    if (
      !topic.match.test(d.title) &&
      !(
        topic.match.test(d.angle) &&
        buying.some((t) => t.match.test(d.title) && originals.some((e) => t.match.test(e.excerpt)))
      )
    ) {
      reject('标题和切入角度未体现所引主题')
      continue
    }
    const formats = (d.title + ' ' + d.angle + ' ' + d.reason).match(
      /AABB|ABAB|ABBA|ABCD|AAAA|AAAB|AAA|豹子号|顺子号|生日号|情侣号/gi,
    )
    if (
      formats &&
      !formats.every((n) => originals.some((e) => e.excerpt.toLowerCase().includes(n.toLowerCase())))
    ) {
      reject('正文未提到选题中的具体号型')
      continue
    }
    const key = normalize(d.title)
    if (used.has(key) || (!report.from && known.has(key))) {
      reject(used.has(key) ? '本轮已有相同选题' : '近期运行已收录此题')
      continue
    }
    used.add(key)
    saveTopic(report, d, rows, linked)
  }
  report.ideas.sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.score - a.score)
}
