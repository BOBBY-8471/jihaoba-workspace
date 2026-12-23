import { angleFor, hotSuggestions, enrichLegacy } from './editorial.ts'
import { compose, customTopic, topics } from './content.ts'
import {
  channels,
  day,
  uid,
  inactiveSource,
  isLive,
  isVideo,
  needsClip,
  lookup,
  videoModes,
} from './model.ts'
import type {
  Idea,
  Hotspot,
  Source,
  Sector,
  DB,
  Policy,
  Media,
  Platform,
  Format,
  VideoMode,
  Origin,
  Plan,
  RecordLog,
} from './model.ts'
import { advance, createJob, queueMaster, isActive, schedule, briefOf, pendingReason } from './production.ts'
import type { Order } from './production.ts'
export const lanes = channels
export const defaults = [...lanes.map((p) => '图文·' + p), ...lanes.map((p) => '视频·' + p)]
export const choices = [...defaults, '图文·朋友圈', '直播·抖音直播']
export const channelOf = (m: Media) => (isLive(m) ? '直播' : isVideo(m) ? '视频' : '图文') + '·' + m.platform
export const minutes = 60000
export const hours = 60 * minutes
export const dailyTime = (at: number, clock: string) => {
  const [h, m] = clock.split(':').map(Number)
  return new Date(at).setHours(h, m, 0, 0)
}
export const defaultPolicy = (): Policy => ({
  enabled: true,
  top: 5,
  max: 20,
  minScore: 75,
  clock: '04:30',
  hours: 8,
  channels: [...defaults],
  mode: '全 AI 视频',
  replenish: false,
  floor: 3,
  stock: 8,
  budget: 0,
  attempts: 3,
  caps: { copy: 10, image: 4, video: 2 },
  employee: true,
  maxHeld: 3,
  holdHours: 4,
  quota: 5,
  proofRequired: false,
  routines: Object.fromEntries(
    timers.filter((t) => t.key !== 'daily').map((t) => [t.key, { clock: t.clock, enabled: true }]),
  ),
})
export function validateRules(p: Policy) {
  if (
    p?.routines &&
    Object.entries(p.routines).some(
      ([id, v]) =>
        !timers.some((t) => t.key === id && id !== 'daily') ||
        !v ||
        typeof v.enabled !== 'boolean' ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.clock),
    )
  )
    throw Error('请为每项定时计划选择有效的执行时间')
  if (p?.proofRequired !== undefined && typeof p.proofRequired !== 'boolean')
    throw Error('请检查登记凭证规则')
  const int = (n: number, min: number, max: number) => Number.isInteger(n) && min <= n && n <= max
  if (
    !p ||
    ![p.enabled, p.replenish, p.employee].every((v) => typeof v === 'boolean') ||
    !int(p.max, 1, 100) ||
    !int(p.top, 1, p.max) ||
    !int(p.minScore, 0, 100)
  )
    throw Error('每日名额应在 1 至自动上限之间，最低分 0 至 100')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.clock) || !int(p.hours, 1, 72))
    throw Error('请填写有效的开始时间和 1 至 72 小时生产期限')
  if (
    !Array.isArray(p.channels) ||
    !p.channels.length ||
    new Set(p.channels).size !== p.channels.length ||
    !p.channels.every((c) => choices.includes(c) && !c.startsWith('直播')) ||
    !videoModes.includes(p.mode)
  )
    throw Error('至少选择一种平台和内容形式')
  if (!p.caps || ![p.caps.copy, p.caps.image, p.caps.video].every((x) => int(x, 1, 50)))
    throw Error('每类并发数应为 1 至 50')
  if (!int(p.floor, 0, 999) || !int(p.stock, 1, 1000) || p.stock <= p.floor)
    throw Error('补货目标应大于库存预警值')
  if (!int(p.attempts, 0, 8) || !int(p.budget, 0, 999999))
    throw Error('模拟预算为 0 至 999999 的整数，重试次数为 0 至 8')
  if (!int(p.maxHeld, 1, 50) || !int(p.holdHours, 1, 72) || !int(p.quota, 1, 200))
    throw Error('在手上限 1 至 50，提醒时限 1 至 72 小时，个人日目标 1 至 200')
}
export function logEvent(
  db: DB,
  sector: Sector,
  at: number,
  what: string,
  detail: string,
  opts: Partial<RecordLog> = {},
) {
  const event: RecordLog = { id: uid(), at, sector, what, detail, by: '调度中心', ...opts }
  db.plan!.logs.unshift(event)
  return event
}
export function savePolicy(db: DB, sector: Sector, p: Policy, now = Date.now()) {
  validateRules(p)
  db.plan!.rules[sector] = structuredClone(p)
  db.plan!.lastCheck = 0
  logEvent(
    db,
    sector,
    now,
    '更新调度规则',
    p.enabled
      ? p.clock + ' · 每天优选 ' + p.top + ' 个选题 · ' + p.channels.length + ' 个渠道版本'
      : '已停止自动创建任务，保留现有排期',
    { by: '运营负责人' },
  )
}
export const normalized = (s: string) => s.toLowerCase().replace(/[\s，。？！、,.?!·“”《》]/g, '')
export function addIdea(
  db: DB,
  sector: Sector,
  title: string,
  opts: {
    refs?: string[]
    hotIds?: string[]
    origin?: string
    author?: string
    score?: number
    index?: number
    reasons?: string[]
    points?: string[]
  } = {},
  now = Date.now(),
) {
  title = title.trim()
  if (!normalized(title) || title.length > 80) throw Error('请输入有效选题，最多 80 个字')
  const list = db.plan!.ideas
  if (list.some((i) => i.sector === sector && normalized(title) === normalized(i.title)))
    throw Error('选题池已有相同主题，请直接复用')
  const refs = opts.refs || []
  const points = opts.points?.map((s) => s.trim()).filter(Boolean)
  if (points && (points.length > 3 || points.some((v) => v.length > 85)))
    throw Error('最多填写三个要点，每条不超过 85 字')
  if (!refs.every((id) => db.sources.some((s) => s.sector === sector && s.id === id)))
    throw Error('引用资料不属于此业务线')
  if (opts.score !== undefined && (!Number.isInteger(opts.score) || opts.score < 0 || opts.score > 100))
    throw Error('评分范围 0 至 100')
  const idea: Idea = {
    id: uid(),
    points: points?.length ? points : undefined,
    sector,
    title,
    origin: opts.origin || '自主选题',
    created: now,
    refs,
    hotIds: opts.hotIds,
    author: opts.author,
    score: opts.score,
    reasons: opts.reasons || [],
    index: opts.index,
  }
  list.push(idea)
  return idea
}
export function importPreview(db: DB, sector: Sector, raw: string) {
  const known = new Set(db.plan!.ideas.filter((i) => i.sector === sector).map((i) => normalized(i.title)))
  const list: { title: string; points: string[]; score?: number }[] = [],
    mistakes: string[] = []
  let duplicates = 0
  const lines = raw.split(/\r?\n/)
  for (const [i, line] of lines.entries()) {
    if (!line.trim()) continue
    const [title, value = '', ...rest] = line.split('\t').map((c) => c.trim())
    if (
      i === 0 &&
      ['标题', '选题', '选题标题'].includes(title) &&
      ['评分', '分数', '选题评分'].includes(value)
    )
      continue
    if (
      !normalized(title) ||
      title.length > 80 ||
      rest.length > 3 ||
      rest.some((s) => s.length > 85) ||
      (value && !/^(?:[0-9]{1,2}|100)$/.test(value))
    ) {
      mistakes.push('第 ' + (i + 1) + ' 行格式有误')
      continue
    }
    if (known.has(normalized(title))) {
      duplicates++
      continue
    }
    known.add(normalized(title))
    list.push({ title, score: value === '' ? undefined : Number(value), points: rest.filter(Boolean) })
  }
  if (list.length > 500) mistakes.push('每批最多导入 500 个新选题')
  return { list, duplicates, mistakes }
}
export function importIdeas(db: DB, sector: Sector, raw: string, now = Date.now()) {
  const { list, duplicates, mistakes } = importPreview(db, sector, raw)
  if (mistakes.length) throw Error(mistakes[0])
  if (!list.length) throw Error('没有可新增的选题')
  for (const [index, item] of list.entries())
    addIdea(
      db,
      sector,
      item.title,
      { score: item.score, points: item.points, author: '运营负责人', origin: '批量导入' },
      now - index,
    )
  logEvent(db, sector, now, '批量导入选题', '新增 ' + list.length + ' 个 · 跳过重复 ' + duplicates + ' 个', {
    by: '运营负责人',
  })
  return list.length
}
export function editScore(db: DB, id: string, score?: number) {
  const i = lookup(db.plan!.ideas, id)
  if (score != null && (!Number.isInteger(score) || score < 0 || score > 100))
    throw Error('请填写 0–100 的整数')
  i.score = score
  i.manualScore = true
  i.reasons = score == null ? [] : ['运营负责人调整评分']
}
function capture(s: Source, now: number): Hotspot {
  const name = s.name.replace(/^(常见问题|客户常问|历史案例|同行选题)\s*·\s*/, '').trim()
  return {
    id: uid(),
    sector: s.sector,
    sourceId: s.id,
    kind: s.kind,
    title: name || s.name,
    original: s.note,
    sourceName: s.name,
    sourceTime: s.time,
    created: now,
    verified: s.verified,
    url: s.url,
  }
}
function migrateEditorial(db: DB) {
  const p = db.plan!
  p.hotspots = []
  for (const i of p.ideas) {
    if (!i.collected) continue
    for (const id of i.refs) {
      const s = db.sources.find((s) => s.id === id && s.sector === i.sector && s.kind !== '企业商品')
      if (!s) continue
      let h = p.hotspots.find((h) => h.sourceId === id)
      if (!h) {
        h = { ...capture(s, i.created), recovered: true }
        p.hotspots.push(h)
      }
      ;(i.hotIds ??= []).push(h.id)
      const key = s.kind === '外部参考' ? 'hot' : s.kind === '客户常问' ? 'voice' : 'rival'
      const run = p.logs.find(
        (e) => e.sector === i.sector && e.at === i.created && e.key?.startsWith(key + '-'),
      )
      if (run) {
        ;(run.hotIds ??= []).push(h.id)
        ;(run.sourceIds ??= []).push(s.id)
        ;(run.ideaIds ??= []).push(i.id)
      }
    }
  }
  for (const b of db.briefs) enrichLegacy(b)
}
export function deriveIdea(
  db: DB,
  sector: Sector,
  hotIds: string[],
  title: string,
  points: string[] = [],
  now = Date.now(),
) {
  const selected = db.plan!.hotspots!.filter((h) => h.sector === sector && hotIds.includes(h.id))
  if (!selected.length || selected.length !== hotIds.length) throw Error('请在本业务线选择热点')
  const refs = [...new Set(selected.map((h) => h.sourceId))]
  const i = addIdea(
    db,
    sector,
    title,
    {
      refs,
      hotIds,
      points,
      origin: selected.length > 1 ? '多条热点' : selected[0].kind,
      author: '市场情报 Agent',
    },
    now,
  )
  i.collected = true
  logEvent(db, sector, now, '根据热点生成选题', selected.length + ' 条热点 · ' + i.title, {
    bot: 5,
    by: '市场情报 Agent',
    sourceIds: refs,
    hotIds,
    ideaIds: [i.id],
  })
  return i
}
type Trace = Pick<RecordLog, 'sourceIds' | 'hotIds' | 'ideaIds' | 'scores' | 'briefIds'>
function collect(
  db: DB,
  sector: Sector,
  kind: '外部参考' | '历史案例' | '客户常问',
  now: number,
  trace: Trace,
) {
  const plan = db.plan!
  const rows = db.sources.filter(
    (s) => s.sector === sector && s.kind === kind && (s.verified || kind === '外部参考'),
  )
  trace.sourceIds = rows.map((s) => s.id)
  trace.hotIds = []
  trace.ideaIds = []
  let merged = 0
  for (const s of rows) {
    if (
      plan.hotspots!.some(
        (h) => h.sourceId === s.id && h.original === s.note && h.sourceName === s.name && h.url === s.url,
      )
    )
      continue
    const h = capture(s, now)
    plan.hotspots!.unshift(h)
    trace.hotIds.push(h.id)
    const title = hotSuggestions(h)[0]
    let i = plan.ideas.find((i) => i.sector === sector && normalized(i.title) === normalized(title))
    if (i) {
      ;(i.hotIds ??= []).push(h.id)
      if (!i.refs.includes(s.id)) i.refs.push(s.id)
      merged++
    } else {
      i = addIdea(db, sector, title, { origin: kind, refs: [s.id], hotIds: [h.id] }, now)
      i.collected = true
    }
    trace.ideaIds.push(i.id)
  }
  return (
    '核对 ' +
    rows.length +
    ' 条 · 已有 ' +
    (rows.length - trace.hotIds.length) +
    ' 条 · 新增热点 ' +
    trace.hotIds.length +
    ' 条 · 新增选题 ' +
    (trace.ideaIds.length - merged) +
    ' 个' +
    (merged ? ' · 关联已有选题 ' + merged + ' 个' : '')
  )
}
function scoreNew(db: DB, sector: Sector, trace: Trace) {
  trace.scores = []
  trace.ideaIds = []
  const media = new Map(db.media.map((m) => [m.id, m]))
  for (const i of db.plan!.ideas.filter(
    (i) => i.sector === sector && i.collected && !i.archived && !i.manualScore && i.score === undefined,
  )) {
    const matching = db.tasks.filter(
      (t) =>
        t.feedback && t.sector === sector && media.get(t.mid)?.sourceIds.some((id) => i.refs.includes(id)),
    )
    const valid = matching.reduce((n, t) => n + t.feedback!.valid, 0)
    const known = i.refs.some((id) => db.sources.find((s) => s.id === id)?.verified)
    const demand = i.origin === '客户常问' ? 24 : 15
    const relevance = known ? 20 : 10
    const history = Math.min(10, Math.round(valid / Math.max(1, matching.length)))
    i.score = demand + 18 + relevance + 12 + history + 8
    i.reasons = [
      '需求 ' + demand + '/25',
      '转化倾向 18/20',
      '资料匹配 ' + relevance + '/20',
      '时效 12/15',
      '关联反馈 ' + history + '/10',
      '差异化 8/10',
    ]
    trace.ideaIds.push(i.id)
    trace.scores.push({ id: i.id, score: i.score, reasons: [...i.reasons] })
  }
  return trace.ideaIds.length
}
export function ranked(db: DB, sector: Sector, min = 0) {
  return db
    .plan!.ideas.filter((i) => i.sector === sector && !i.archived && i.score != null && i.score >= min)
    .sort((a, b) => b.score! - a.score! || b.created - a.created || a.title.localeCompare(b.title))
}
export function ideaTopic(db: DB, i: Idea) {
  const src = i.refs
    .map((id) => db.sources.find((s) => s.id === id))
    .find((s) => s?.verified && s.kind !== '外部参考')
  const org = topics[i.sector].find((t) => t.title === i.title)
  const topic = org || customTopic(i.sector, i.title, src?.kind === '历史案例' ? undefined : src)
  if (!org && i.hotIds?.length && !i.points?.length) {
    const examples = topics[i.sector]
    const key =
      i.sector === 'mobile'
        ? /预算|每月|套餐|账单|费用|月费/.test(i.title)
          ? 2
          : /三连|口头|重复|数错/.test(i.title)
            ? 12
            : /记|听|尾号|排列|复述/.test(i.title)
              ? 5
              : /城市|归属地|异地/.test(i.title)
                ? 18
                : 0
        : /范围|核对|信息|地区/.test(i.title)
          ? 6
          : /顺子|对称|记|读/.test(i.title)
            ? 1
            : /清单|顺序/.test(i.title)
              ? 9
              : 0
    if (i.sector === 'mobile' && /城市|归属地|异地/.test(i.title))
      return {
        ...topic,
        points: [
          '核对套餐内流量和语音的使用范围，以及超出用量后的计费方式。',
          '分别了解两地常用地点的网络覆盖，重要工作号码可先实地试用。',
          '确认能否在常驻地补卡或变更套餐，了解办理入口和所需材料。',
        ],
      }
    return { ...topic, points: examples[key].points }
  }
  if (!i.points?.length) return topic
  return { ...topic, points: [...new Set([...i.points, ...topic.points])].slice(0, 3) }
}
export function latestBrief(db: DB, ideaId: string) {
  return db.briefs.filter((b) => b.ideaId === ideaId).sort((a, b) => b.created - a.created)[0]
}
export interface Request extends Order {
  ideaId?: string
  briefId?: string
  channels: string[]
  mode?: VideoMode
  member?: string
  liveAt?: number
  duration?: number
  room?: string
  product?: string
  newVersion?: boolean
  request?: string
  expectedVersion?: number
}
export function planContent(db: DB, sector: Sector, req: Request, now = Date.now()) {
  const plan = db.plan!,
    policy = plan.rules[sector]
  const person = req.member ? lookup(db.members, req.member) : undefined
  if (
    person &&
    (!person.active ||
      !person.sectors.includes(sector) ||
      !policy.employee ||
      person.role === '销售顾问' ||
      (person.role === '合作主播' && req.channels.some((c) => !c.startsWith('直播'))))
  )
    throw Error('当前成员未获自主创作权限')
  const author = person?.name || req.author || '运营负责人'
  const start = req.start ?? now,
    due = req.due ?? start + policy.hours * hours
  const origin: Origin = person ? '自主创作' : req.origin || '人工排期'
  const order: Order = {
    author,
    member: person?.id,
    origin,
    start,
    due,
    priority: person ? 2 : req.priority || 2,
  }
  if (!Number.isFinite(start) || !Number.isFinite(due) || due <= start || due <= now)
    throw Error('请检查计划开始时间与截止时间')
  if (req.channels.some((c) => !choices.includes(c)) || new Set(req.channels).size !== req.channels.length)
    throw Error('平台与形式不匹配')
  const mode = req.mode || policy.mode
  if (!videoModes.includes(mode)) throw Error('视频方式无效')
  let b = req.briefId ? lookup(db.briefs, req.briefId) : undefined
  const idea = req.ideaId
    ? lookup(plan.ideas, req.ideaId)
    : b?.ideaId
      ? lookup(plan.ideas, b.ideaId)
      : undefined
  if (
    (b && b.sector !== sector) ||
    (idea && idea.sector !== sector) ||
    (!idea && !b) ||
    (b && req.ideaId && b.ideaId !== req.ideaId)
  )
    throw Error('请在当前业务线选择选题或母稿')
  if (idea?.archived && !b) throw Error('选题已归档')
  if (!b && idea) b = latestBrief(db, idea.id)
  if (inactiveSource(db, b?.sourceIds || idea?.refs || []))
    throw Error('该主题关联的商品已下架，请选择其他主题')
  if (!b && idea) {
    const t = ideaTopic(db, idea)
    b = {
      id: uid(),
      topic: idea.title,
      ideaId: idea.id,
      sector,
      created: now,
      points: [...t.points],
      sourceIds: [...idea.refs],
      audience: angleFor(sector, idea.title).audience,
      purpose: '帮助客户比较方案，获得有效咨询',
      origin,
      author,
      version: 1,
    }
    db.briefs.unshift(b)
  }
  if (!b) throw Error('缺少母稿')
  if (req.expectedVersion && (b.version || 1) !== req.expectedVersion)
    throw Error('母稿版本已更新，请重新选择分发内容')
  if (!req.channels.length) {
    if (db.jobs.some((j) => j.kind === 'master' && j.mid === b.id && isActive(j)))
      throw Error('该选题已进入策划排期')
    b.manualOnly = true
    b.request = req.request?.trim()
  } else if (!person && origin === '人工排期') b.manualOnly = false
  const initial = idea
    ? ideaTopic(db, idea)
    : topics[sector].find((t) => t.title === b!.topic) || customTopic(sector, b.topic)
  const subject = { ...initial, title: b.topic, points: [...b.points, ...initial.points].slice(0, 3) }
  const existing = db.media.filter((m) => m.batch === b.id)
  const master = queueMaster(db, b, now, order)
  if (master && master.schedule!.start >= due) throw Error('母稿开始时间晚于此任务截止，请调整排期')
  if (!req.channels.length && !master) throw Error('母稿已完成，可直接选择渠道继续创作')
  const selected = req.channels.filter(
    (c) =>
      req.newVersion ||
      !existing.some(
        (m) =>
          channelOf(m) === c &&
          (m.masterVersion || 1) === (b.version || 1) &&
          m.status !== 'draft' &&
          !isLive(m),
      ),
  )
  if (!selected.length && req.channels.length)
    throw Error('所选版本已在生产或已有成果，请复用现有版本或选择另做一版')
  const media: Media[] = []
  for (const c of selected) {
    const [type, name] = c.split('·'),
      p = name as Platform
    const format: Format =
      type === '直播'
        ? '直播提纲'
        : type === '视频'
          ? p === '抖音'
            ? '口播脚本'
            : '视频分镜'
          : p === '闲鱼'
            ? '商品图文'
            : p === '朋友圈'
              ? '营销海报'
              : '图文笔记'
    const prev = existing.filter((m) => channelOf(m) === c).sort((x, y) => y.version - x.version)[0]
    const m = compose(sector, subject, p, format, [...b.sourceIds], b.id, 0, now)
    m.masterVersion = b.version || 1
    // Reserve the channel slots early. The platform can only prepare a plan after its parent finishes.
    if (type === '图文' && p !== '朋友圈') {
      const tail =
        p === '闲鱼'
          ? sector === 'mobile'
            ? '核实归属地、套餐和期限后再做决定。'
            : '以当地官方选号流程和可选范围为准。'
          : p === '抖音'
            ? '哪一点最影响你的选择？'
            : p === '视频号'
              ? '结合自己的使用场景，再对比这三点。'
              : '保存这份清单，下次选择时逐项核对。'
      m.slides.push('04  /  ' + tail)
    }
    if (prev) {
      m.group = prev.group
      m.version = prev.version + 1
      m.reused = prev.id
    }
    if (m.video) m.video.mode = mode
    if (m.live) {
      const when = req.liveAt ?? start + 2 * hours
      const len = req.duration ?? 90
      if (
        !Number.isFinite(when) ||
        when <= now ||
        when <= start ||
        when <= (master?.schedule?.start ?? start) ||
        !Number.isInteger(len) ||
        len < 5 ||
        len > 720
      )
        throw Error('开播须晚于计划开始，时长为 5 至 720 分钟')
      const room =
        req.room || db.accounts.find((a) => a.sector === sector && a.platform === '抖音直播' && a.active)?.id
      if (
        !room ||
        !db.accounts.some(
          (a) => a.id === room && a.sector === sector && a.active && a.platform === '抖音直播',
        )
      )
        throw Error('请启用本业务线的直播账号')
      const sameRoom = new Set(
        db.tasks
          .filter((t) => t.sector === sector && t.account === room && t.status !== 'published')
          .map((t) => t.mid),
      )
      if (
        db.media.some(
          (v) =>
            v.live &&
            (v.live.room === room || sameRoom.has(v.id)) &&
            v.status !== 'draft' &&
            v.live.start < when + len * minutes &&
            v.live.end > when,
        )
      )
        throw Error('该直播间与已有场次冲突')
      m.live = {
        ...m.live,
        start: when,
        end: when + len * minutes,
        product: req.product?.trim() || m.live.product,
        room,
      }
    }
    db.media.unshift(m)
    createJob(db, m, 'create', now, 1150, {
      ...order,
      due: m.live ? Math.min(due, m.live.start) : due,
      parent: master?.id,
    })
    media.push(m)
  }
  logEvent(
    db,
    sector,
    now,
    origin,
    b.topic + ' · ' + (media.length ? media.length + ' 份渠道内容' : '仅制作母稿'),
    { by: author, briefIds: [b.id] },
  )
  return { brief: b, master, media }
}
export function inventory(db: DB, sector: Sector) {
  const open = new Map(
    db.tasks.filter((t) => t.sector === sector && t.status === 'open' && !t.issue).map((t) => [t.mid, t]),
  )
  const counts = new Map(choices.map((c) => [c, { stock: 0, wip: 0, shoot: 0 }]))
  for (const m of db.media) {
    if (m.sector !== sector || isLive(m) || inactiveSource(db, m.sourceIds)) continue
    const row = counts.get(channelOf(m))
    if (!row) continue
    if (open.has(m.id)) {
      if (needsClip(m)) row.shoot++
      else row.stock++
    }
    if (m.status === 'producing') row.wip++
  }
  return counts
}

