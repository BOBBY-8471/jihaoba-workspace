import { writeArticle } from './editorial.ts'
import {
  agents,
  strategyBot,
  isChannel,
  platformBots,
  platformProfiles,
  imageLimit,
  inactiveSource,
  countSlides,
  hasClip,
  isLive,
  isVideo,
  lookup,
  nextDue,
  uid,
} from './model.ts'
import type {
  AgentSettings,
  Brief,
  DB,
  Job,
  Media,
  Sector,
  Step,
  Task,
  Origin,
  Slot,
  Priority,
  Resource,
} from './model.ts'

export function briefOf(m: Media): Brief {
  return {
    id: m.batch,
    sector: m.sector,
    topic: m.topic,
    purpose: '引导意向客户发起咨询',
    audience: m.sector === 'mobile' ? '有选号需求的个人及商务客户' : '准备为车辆选号的车主',
    points: m.slides.map((s) => s.replace(/^\d+  \/  /, '')),
    sourceIds: [...m.sourceIds],
    created: m.created,
    from: m.reused,
  }
}
export function defaultSettings(db: DB, sector: Sector, bot: number): AgentSettings {
  return (
    db.settings[sector + bot] || {
      tools: [...agents[bot].skills],
      sources: [],
      limit: 0,
      trigger: '跟随工作流',
    }
  )
}
export function saveSettings(db: DB, sector: Sector, bot: number, input: AgentSettings) {
  if (!agents[bot] || !input.tools.length || input.tools.some((x) => !agents[bot].skills.includes(x)))
    throw Error('请保留至少一项岗位技能')
  if (!Number.isFinite(input.limit) || input.limit < 0 || input.limit > 99999)
    throw Error('预算范围为 0 到 99999 元')
  if (!input.sources.every((id) => db.sources.some((s) => s.id === id && s.sector === sector)))
    throw Error('请重新选择本业务线的参考资料')
  db.settings[sector + bot] = structuredClone(input)
}
export const step = (bot: number, action: string, total = 1, unit = '项'): Step => ({
  bot,
  action,
  total,
  unit,
})
// Each platform owns both branches. The first step consumes copy capacity and
// shares one platform plan for an immutable brief version; media work uses its own pool.
function preparePlatform(db: DB, m: Media, at: number) {
  const p = m.platform
  if (!isChannel(p)) return
  const b = lookup(db.briefs, m.batch)
  const profile = platformProfiles[p],
    version = m.masterVersion || b.version || 1
  const plans = (b.routes ??= [])
  let route = plans.find((r) => r.version === version && r.platform === p)
  if (!route) {
    route = {
      platform: p,
      version,
      focus: profile.focus,
      image: profile.image,
      video: profile.video,
      preparedAt: at,
    }
    plans.push(route)
  }
  m.adaptation = { ...route }
  // A manually edited draft keeps its own title, images and body.
  if (
    m.masterVersion &&
    m.status === 'producing' &&
    !m.log.some((e) => e.what === '保存草稿' || e.what === '平台适配完成')
  ) {
    const prefix =
      p === '抖音' ? '怎么选｜' : p === '小红书' ? '收藏清单｜' : p === '闲鱼' ? '条件核对｜' : '选号讲堂｜'
    m.title = (prefix + m.topic).slice(0, 100)
    m.cover.theme = profile.theme
    const tag = m.cover.caption
    m.cover.caption = profile.label
    if (isVideo(m) && m.video) {
      m.body = m.body.replace(m.topic, () => profile.opening + ' ' + m.topic)
      m.video.caption = [
        m.title,
        profile.opening,
        profile.cta,
        '#' + (m.sector === 'mobile' ? '手机靓号' : '车牌选号') + ' #' + tag,
      ].join('\n')
    } else if (m.format === '图文笔记' || m.format === '商品图文') {
      const parts = m.body.split('\n\n')
      m.body = [profile.opening, ...parts].join('\n\n')
    }
  }
  m.log.push({
    at,
    by: agents[platformBots[p]].name,
    what: '平台适配完成',
    detail: '母稿 V' + version + ' · ' + (isVideo(m) ? route.video : route.image),
  })
}
export function sequenceFor(m: Media, kind: Job['kind'] = 'create'): Step[] {
  if (isLive(m)) return [step(4, '准备直播提纲与问答', 4, '段')]
  const p = m.platform
  const bot = isChannel(p) ? platformBots[p] : strategyBot
  const line = (action: string, resource: Resource = 'copy', total = 1, unit = '项'): Step => ({
    ...step(bot, action, total, unit),
    resource,
  })
  const list: Step[] = []
  if (kind === 'revision') list.push(line('按退回意见修订' + p + '内容'))
  if (kind === 'create' && isChannel(p))
    list.push({ ...line(p + '适配 · ' + (isVideo(m) ? '编排视频方案' : '确定图文方案')), prepare: true })
  if (isVideo(m)) {
    if (kind !== 'upload') list.push(line(m.reused ? '改编脚本与分镜' : '编写脚本与分镜', 'copy', 5, '镜'))
    if (kind === 'upload' || hasClip(m) || m.video?.mode === '全 AI 视频') {
      list.push(
        line(kind === 'upload' ? '整理上传成片' : '制作视频画面', 'video', 4, '镜'),
        line('剪辑与字幕检查', 'video', 4, '段'),
      )
    }
  } else if (m.format !== '纯文案') {
    const n = countSlides(m)
    list.push(
      line('规划封面与版式'),
      line(n === 1 ? '制作封面' : '制作封面与配图', 'image', n, '张'),
      line('核对图文顺序', 'image', n, '页'),
    )
  }
  list.push(line(p + '发布规格检查与入库', 'copy', 1, '份'))
  return list
}
export const isActive = (j: Job) => !j.finished && !j.schedule?.cancelled
export const priorityNames = { 1: '低', 2: '普通', 3: '高' }
export const resourceNames = { copy: '文案', image: '图文', video: '视频' }
export const resourceFor = (input: Step | number): Resource => {
  if (typeof input !== 'number' && input.resource) return input.resource
  const bot = typeof input === 'number' ? input : input.bot
  return [1, 10, 11].includes(bot) ? 'image' : [3, 6, 12].includes(bot) ? 'video' : 'copy'
}
export type Order = {
  origin?: Origin
  author?: string
  member?: string
  start?: number
  due?: number
  priority?: Priority
  parent?: string
}
export function schedule(now: number, order: Order = {}, cost = 0): Slot {
  const start = order.start ?? now
  const due = order.due ?? start + 4 * 3600000
  if (!Number.isFinite(start) || !Number.isFinite(due) || due <= start)
    throw Error('截止时间须晚于计划开始时间')
  const priority = order.priority ?? 2
  if (![1, 2, 3].includes(priority)) throw Error('优先级无效')
  return {
    origin: order.origin || '手动制作',
    author: order.author,
    member: order.member,
    start,
    due,
    priority,
    parent: order.parent,
    attempts: 0,
    cost,
    history: [
      { by: order.author || '调度中心', what: '加入排期', at: now, detail: order.origin || '手动制作' },
    ],
  }
}
export function queueMaster(db: DB, b: Brief, now: number, order: Order = {}) {
  const prior = db.jobs.find((j) => j.kind === 'master' && j.mid === b.id && isActive(j))
  if (prior) return prior
  if (b.readyAt) return
  const job: Job = {
    id: uid(),
    sector: b.sector,
    mid: b.id,
    created: now,
    updated: now,
    sequence: [step(strategyBot, '整理选题和受众'), step(strategyBot, '撰写正文与策划评价', 3, '步')],
    cursor: 0,
    count: 0,
    interval: 1400,
    kind: 'master',
    schedule: schedule(now, order, 0.2),
  }
  db.jobs.unshift(job)
  return job
}
export function createJob(
  db: DB,
  m: Media,
  kind: Exclude<Job['kind'], 'master'> = 'create',
  now = Date.now(),
  interval = 1150,
  order: Order = {},
) {
  if (db.jobs.some((j) => j.mid === m.id && isActive(j))) throw Error('正在生产这份素材，请勿重复启动')
  const origin =
    kind === 'revision' ? '退回重做' : kind === 'upload' ? '成片上传' : order.origin || '手动制作'
  if (countSlides(m) > imageLimit) throw Error('每份图文含封面最多 10 张')
  const job: Job = {
    id: uid(),
    sector: m.sector,
    mid: m.id,
    created: now,
    updated: now,
    sequence: sequenceFor(m, kind),
    cursor: 0,
    count: 0,
    interval,
    kind,
    schedule: schedule(
      now,
      { priority: kind === 'create' ? 2 : 3, ...order, origin },
      kind === 'revision'
        ? 0.2
        : kind === 'upload'
          ? 0.5
          : isVideo(m)
            ? m.video?.mode === '全 AI 视频'
              ? 4
              : 0.4
            : isLive(m)
              ? 0.3
              : 0.15 * countSlides(m) + 0.1,
    ),
  }
  db.jobs.unshift(job)
  m.updated = now
  m.submitted = now
  m.status = kind === 'create' ? 'producing' : 'revise'
  m.log.push({
    at: now,
    by: order.author || '调度中心',
    what: kind === 'create' ? '安排生产' : kind === 'upload' ? '开始整理视频' : '按意见重新制作',
    detail: '本地模板',
  })
  return job
}
export const progressOf = (j: Job) => {
  const total = j.sequence.reduce((n, s) => n + s.total, 0),
    done = j.sequence.slice(0, j.cursor).reduce((n, s) => n + s.total, 0) + j.count
  return { total, done, percent: Math.round((done * 100) / total) }
}
export function makeAvailable(db: DB, m: Media, now = Date.now(), accountId?: string) {
  if (countSlides(m) > imageLimit) throw Error('每份图文含封面最多 10 张')
  const candidates = db.accounts.filter((a) => a.active && a.platform === m.platform && a.sector === m.sector)
  const target = m.live?.room || accountId || m.plannedAccount
  const account = target ? candidates.find((a) => a.id === target) : candidates[0]
  if (!account) throw Error('请先启用一个' + m.platform + '账号')
  if (db.tasks.some((t) => t.mid === m.id)) throw Error('当前版本已入库')
  m.status = 'ready'
  m.updated = now
  m.submitted ??= now
  m.sourceNotes = m.sourceIds
    .map((id) => db.sources.find((s) => s.id === id))
    .filter((s) => !!s)
    .map((s) => s.name + '｜' + s.note)
  const action = isLive(m) ? '直播计划已就绪' : '已进入' + m.platform + '专区'
  const entry = { at: now, by: isLive(m) ? '直播中心' : '成品中心', what: action }
  m.log.push(entry)
  const t: Task = {
    id: uid(),
    mid: m.id,
    sector: m.sector,
    created: now,
    due: m.live?.start ?? m.scheduledDue ?? nextDue(now),
    account: account.id,
    accountName: account.name,
    status: 'open',
    log: [entry],
  }
  db.tasks.unshift(t)
  return t
}
function completeJob(db: DB, job: Job, m: Media, now: number) {
  const task = db.tasks.find((t) => t.mid === m.id)
  const target = m.live?.room || m.plannedAccount
  if (
    !task &&
    !db.accounts.some(
      (a) => a.active && a.platform === m.platform && a.sector === m.sector && (!target || target === a.id),
    )
  ) {
    job.error = '缺少可用的' + m.platform + '账号'
    return false
  }
  if (job.kind === 'revision') {
    const clean = m.body.replace(/\n\n【复核提示】[\s\S]*$/, '')
    const hint =
      m.sector === 'mobile'
        ? '请先核对归属地、套餐和合约期限，以实际办理页面为准。'
        : '请核对当地官方选号流程和可选范围，结果以官方渠道为准。'
    if (m.notes?.includes('精简') || m.notes?.includes('简短'))
      m.body = clean.split('\n\n').slice(0, 3).join('\n\n')
    else m.body = clean.slice(0, 7850) + '\n\n【复核提示】' + hint
    if (m.notes?.includes('标题')) m.title = ('选号问答｜' + m.topic).slice(0, 100)
    if (m.notes?.includes('封面') || m.notes?.includes('配色')) m.cover.theme = (m.cover.theme + 1) % 8
    if (m.video) m.video.caption = [m.title, hint].join('\n')
    m.version++
  }
  if (isVideo(m) && m.video?.mode === '全 AI 视频' && !m.video.file) {
    m.video.sample = 'cards'
    m.video.duration = 12
  }
  if (task) {
    const done = {
      by: '数字员工',
      at: now,
      what: job.kind === 'upload' ? '成片已整理' : '本地模板已重做',
      detail: 'V' + m.version + ' · 请原领取人复核',
    }
    task.status = hasClip(m) || !isVideo(m) ? 'reviewing' : 'shooting'
    task.log.push(done)
    m.status = task.status === 'shooting' ? 'ready' : 'review'
    m.updated = now
    m.log.push(done)
  } else makeAvailable(db, m, now)
  job.finished = now
  return true
}

