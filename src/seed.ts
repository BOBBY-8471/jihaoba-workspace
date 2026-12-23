import {
  day,
  platforms,
  formats,
  uid,
  agents,
  isVideo,
  isLive,
  nextDue,
  lookup,
  crewIds,
  platformForBot,
  platformBots,
  isChannel,
  strategyBot,
} from './model.ts'
import type {
  Sector,
  Account,
  Member,
  DB,
  Platform,
  Media,
  TaskState,
  Format,
  VideoMode,
  Task,
} from './model.ts'
import { compose, library, topics } from './content.ts'
import { ensurePlan, samplePlan } from './planner.ts'
import { briefOf, createJob, makeAvailable, isActive, sequenceFor, resourceFor } from './production.ts'

const roles = (
  id: string,
  name: string,
  role: Member['role'],
  sectors: Sector[] = ['mobile', 'plate'],
): Member => ({ id, name, role, sectors, active: true })
const people: Member[] = [
  roles('lin', '林小雨', '发布人员'),
  roles('zhou', '周扬', '发布人员'),
  roles('xia', '夏晓', '合作主播'),
  roles('tang', '唐乐', '合作主播', ['mobile']),
  ...['陈泽', '郑小青', '高阳', '杨帆', '柳可', '李林'].map((n, i) => roles('sales' + i, n, '销售顾问')),
]
export function accountsFor(sector: Sector) {
  const k = sector === 'mobile' ? '靓号' : '车牌'
  return platforms.flatMap((platform, i): Account[] =>
    [
      '吉号吧' + ['选号笔记', '精选' + k, k + '优选', k + '说', k + '直播间', k + '顾问'][i],
      k + ['研究社', '小课堂', '精选馆', '生活家', '答疑间', '优选顾问'][i],
    ].map((name, j) => ({ id: sector + 'a' + i + j, name, platform, sector, active: true })),
  )
}
const archive: [Platform, Format][] = [
  ['小红书', '图文笔记'],
  ['闲鱼', '商品图文'],
  ['抖音', '视频分镜'],
  ['小红书', '口播脚本'],
  ['闲鱼', '营销海报'],
  ['视频号', '口播脚本'],
  ['朋友圈', '营销海报'],
  ['抖音', '图文笔记'],
  ['抖音直播', '直播提纲'],
  ['小红书', '图文笔记'],
  ['闲鱼', '商品图文'],
  ['抖音', '口播脚本'],
  ['视频号', '视频分镜'],
  ['抖音直播', '直播提纲'],
  ['小红书', '图文笔记'],
  ['闲鱼', '商品图文'],
]