export function todayBatches(db: DB, sector: Sector, at = Date.now()) {
  const ids = new Set(
    db
      .plan!.logs.filter(
        (e) =>
          e.sector === sector &&
          e.at >= day(at) &&
          e.at < day(at, 1) &&
          (e.what === '每日计划' || e.what === '库存补充'),
      )
      .flatMap((e) => e.briefIds || []),
  )
  return db.briefs.filter((b) => ids.has(b.id) && b.sector === sector)
}
export function setProductState(db: DB, id: string, offShelf: boolean, now = Date.now()) {
  const s = lookup(db.sources, id)
  if (s.kind !== '企业商品') throw Error('仅企业商品可以上下架')
  if (!!s.offShelf === offShelf) throw Error('商品状态已更新，请重新打开')
  s.offShelf = offShelf
  s.time = now
  const affected = new Set(
    db.media.filter((m) => m.sector === s.sector && m.sourceIds.includes(id)).map((m) => m.id),
  )
  const tasks = db.tasks.filter((t) => affected.has(t.mid) && !t.published)
  const action = offShelf ? '商品下架' : '商品恢复使用'
  for (const t of tasks) t.log.push({ at: now, what: action, by: '运营负责人', detail: s.name })
  logEvent(db, s.sector, now, action, s.name + ' · 关联 ' + tasks.length + ' 项未完成记录', {
    by: '运营负责人',
  })
  advance(db, now)
}
export function dailySelection(db: DB, sector: Sector, now = Date.now()) {
  const p = db.plan!.rules[sector],
    batches = todayBatches(db, sector, now)
  const today = new Set(batches.map((b) => b.ideaId))
  const already = new Map(db.briefs.filter((b) => b.sector === sector && b.ideaId).map((b) => [b.ideaId, b]))
  const versions = new Set(
    db.media.filter((m) => m.sector === sector && m.status !== 'draft').map((m) => m.batch + channelOf(m)),
  )
  return ranked(db, sector, p.minScore).filter((i) => {
    if (today.has(i.id) || inactiveSource(db, i.refs)) return false
    const b = already.get(i.id)
    if (b?.manualOnly) return false
    return !b || p.channels.some((c) => !versions.has(b.id + c))
  })
}
export function fill(db: DB, sector: Sector, origin: '每日计划' | '库存补充', now = Date.now()) {
  const p = db.plan!.rules[sector]
  const batches = todayBatches(db, sector, now)
  const quota =
    origin === '每日计划'
      ? p.top -
        batches.filter((b) =>
          db.plan!.logs.some((e) => e.at >= day(now) && e.what === '每日计划' && e.briefIds?.includes(b.id)),
        ).length
      : p.max
  const limit = Math.max(0, Math.min(p.max - batches.length, quota))
  if (!limit) return []
  const tally = inventory(db, sector)
  const targets = new Map(
    p.channels.map((c) => {
      const v = tally.get(c)!
      const stock = v.stock + v.shoot + v.wip
      return [c, origin === '每日计划' ? limit : stock < p.floor ? p.stock - stock : 0]
    }),
  )
  if (![...targets.values()].some((v) => v > 0)) return []
  const ids: string[] = []
  for (const idea of dailySelection(db, sector, now)) {
    if (ids.length >= limit) break
    const b = latestBrief(db, idea.id)
    const channels = p.channels.filter(
      (c) =>
        targets.get(c)! > 0 &&
        (!b || !db.media.some((m) => m.batch === b.id && channelOf(m) === c && m.status !== 'draft')),
    )
    if (!channels.length) continue
    const prior = b && db.jobs.find((j) => j.kind === 'master' && j.mid === b.id && isActive(j))
    if (prior && prior.schedule!.start > now) continue
    const row = planContent(
      db,
      sector,
      { ideaId: idea.id, origin, author: '自动调度', channels, priority: origin === '每日计划' ? 2 : 1 },
      now,
    )
    for (const key of channels) targets.set(key, targets.get(key)! - 1)
    ids.push(row.brief.id)
  }
  return ids
}
export const timers = [
  { key: 'sync', clock: '00:00', label: '核对企业资料', bot: 5 },
  { key: 'hot', clock: '01:00', label: '整理热点线索', bot: 5 },
  { key: 'rival', clock: '02:00', label: '整理参考案例', bot: 5 },
  { key: 'voice', clock: '03:00', label: '提取客户常问', bot: 5 },
  { key: 'score', clock: '04:00', label: '选题去重与评分', bot: 5 },
  { key: 'daily', clock: '04:30', label: '入选母稿与平台分发', bot: 2 },
  { key: 'shelf', clock: '08:30', label: '成品库存检查', bot: 13 },
  { key: 'notice', clock: '09:00', label: '发布素材提醒', bot: 13 },
  { key: 'restock', clock: '12:00', label: '库存补充检查', bot: 13 },
  { key: 'evening', clock: '17:00', label: '晚间发布提醒', bot: 13 },
  { key: 'report', clock: '23:00', label: '经营复盘', bot: 7 },
]
export function scheduleFor(db: DB, sector: Sector, now: number) {
  const policy = db.plan!.rules[sector]
  return timers
    .map((t) => {
      const config = policy.routines?.[t.key]
      const enabled = policy.enabled && (t.key === 'daily' || config?.enabled !== false)
      const clock = t.key === 'daily' ? policy.clock : config?.clock || t.clock
      const at = dailyTime(now, clock)
      const key = t.key + '-' + day(now)
      const event = db.plan!.logs.find((r) => r.sector === sector && r.key === key)
      return { ...t, clock, enabled, at: event?.scheduledAt ?? at, keyId: key, event }
    })
    .sort((a, b) => a.at - b.at)
}
function dueEvents(db: DB, sector: Sector, now: number) {
  const policy = db.plan!.rules[sector]
  const events = scheduleFor(db, sector, now)
  if (!policy.enabled) return false
  let changed = false
  for (const t of events) {
    if (!t.enabled || t.at > now || t.event || db.paused.includes(sector + t.bot)) continue
    let detail = ''
    const trace: Trace = {}
    const tasks = db.tasks.filter((t) => t.sector === sector)
    const open = tasks.filter(
      (t) => t.status === 'open' && !t.issue && !inactiveSource(db, lookup(db.media, t.mid).sourceIds),
    )
    const ready = tasks.filter((t) => t.status === 'posting')
    switch (t.key) {
      case 'sync':
        trace.sourceIds = db.sources.filter((s) => s.sector === sector && s.verified).map((s) => s.id)
        detail = '已核实资料 ' + trace.sourceIds.length + ' 条'
        break
      case 'hot':
      case 'rival':
      case 'voice':
        detail = collect(
          db,
          sector,
          t.key === 'hot' ? '外部参考' : t.key === 'voice' ? '客户常问' : '历史案例',
          now,
          trace,
        )
        break
      case 'score':
        detail = '本地规则评估 ' + scoreNew(db, sector, trace) + ' 个选题，保留人工评分'
        break
      case 'daily': {
        const ids = fill(db, sector, '每日计划', now)
        trace.briefIds = ids
        detail =
          ids.length +
          ' 个选题已安排 · 每套最多 ' +
          policy.channels.length +
          ' 份' +
          (ids.length < policy.top ? ' · 已排除重复或低分选题' : '')
        break
      }
      case 'notice':
      case 'shelf':
        detail = '可领取 ' + open.length + ' 项（含拍摄与直播）'
        break
      case 'restock':
        detail = policy.replenish ? '本轮已检查，按缺口补充' : '库存补充未启用'
        break
      case 'evening':
        detail = '待发布 ' + ready.length + ' 条'
        break
      case 'report': {
        const posts = tasks.filter((t) => t.published && t.published >= day(now))
        detail =
          '登记 ' +
          posts.length +
          ' 项，已反馈 ' +
          posts.filter((t) => t.feedback).length +
          ' 项，有效咨询 ' +
          posts.reduce((a, t) => a + (t.feedback?.valid || 0), 0) +
          ' 条'
      }
    }
    logEvent(db, sector, now, t.label, detail, { key: t.keyId, bot: t.bot, scheduledAt: t.at, ...trace })
    db.runs.unshift({ id: uid(), sector, bot: t.bot, action: t.label, result: detail, media: [], time: now })
    changed = true
  }
  if (
    policy.replenish &&
    events.some((t) => t.key === 'daily' && t.at <= now) &&
    !db.paused.includes(sector + 2) &&
    !db.paused.includes(sector + 13) &&
    fill(db, sector, '库存补充', now).length
  )
    changed = true
  return changed
}
export function refreshIntel(db: DB, sector: Sector, now = Date.now()) {
  if (db.paused.includes(sector + 5)) throw Error('市场情报 Agent 已暂停，请在数字员工中恢复')
  let count = 0
  for (const kind of ['外部参考', '历史案例', '客户常问'] as const) {
    const trace: Trace = {}
    const detail = collect(db, sector, kind, now, trace)
    count += trace.hotIds!.length
    logEvent(db, sector, now, '整理' + kind, detail, { bot: 5, by: '市场情报 Agent', ...trace })
  }
  const trace: Trace = {}
  const n = scoreNew(db, sector, trace)
  logEvent(db, sector, now, '选题去重与评分', '本地规则评估 ' + n + ' 个选题，保留人工评分', {
    bot: 5,
    by: '市场情报 Agent',
    ...trace,
  })
  return count
}
export function ensurePlan(db: DB, now = Date.now(), fresh = false) {
  if (db.plan) {
    if (!db.plan.hotspots) migrateEditorial(db)
    return db.plan
  }
  const plan: Plan = {
    ideas: [],
    hotspots: [],
    rules: { mobile: defaultPolicy(), plate: defaultPolicy() },
    logs: [],
    lastCheck: 0,
  }
  db.plan = plan
  for (const b of db.briefs) {
    b.readyAt ??= b.created
    enrichLegacy(b)
  }
  for (const j of db.jobs) {
    if (!j.schedule) j.schedule = schedule(j.created)
  }
  for (const sector of ['mobile', 'plate'] as const) {
    const src = db.sources.filter((s) => s.sector === sector && s.verified)
    const sourceIds = src.slice(0, 1).map((s) => s.id)
    plan.rules[sector].enabled = fresh
    const all = topics[sector].map((t) => t.title)
    const scores = [
      97, 95, 93, 91, 90, 87, 84, 82, 80, 78, 88, 86, 83, 81, 79, 77, 98, 94, 92, 89, 85, 76, 75, 74, 69,
    ]
    all.forEach((title, k) => {
      const score = scores[k]
      const origin = ['客户常问', '运营选题', '历史案例', '行业话题'][k % 4]
      addIdea(
        db,
        sector,
        title,
        {
          index: k,
          origin,
          refs: sourceIds,
          score,
          reasons: score
            ? [
                '示例评分 · ' + origin,
                sector === 'mobile' ? '围绕月度预算、号码记忆和客户常问' : '围绕新车选号与组合偏好',
              ]
            : [],
        },
        now - (k + 1) * minutes,
      )
    })
    if (!fresh)
      logEvent(db, sector, now, '旧工作区已迁移', '为保留原有内容，自动生产默认关闭，可在调度规则中启用。')
  }
  return plan
}
function holdChecks(db: DB, now: number) {
  let changed = false
  const media = new Map(db.media.map((m) => [m.id, m]))
  for (const t of db.tasks) {
    if (!t.claimed || t.issue || !['reviewing', 'posting'].includes(t.status)) continue
    const p = db.plan!.rules[t.sector]
    const deadline = t.claimed + p.holdHours * hours
    if (now < deadline) continue
    if (t.warned) continue
    const m = media.get(t.mid)!
    if (t.status === 'reviewing' && !t.protectedAt && !m.history?.length && !m.video?.file) {
      t.status = 'open'
      delete t.owner
      delete t.claimed
      delete t.warned
      m.status = 'ready'
      m.updated = now
      t.log.push({ at: now, by: '调度中心', what: '未开始核对，超时放回专区' })
    } else {
      t.warned = now
      t.log.push({ at: now, by: '调度中心', what: '待确认进度，已保留领取人' })
    }
    changed = true
  }
  return changed
}
export function needsHeartbeat(db: DB, now = Date.now()) {
  return (
    !db.plan ||
    Math.floor(db.plan.lastCheck / minutes) !== Math.floor(now / minutes) ||
    db.jobs.some(
      (j) =>
        isActive(j) &&
        !j.paused &&
        (j.schedule?.running
          ? j.updated + j.interval <= now
          : j.schedule?.retry
            ? j.schedule.retry <= now
            : !pendingReason(db, j, now)),
    )
  )
}
export function heartbeat(db: DB, now = Date.now(), force = false) {
  const p = ensurePlan(db, now)
  let changed = false
  if (force || Math.floor(p.lastCheck / minutes) !== Math.floor(now / minutes)) {
    p.lastCheck = now
    for (const sector of ['mobile', 'plate'] as const) dueEvents(db, sector, now)
    holdChecks(db, now)
    changed = true
  }
  return advance(db, now) || changed
}
export function samplePlan(db: DB, now: number) {
  ensurePlan(db, now, true)
  heartbeat(db, now, true)
}
// Existing works retain their metadata when reopened. A manual draft joins the same queue.
export function scheduleDraft(db: DB, m: Media, now: number, order: Order = {}) {
  let b = db.briefs.find((b) => b.id === m.batch)
  if (!b) {
    b = briefOf(m)
    db.briefs.unshift(b)
  }
  if (inactiveSource(db, m.sourceIds)) throw Error('素材关联商品已下架，请先确认商品状态')
  if (b.sector !== m.sector) throw Error('母稿与素材的业务线不一致')
  const parent = queueMaster(db, b, now, order)
  createJob(db, m, 'create', now, 1150, { ...order, parent: parent?.id })
}