export function spent(db: DB, sector: Sector, at: number) {
  const midnight = new Date(at).setHours(0, 0, 0, 0)
  return (
    Math.round(
      db.jobs.reduce(
        (sum, j) =>
          sum +
          (j.sector === sector && j.schedule?.began && j.schedule.began >= midnight && j.schedule.began <= at
            ? j.schedule.cost
            : 0),
        0,
      ) * 100,
    ) / 100
  )
}
export function pendingReason(db: DB, j: Job, now = Date.now(), usage?: number) {
  if (!isActive(j)) return ''
  const slot = j.schedule
  if (j.paused) return '任务已暂停'
  if (db.sources.some((s) => s.offShelf)) {
    const target = j.kind === 'master' ? lookup(db.briefs, j.mid) : lookup(db.media, j.mid)
    if (inactiveSource(db, target.sourceIds)) return '关联商品已下架，生产已暂停'
  }
  if (j.error) return slot?.retry ? '等待重试' : j.error
  if (slot && slot.start > now) return '等待排期'
  if (slot?.parent && !db.jobs.find((p) => p.id === slot.parent)?.finished) return '等待母稿'
  const s = j.sequence[j.cursor]
  if (!s) return ''
  if (db.paused.includes(j.sector + s.bot)) return agents[s.bot].name + '已暂停'
  if (
    db.settings[j.sector + s.bot]?.trigger === '手动启动' &&
    (j.cursor === 0 || j.sequence[j.cursor - 1].bot !== s.bot) &&
    j.released !== j.cursor
  )
    return '等待手动启动'
  const cap = db.plan?.rules[j.sector].budget
  if (slot && !slot.began && cap && (usage ?? spent(db, j.sector, now)) + slot.cost > cap + 0.00001)
    return '超出当日模拟预算'
  return ''
}
export function statusOf(db: DB, j: Job, now = Date.now()) {
  if (j.schedule?.cancelled) return '已取消'
  if (j.finished) return '已完成'
  if (j.paused) return '已暂停'
  if (j.error) return j.schedule?.retry ? '待重试' : '失败'
  if (j.schedule && j.schedule.start > now) return '已排期'
  const reason = pendingReason(db, j, now)
  if (reason)
    return reason === '等待母稿'
      ? '等待依赖'
      : reason.includes('暂停')
        ? '已暂停'
        : reason === '超出当日模拟预算'
          ? '预算不足'
          : '待启动'
  return j.schedule?.running ? '运行中' : '排队中'
}
export const estimateMs = (j: Job) => (progressOf(j).total - progressOf(j).done) * j.interval
export function jobTitle(db: DB, job: Job) {
  if (job.schedule?.cancelled) return '已取消'
  if (job.finished) return job.kind === 'master' ? '母稿完成' : '已入库'
  const node = job.sequence[job.cursor]
  return pendingReason(db, job) || agents[node.bot].name + ' · ' + node.action
}
export function jobName(db: DB, j: Job) {
  if (j.kind === 'master') return db.briefs.find((b) => b.id === j.mid)?.topic || '生成母稿'
  return db.media.find((m) => m.id === j.mid)?.title || '内容制作'
}
export function visibleJobs(db: DB, sector: Sector) {
  return db.jobs.filter((j) => j.sector === sector && isActive(j)).sort(compareJobs)
}
export function compareJobs(a: Job, b: Job) {
  const x = a.schedule!,
    y = b.schedule!
  return (
    Number(!!y.running) - Number(!!x.running) ||
    y.priority - x.priority ||
    x.due - y.due ||
    x.start - y.start ||
    a.created - b.created ||
    a.id.localeCompare(b.id)
  )
}
export function jobStats(db: DB, sector: Sector, bot: number, jobs = visibleJobs(db, sector)) {
  const list = jobs.filter((j) => j.sequence[j.cursor]?.bot === bot)
  const current = list.find((j) => j.schedule?.running) || list.find((j) => !pendingReason(db, j)) || list[0]
  const node = current?.sequence[current.cursor]
  const reason = current ? pendingReason(db, current) : ''
  const last = db.runs.find((r) => r.bot === bot && r.sector === sector)
  const queued = jobs.find((j) => j.sequence.slice(j.cursor + 1).some((n) => n.bot === bot))
  const state = db.paused.includes(sector + bot)
    ? '已暂停'
    : current
      ? statusOf(db, current)
      : queued
        ? '等待中'
        : last
          ? '已完成'
          : '空闲'
  const waiting = queued?.sequence[queued.cursor]
  return {
    list,
    current,
    node,
    last,
    state,
    reason: reason || (!current && waiting ? '等待' + agents[waiting.bot].name : ''),
  }
}
function mark(j: Job, now: number, what: string, detail?: string) {
  j.schedule!.history.push({ by: '调度中心', at: now, what, detail })
}
function finishMaster(db: DB, j: Job, now: number) {
  const b = lookup(db.briefs, j.mid)
  b.readyAt = now
  b.text ??= writeArticle(b)
  b.version ??= 1
}
function runStep(db: DB, j: Job, now: number) {
  const n = j.sequence[j.cursor],
    slot = j.schedule!
  const units = Math.floor((now - j.updated) / j.interval)
  if (units < 1) return
  const batch = Math.min(n.total - j.count, units)
  j.count += batch
  j.updated += batch * j.interval
  if (j.count < n.total) return
  const at = j.updated
  const last = j.cursor === j.sequence.length - 1
  if (n.prepare) preparePlatform(db, lookup(db.media, j.mid), at)
  if (last && j.kind === 'master') finishMaster(db, j, at)
  if (last && j.kind !== 'master' && !completeJob(db, j, lookup(db.media, j.mid), at)) {
    j.count = n.total - 1
    slot.running = false
    slot.attempts++
    if (slot.attempts <= (db.plan?.rules[j.sector].attempts ?? 0))
      slot.retry = now + Math.min(300, 5 * 2 ** (slot.attempts - 1)) * 1000
    mark(j, now, '执行失败', j.error)
    return
  }
  const mids = j.kind === 'master' ? db.media.filter((m) => m.batch === j.mid).map((m) => m.id) : [j.mid]
  db.runs.unshift({
    id: uid(),
    bot: n.bot,
    sector: j.sector,
    action: n.action,
    time: at,
    media: mids,
    result: n.total + n.unit + ' · ' + (j.kind === 'master' ? '共享母稿' : lookup(db.media, j.mid).platform),
  })
  mark(j, at, agents[n.bot].name + ' · ' + n.action, n.total + n.unit)
  j.cursor++
  j.count = 0
  slot.running = false
  if (last) j.finished = at
}
// Each node acquires a slot only while it runs. Waiting for a parent, an upload or a retry holds no capacity.
export function advance(db: DB, now = Date.now()) {
  let changed = false
  for (const sector of ['mobile', 'plate'] as const) {
    const jobs = visibleJobs(db, sector)
    const limits = db.plan?.rules[sector].caps ?? { copy: 10, image: 4, video: 2 }
    const used = { copy: 0, image: 0, video: 0 }
    let budget = spent(db, sector, now)
    for (const j of jobs) {
      const slot = j.schedule!
      if (slot.retry && slot.retry <= now && !j.paused) {
        delete slot.retry
        delete j.error
        mark(j, now, '自动重试')
        changed = true
      }
      if (!slot.running) continue
      const r = resourceFor(j.sequence[j.cursor])
      if (pendingReason(db, j, now, budget) || used[r] >= limits[r]) {
        slot.running = false
        j.updated = now
        changed = true
        continue
      }
      if (j.updated + j.interval <= now) {
        runStep(db, j, now)
        changed = true
      }
      if (slot.running) used[r]++
    }
    for (const j of jobs.sort(compareJobs)) {
      const slot = j.schedule!
      if (!isActive(j) || slot.running || pendingReason(db, j, now, budget)) continue
      const r = resourceFor(j.sequence[j.cursor])
      if (used[r] >= limits[r]) continue
      used[r]++
      slot.running = true
      if (!slot.began) {
        slot.began = now
        budget += slot.cost
        mark(j, now, '开始执行')
      }
      j.updated = now
      changed = true
    }
  }
  return changed
}
export function controlJob(
  db: DB,
  id: string,
  action: 'pause' | 'resume' | 'cancel' | 'now' | 'retry',
  now = Date.now(),
) {
  const j = lookup(db.jobs, id),
    s = j.schedule!
  if (!isActive(j)) throw Error('此任务已结束')
  if (action === 'cancel') {
    if (j.kind === 'revision' || j.kind === 'upload') throw Error('已有领取人，返工或上传请使用暂停和重试')
    for (const child of db.jobs.filter((x) => x.schedule?.parent === id && isActive(x)))
      controlJob(db, child.id, 'cancel', now)
    s.cancelled = now
    s.running = false
    delete s.retry
    if (j.kind !== 'master') {
      const m = lookup(db.media, j.mid)
      m.status = 'draft'
      m.updated = now
      m.log.push({ by: '调度中心', at: now, what: '排期已取消，保留草稿' })
    }
    mark(j, now, '取消任务')
    return
  }
  if (action === 'pause') {
    j.paused = true
    s.running = false
    mark(j, now, '暂停执行')
    return
  }
  if (action === 'retry') {
    delete j.error
    delete s.retry
    s.attempts = 0
  }
  if (action === 'now') {
    if (s.parent) {
      const parent = lookup(db.jobs, s.parent)
      if (!parent.finished && parent.schedule!.start > now) controlJob(db, parent.id, 'now', now)
    }
    s.start = Math.min(s.start, now)
  }
  j.paused = false
  j.updated = now
  j.released = j.cursor
  mark(j, now, action === 'retry' ? '手动重试' : action === 'now' ? '立即调度' : '恢复执行')
}
export function reschedule(
  db: DB,
  id: string,
  start: number,
  due: number,
  priority: Priority,
  now = Date.now(),
) {
  const j = lookup(db.jobs, id),
    slot = j.schedule!
  if (!isActive(j)) throw Error('任务已结束')
  schedule(now, { start, due, priority })
  if (due <= now) throw Error('截止时间须在当前时间之后')
  if (slot.parent && lookup(db.jobs, slot.parent).schedule!.start >= due)
    throw Error('请先调整上游母稿开始时间')
  if (db.jobs.some((c) => c.schedule?.parent === j.id && isActive(c) && c.schedule.due <= start))
    throw Error('母稿需在下游截止前启动，请先调整下游排期')
  const live = j.kind === 'master' ? undefined : lookup(db.media, j.mid).live
  if (live && due > live.start) throw Error('直播提纲需在开播前准备好，请调整截止时间')
  Object.assign(slot, { start, due, priority })
  if (start > now) slot.running = false
  mark(j, now, '调整排期', priorityNames[priority] + '优先级')
}
export function toggleAgent(db: DB, sector: Sector, bot: number) {
  const k = sector + bot
  if (db.paused.includes(k)) db.paused = db.paused.filter((s) => s !== k)
  else {
    db.paused.push(k)
    for (const j of db.jobs)
      if (isActive(j) && j.sector === sector && j.sequence[j.cursor]?.bot === bot) j.schedule!.running = false
  }
}