function seedTools(db: DB, sector: Sector, now: number) {
  const pool = topics[sector]
  const sources = db.sources.filter((s) => s.sector === sector)
  let serial = 0
  const ago = (n: number) => now - n * 60000
  const todayAt = (hour: number) => day(now) + hour * 3600000
  function sample(
    i: number,
    platform: Platform,
    format: Format,
    at: number,
    batch = uid(),
    mode?: VideoMode,
    variation = 0,
  ) {
    const topic = pool[i % pool.length],
      refs = [sources[0], sources[1 + (i % Math.max(1, sources.length - 1))]].filter(Boolean).map((s) => s.id)
    const m = compose(sector, topic, platform, format, refs, batch, variation, at)
    if (m.video) m.video.mode = mode || '全 AI 视频'
    if (!db.briefs.some((b) => b.id === batch)) db.briefs.push(briefOf(m))
    db.media.unshift(m)
    return m
  }
  function poolItem(m: Media, status: TaskState, at: number, owner = 'lin', diff = 0) {
    serial++
    const live = isLive(m)
    if (isVideo(m) && m.video?.mode === '全 AI 视频') {
      m.video.sample = 'cards'
      m.video.duration = 12
    }
    const acct = db.accounts.filter((a) => a.sector === sector && a.platform === m.platform && a.active)
    const created =
      status === 'published'
        ? Math.max(m.created, at - 700000 - ((serial * 9 + diff * 5) % 13) * 1800000)
        : at
    const t = makeAvailable(db, m, created, acct[serial % acct.length]?.id)
    t.due = live
      ? m.live!.start
      : status === 'published'
        ? at + 1800000
        : nextDue() + ((serial % 5) - 1) * 1800000
    if (status !== 'open') {
      t.owner = live ? 'xia' : owner
      const by = lookup(db.members, t.owner).name
      t.claimed = created + 60000
      t.status = status
      t.log.push({ at: t.claimed, by, what: live ? '认领直播场次' : '领取素材' })
      if (status === 'reviewing') m.status = 'review'
      if ((status === 'posting' || status === 'published') && !live) {
        t.reviewedBy = t.owner
        t.reviewed = m.approved = t.claimed + 90000
        m.status = 'approved'
        t.log.push({ at: t.reviewed, by, what: '核对通过', detail: 'V1' })
      }
      if (status === 'published') {
        t.published = at
        if (live) t.started = Math.max(t.claimed, at - 3600000)
        t.proof = '示例回执 · JHB-' + String(serial).padStart(4, '0')
        t.log.push({ at, by, what: live ? '登记直播' : '登记发布' })
        if ((serial + diff) % 9 !== 0) {
          const total = ((serial * 7 + diff * 3) % 17) + (live ? 12 : 1),
            valid = Math.floor(total * (0.22 + (serial % 5) * 0.11))
          t.feedback = {
            total,
            valid,
            note:
              serial % 7 === 0
                ? sector === 'mobile'
                  ? '月租和最低消费能一起计算吗？'
                  : '备选号码的顺序怎么排？'
                : '',
            at: Math.min(now, at + 1200000),
          }
          if (live) {
            t.feedback.views = 530 + ((serial * 31) % 1630)
            t.feedback.orders = Math.ceil(valid / 5)
          }
          t.log.push({
            at: t.feedback.at,
            by,
            what: live ? '完成复盘' : '回填反馈',
            detail: '有效咨询 ' + valid + ' 条',
          })
        }
      }
      m.updated = t.reviewed || t.claimed
    }
    return t
  }
  return { sample, poolItem, todayAt, ago, pool }
}
// Example projects are tagged by their batch and never overwrite saved user content.
export function showcase(db: DB, sector: Sector, now: number, upgrading = false) {
  const { sample, poolItem, ago } = seedTools(db, sector, now)
  const a = sector === 'mobile' ? 16 : 1
  const enough = (p: Platform) => db.accounts.some((x) => x.platform === p && x.sector === sector && x.active)
  const batch = 'demo-' + sector + '-' + uid()
  const push = (
    i: number,
    p: Platform,
    f: Format,
    agoMin: number,
    status: TaskState = 'open',
    mode?: VideoMode,
    group?: string,
  ) => {
    if (!enough(p)) return
    const m = sample(i, p, f, ago(agoMin + 6), group, mode)
    return poolItem(m, status, ago(agoMin))
  }
  if (
    !upgrading ||
    db.members.some((p) => p.id === 'lin' && p.role === '发布人员' && p.active && p.sectors.includes(sector))
  ) {
    if (!upgrading) {
      push(2, '闲鱼', '商品图文', 55, 'posting')
      push(4, '抖音', '口播脚本', 34)
      push(9, '抖音', '视频分镜', 26, 'open', '真人实拍')
    }
    push(3, '视频号', '口播脚本', 24)
    push(1, '小红书', '图文笔记', 18, 'reviewing')
    push(5, '闲鱼', '商品图文', 12)
  }
  for (const [n, p, f] of [
    [a, '小红书', '图文笔记'],
    [a, '闲鱼', '商品图文'],
    [a, '抖音', '口播脚本'],
    [a, '视频号', '视频分镜'],
  ] as [number, Platform, Format][]) {
    push(n, p, f, 4, 'open', undefined, batch)
  }
  for (let i = 0; i < 4; i++) {
    push(i + 3, '朋友圈', i === 3 ? '纯文案' : '营销海报', 13 + 8 * i)
    push(i + 1, '抖音', '图文笔记', 17 + 7 * i)
    push(i, '小红书', '视频分镜', 8 + 7 * i)
    if (i < 3) push(i + 2, '视频号', '口播脚本', 9 + 8 * i)
    if (i < 2) push(i + 8, '抖音', '视频分镜', 8 + 8 * i)
  }
  push(6, '视频号', '口播脚本', 35, 'open', '数字人口播')
  push(3, '小红书', '视频分镜', 32, 'open', '真人实拍')
  push(7, '抖音', '口播脚本', 18, 'open', '真人实拍')
  if (!upgrading) {
    for (let i = 0; i < (sector === 'mobile' ? 8 : 5); i++) {
      push(i + 2, '小红书', i % 5 === 4 ? '营销海报' : '图文笔记', 17 + i * 12)
      push(i, '闲鱼', i === 5 ? '纯文案' : '商品图文', 22 + i * 11)
    }
  }
  if (!upgrading) {
    for (const [i, p, f, offset] of [
      [11, '闲鱼', '商品图文', 30],
      [2, '朋友圈', '营销海报', 75],
      [4, '抖音', '图文笔记', 125],
      [1, '小红书', '视频分镜', 210],
    ] as [number, Platform, Format, number][]) {
      const m = sample(i, p, f, ago(5))
      createJob(db, m, 'create', now, 1200, {
        start: now + offset * 60000,
        author: '运营负责人',
        origin: '人工排期',
        priority: offset === 30 ? 3 : 2,
      })
    }
  }
  if (enough('抖音直播')) {
    const future = day(now) + (new Date(now).getHours() >= 19 ? 24 : 0) * 3600000
    const m = sample(a, '抖音直播', '直播提纲', ago(38), batch)
    m.title = sector === 'mobile' ? '商务靓号精选 · 尾号 8888 答疑专场' : '新车选号 · 组合与偏好答疑专场'
    m.live = { ...m.live!, start: future + 19 * 3600000, end: future + 21 * 3600000 }
    poolItem(m, 'open', ago(26))
    if (!upgrading) {
      const mine = sample(0, '抖音直播', '直播提纲', ago(95))
      const start = day(now) + (new Date(now).getHours() >= 14 ? 24 : 0) * 3600000 + 14 * 3600000
      mine.live = { ...mine.live!, start, end: start + 5400000 }
      poolItem(mine, 'hosting', ago(65))
      const j = sample(2, '抖音直播', '直播提纲', ago(15))
      j.live = { ...j.live!, start: future + 42 * 3600000, end: future + 44 * 3600000 }
      createJob(db, j, 'create', now, 1700, { start: now + 15 * 60000, author: '夏晓', origin: '自主创作' })
    }
  }
}
export function seed(now = Date.now()): DB {
  const db: DB = {
    schema: 2,
    platformWorkflow: true,
    rev: 1,
    born: now,
    media: [],
    tasks: [],
    sources: [],
    members: structuredClone(people),
    accounts: [],
    runs: [],
    paused: [],
    read: [],
    settings: {},
    briefs: [],
    jobs: [],
  }
  for (const sector of ['mobile', 'plate'] as const) {
    const main = sector === 'mobile'
    db.accounts.push(...accountsFor(sector))
    db.sources.push(...library(sector, now))
    const { sample, poolItem, ago, pool } = seedTools(db, sector, now)
    for (let diff = 13; diff >= 0; diff--) {
      const n =
        diff === 0 ? (main ? 4 : 3) : (main ? [11, 7, 8, 6, 9, 5, 7] : [4, 3, 5, 3, 2, 4, 5])[diff % 7]
      const t0 = day(now, -diff),
        span = diff === 0 ? Math.max(0, now - t0 - 60000) : 75600000
      for (let i = 0; i < n; i++) {
        const at = Math.floor(t0 + span * (0.42 + (0.57 * (i + 1)) / n))
        const [p, f] = archive[(i + diff * 3) % archive.length]
        const m = sample(
          (i + diff * 2) % pool.length,
          p,
          f,
          at - 8 * 3600000,
          undefined,
          undefined,
          (diff + i) % 3,
        )
        if (isLive(m)) m.live = { ...m.live!, start: at - 3600000, end: at }
        poolItem(m, 'published', at, (diff + i) % 3 ? 'lin' : 'zhou', diff)
      }
    }
    sample(7, '小红书', '图文笔记', ago(35))
    sample(2, '视频号', '口播脚本', ago(81), undefined, '真人实拍')
    const t = sample(10, '小红书', '图文笔记', ago(55))
    poolItem(t, 'reviewing', ago(38), 'zhou')
    const v = sample(6, '视频号', '口播脚本', ago(55))
    poolItem(v, 'posting', ago(42), 'zhou')
    showcase(db, sector, now)
    crewIds.forEach((bot) => {
      const a = agents[bot],
        p = platformForBot(bot)
      const media = db.media
        .filter((m) => m.sector === sector && (p ? m.platform === p : !isLive(m)))
        .slice(0, 3)
      db.runs.push({
        id: uid(),
        bot,
        sector,
        action: a.job,
        time: ago(15 + bot * 3),
        media: media.map((m) => m.id),
        result: p ? '示例 · ' + p + '制作记录' : '示例 · ' + a.output,
      })
    })
  }
  db.runs.sort((a, b) => b.time - a.time)
  samplePlan(db, now)
  return db
}

type LegacyTask = Omit<Task, 'status'> & { status: 'assigned' | 'published' | 'open' }
type Legacy = Omit<DB, 'schema' | 'tasks' | 'briefs' | 'jobs' | 'settings'> & {
  schema: 1
  tasks: LegacyTask[]
}
// Migrate in the same IndexedDB transaction. Retain historical evidence and all attachment IDs.
// Never replay a completed step or change the content of existing deliverables.
function adoptPlatforms(db: DB) {
  if (db.platformWorkflow) return
  for (const j of db.jobs) {
    if (!isActive(j)) continue
    const m = j.kind === 'master' ? undefined : lookup(db.media, j.mid)
    if (m && isLive(m)) continue
    const bot = m && isChannel(m.platform) ? platformBots[m.platform] : strategyBot
    if (m && !j.schedule?.began && !j.cursor && !j.count) j.sequence = sequenceFor(m, j.kind)
    else j.sequence = j.sequence.map((s, k) => (k < j.cursor ? s : { ...s, bot, resource: resourceFor(s) }))
  }
  for (const sector of ['mobile', 'plate'] as const) {
    for (const bot of [2, 5]) {
      const config = db.settings[sector + bot]
      if (config) config.tools = agents[bot].skills.slice()
    }
  }
  db.platformWorkflow = true
}
export function upgrade(data: DB | Legacy): DB {
  if (data.schema === 2) {
    ensurePlan(data)
    adoptPlatforms(data)
    return data
  }
  if (data.schema !== 1) throw Error('工作区版本不兼容')
  const db: DB = { ...data, schema: 2, briefs: [], jobs: [], settings: {}, tasks: [] }
  const now = Date.now()
  for (const sector of ['mobile', 'plate'] as const) {
    if (!db.accounts.some((a) => a.sector === sector && a.platform === '朋友圈'))
      db.accounts.push(...accountsFor(sector).filter((a) => a.platform === '朋友圈'))
  }
  const entries = new Map<string, LegacyTask[]>()
  for (const t of data.tasks) {
    const list = entries.get(t.mid) ?? []
    list.push(t)
    entries.set(t.mid, list)
  }
  for (const m of [...db.media]) {
    if (!formats[m.platform]?.includes(m.format)) throw Error('旧素材格式无效')
    if (isVideo(m)) m.video = { mode: '真人实拍', caption: m.title }
    m.batch = m.batch + '-' + m.id
    db.briefs.push(briefOf(m))
    const tasks = entries.get(m.id) || []
    if (isLive(m)) {
      const start = tasks[0]?.published || tasks[0]?.due || nextDue()
      m.live = { start, end: start + 7200000, product: m.topic, questions: '请根据用户问题核对资料后答复。' }
    }
    if (!tasks.length) {
      if (
        m.status === 'draft' ||
        m.status === 'revise' ||
        !db.accounts.some((a) => a.platform === m.platform && a.sector === m.sector && a.active)
      ) {
        m.status = 'draft'
      } else makeAvailable(db, m, now)
      continue
    }
    const base = structuredClone(m)
    for (const [i, t] of tasks.entries()) {
      const unit = i ? structuredClone(base) : m
      if (i) {
        unit.id = uid()
        unit.version += i
        db.media.push(unit)
      }
      const finished = t.status === 'published'
      const status: TaskState = finished
        ? 'published'
        : t.status === 'open'
          ? 'open'
          : isLive(unit)
            ? 'hosting'
            : isVideo(unit)
              ? 'shooting'
              : 'reviewing'
      if (!finished) delete unit.approved
      unit.status = finished && !isLive(unit) ? 'approved' : status === 'reviewing' ? 'review' : 'ready'
      const record: Task = { ...t, mid: unit.id, status }
      if (!finished)
        record.log.push({
          at: now,
          by: '系统',
          what: '迁移历史记录',
          detail: status === 'open' ? '等待自助领取' : '由领取人继续处理',
        })
      db.tasks.push(record)
    }
  }
  if ([...entries.keys()].some((k) => !db.media.some((m) => m.id === k))) throw Error('旧记录缺少对应素材')
  ensurePlan(db, now)
  adoptPlatforms(db)
  db.runs.sort((a, b) => b.time - a.time)
  return db
}
