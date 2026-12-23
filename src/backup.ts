import { validateRules } from './planner.ts'
import {
  agents,
  isChannel,
  imageLimit,
  countSlides,
  platformBots,
  formats,
  roles,
  sourceKinds,
  canTake,
  botFor,
  videoModes,
  isVideo,
  isLive,
  needsClip,
} from './model.ts'
import type { DB, Sector, Media, Entry } from './model.ts'

export const MAX_BACKUP_SIZE = 250 * 1024 ** 2
export const PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp']
export const VALID_SOURCE = /\.(png|jpg|jpeg|webp|pdf|txt|csv|md|xlsx|docx|mp4|mov)$/i
function check(value: unknown): asserts value {
  if (!value) throw Error('备份内的数据不完整或版本不受支持，当前数据已保留')
}
const str = (s: unknown) => typeof s === 'string'
const present = (x: unknown) => str(x) && !!(x as string).trim()
const textList = (a: unknown): a is string[] => Array.isArray(a) && a.every(str)
const id = (k: unknown) =>
  typeof k === 'string' && /^[a-zA-Z0-9_-]{1,160}$/.test(k) && !Object.hasOwn(Object.prototype, k)
const business = (k: unknown): k is Sector => k === 'mobile' || k === 'plate'
const date = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 8640000000000000
const integer = (v: number, max: number) => Number.isSafeInteger(v) && v >= 0 && v <= max
const goodLog = (log: Entry[]) =>
  Array.isArray(log) &&
  log.every((l) => present(l.by) && present(l.what) && date(l.at) && (!l.detail || str(l.detail)))
function index<T extends { id: string }>(list: T[]) {
  const map = new Map(list.map((t) => [t.id, t]))
  check(map.size === list.length && list.every((t) => id(t.id)))
  return map
}
export function references(db: DB) {
  return [
    ...new Set(
      [
        ...db.tasks.map((t) => t.receipt),
        ...db.sources.map((s) => s.file),
        ...db.media.flatMap((m) => [m, ...(m.history || [])].flatMap((v) => [v.cover.image, v.video?.file])),
      ].filter((v): v is string => !!v),
    ),
  ]
}
function validRoute(r: import('./model.ts').PlatformPlan) {
  return (
    r &&
    isChannel(r.platform) &&
    integer(r.version, 1000000) &&
    r.version > 0 &&
    date(r.preparedAt) &&
    [r.focus, r.image, r.video].every(present)
  )
}
function mediaFields(m: Media) {
  const c = m.cover
  check(business(m.sector) && Object.hasOwn(formats, m.platform) && formats[m.platform].includes(m.format))
  check(
    ['approved', 'draft', 'review', 'revise', 'ready', 'producing'].includes(m.status) &&
      present(m.title) &&
      present(m.body) &&
      present(m.group),
  )
  check(Array.isArray(m.slides) && countSlides(m) <= imageLimit)
  if (m.adaptation) check(validRoute(m.adaptation) && m.adaptation.platform === m.platform)
  check(c && integer(c.theme, 7) && integer(c.art, 13) && [c.caption, c.line1, c.line2].every(str))
  check(m.sector === 'mobile' ? c.art < 8 : c.art >= 8)
  check(integer(m.version, Number.MAX_SAFE_INTEGER) && m.version > 0 && m.bot === botFor(m.format))
  check(
    textList(m.slides) &&
      textList(m.sourceIds) &&
      (!m.sourceNotes || textList(m.sourceNotes)) &&
      goodLog(m.log),
  )
  check(
    date(m.created) &&
      date(m.updated) &&
      (!m.approved || date(m.approved)) &&
      (!m.submitted || date(m.submitted)),
  )
  if (m.status === 'approved') check(date(m.approved))
  if (m.status === 'review') check(date(m.submitted))
  if (m.notes) check(str(m.notes))
  check(present(m.topic) && present(m.batch))
  if (isLive(m))
    check(
      m.live &&
        date(m.live.start) &&
        date(m.live.end) &&
        m.live.end > m.live.start &&
        str(m.live.product) &&
        str(m.live.questions),
    )
  if (isVideo(m)) check(m.video && videoModes.includes(m.video.mode) && present(m.video.caption))
  if (m.history)
    check(
      Array.isArray(m.history) &&
        m.history.every(
          (h) =>
            h.cover &&
            integer(h.cover.art, 13) &&
            integer(h.cover.theme, 7) &&
            str(h.title) &&
            str(h.body) &&
            textList(h.slides) &&
            date(h.at) &&
            present(h.reason),
        ),
    )
  for (const item of [m, ...(m.history || [])]) {
    if (item.cover.image) check(id(item.cover.image))
    if (item.video?.file)
      check(
        id(item.video.file) &&
          present(item.video.filename) &&
          Number.isFinite(item.video.duration) &&
          item.video.duration! > 0,
      )
    if (item.video?.sample) check(item.video.sample === 'cards' && item.video.duration === 12)
  }
}
// Validate the entire snapshot before opening a transaction that replaces the two object stores.
export function verifySnapshot(db: DB) {
  check(
    db?.schema === 2 &&
      date(db.born) &&
      integer(db.rev, Number.MAX_SAFE_INTEGER) &&
      integer(db.editRev ?? 0, Number.MAX_SAFE_INTEGER),
  )
  check(
    [db.members, db.accounts, db.sources, db.media, db.tasks, db.runs, db.jobs, db.briefs].every(
      Array.isArray,
    ),
  )
  check(textList(db.paused) && textList(db.read))
  const users = index(db.members),
    accounts = index(db.accounts),
    sources = index(db.sources),
    media = index(db.media)
  const tasks = index(db.tasks)
  index(db.runs)
  const briefs = index(db.briefs)
  const jobs = index(db.jobs)
  const plan = db.plan
  check(plan && date(plan.lastCheck || 1) && Array.isArray(plan.ideas) && Array.isArray(plan.logs))
  validateRules(plan.rules.mobile)
  validateRules(plan.rules.plate)
  const ideas = index(plan.ideas)
  index(plan.logs)
  check(plan.hotspots === undefined || Array.isArray(plan.hotspots))
  const hotspots = index(plan.hotspots || [])
  for (const h of hotspots.values())
    check(
      business(h.sector) &&
        date(h.created) &&
        date(h.sourceTime) &&
        present(h.title) &&
        present(h.sourceName) &&
        str(h.original) &&
        typeof h.verified === 'boolean' &&
        sourceKinds.includes(h.kind) &&
        sources.get(h.sourceId)?.sector === h.sector &&
        (!h.url || str(h.url)),
    )
  for (const i of plan.ideas)
    check(
      business(i.sector) &&
        present(i.title) &&
        date(i.created) &&
        present(i.origin) &&
        textList(i.refs) &&
        i.refs.every((k) => sources.get(k)?.sector === i.sector) &&
        (!i.hotIds || (textList(i.hotIds) && i.hotIds.every((k) => hotspots.get(k)?.sector === i.sector))) &&
        textList(i.reasons) &&
        (!i.points ||
          (textList(i.points) &&
            i.points.length <= 3 &&
            i.points.every((x) => present(x) && x.length <= 85))) &&
        (i.score === undefined || integer(i.score, 100)) &&
        (i.index === undefined || integer(i.index, 100000)),
    )
  for (const b of db.briefs)
    check(
      (!b.ideaId || ideas.get(b.ideaId)?.sector === b.sector) &&
        (!b.readyAt || date(b.readyAt)) &&
        (!b.routes || (Array.isArray(b.routes) && b.routes.every(validRoute))) &&
        (!b.text || str(b.text)) &&
        (!b.request || str(b.request)) &&
        (!b.revisions ||
          (Array.isArray(b.revisions) &&
            b.revisions.every(
              (r) =>
                date(r.at) &&
                integer(r.version, 1000000) &&
                str(r.text) &&
                textList(r.points) &&
                present(r.by) &&
                (!r.note || str(r.note)),
            ))) &&
        (!b.version || integer(b.version, 1000000)),
    )
  for (const l of plan.logs)
    check(
      business(l.sector) &&
        goodLog([l]) &&
        (!l.scheduledAt || date(l.scheduledAt)) &&
        (!l.hotIds || (textList(l.hotIds) && l.hotIds.every((k) => hotspots.get(k)?.sector === l.sector))) &&
        (!l.sourceIds ||
          (textList(l.sourceIds) && l.sourceIds.every((k) => sources.get(k)?.sector === l.sector))) &&
        (!l.ideaIds || (textList(l.ideaIds) && l.ideaIds.every((k) => ideas.get(k)?.sector === l.sector))) &&
        (!l.scores ||
          (Array.isArray(l.scores) &&
            l.scores.every(
              (r) => integer(r.score, 100) && ideas.get(r.id)?.sector === l.sector && textList(r.reasons),
            ))) &&
        (!l.briefIds ||
          (textList(l.briefIds) && l.briefIds.every((k) => briefs.get(k)?.sector === l.sector))),
    )
  check(db.settings && typeof db.settings === 'object')
  for (const [key, a] of Object.entries(db.settings)) {
    check(/^(mobile|plate)([0-9]|1[0-7])$/.test(key))
    check(
      textList(a.tools) &&
        textList(a.sources) &&
        a.sources.every((s) => sources.get(s)?.sector === (key.startsWith('plate') ? 'plate' : 'mobile')) &&
        Number.isFinite(a.limit) &&
        ['跟随工作流', '手动启动'].includes(a.trigger),
    )
  }
  for (const b of db.briefs)
    check(
      business(b.sector) &&
        present(b.topic) &&
        date(b.created) &&
        present(b.purpose) &&
        present(b.audience) &&
        textList(b.points) &&
        textList(b.sourceIds) &&
        b.sourceIds.every((s) => sources.get(s)?.sector === b.sector),
    )
  const active = new Set<string>()
  const origins = ['每日计划', '库存补充', '自主创作', '人工排期', '退回重做', '成片上传', '手动制作']
  for (const j of db.jobs) {
    check(
      business(j.sector) &&
        (j.kind === 'master' ? briefs : media).get(j.mid)?.sector === j.sector &&
        date(j.created) &&
        date(j.updated) &&
        Number.isFinite(j.interval) &&
        j.interval >= 50,
    )
    check(
      ['create', 'revision', 'upload', 'master'].includes(j.kind) &&
        Array.isArray(j.sequence) &&
        j.sequence.length > 0 &&
        j.sequence.length <= 32 &&
        integer(j.cursor, j.sequence.length),
    )
    check(
      j.sequence.every(
        (n) =>
          integer(n.bot, agents.length - 1) &&
          (!n.resource || ['copy', 'image', 'video'].includes(n.resource)) &&
          (!n.prepare ||
            (j.kind === 'create' && j.sequence[0] === n && Object.values(platformBots).includes(n.bot))) &&
          integer(n.total, 10000) &&
          n.total &&
          present(n.action) &&
          present(n.unit),
      ),
    )
    const slot = j.schedule
    check(
      slot &&
        date(slot.start) &&
        date(slot.due) &&
        slot.start < slot.due &&
        [1, 2, 3].includes(slot.priority) &&
        Number.isFinite(slot.cost) &&
        slot.cost >= 0 &&
        integer(slot.attempts, 9) &&
        goodLog(slot.history),
    )
    check(
      (!slot.member || users.has(slot.member)) &&
        (!slot.retry || date(slot.retry)) &&
        (!slot.began || date(slot.began)) &&
        (!slot.cancelled || date(slot.cancelled)) &&
        origins.includes(slot.origin),
    )
    if (slot.parent) {
      const parent = jobs.get(slot.parent)
      check(
        j.kind !== 'master' &&
          parent?.kind === 'master' &&
          parent.sector === j.sector &&
          parent.mid === media.get(j.mid)?.batch,
      )
    }
    if (slot.cancelled) {
      check(!j.finished && !slot.running)
      continue
    }
    if (j.finished) check(date(j.finished) && j.cursor === j.sequence.length)
    else {
      check(
        j.cursor < j.sequence.length &&
          integer(j.count, j.sequence[j.cursor].total - 1) &&
          !active.has(j.mid),
      )
      active.add(j.mid)
    }
    if (j.error) check(str(j.error))
  }
  for (const p of db.members) {
    check(present(p.name) && roles.includes(p.role) && typeof p.active === 'boolean')
    check(Array.isArray(p.sectors) && p.sectors.length && p.sectors.every(business))
    check(!p.favorites || textList(p.favorites))
  }
  for (const s of ['mobile', 'plate'] as const) {
    for (const job of ['发布人员', '合作主播'])
      check(db.members.some((p) => p.active && p.sectors.includes(s) && p.role === job))
    check(db.sources.some((x) => x.sector === s))
  }
  for (const a of db.accounts)
    check(
      present(a.name) &&
        business(a.sector) &&
        Object.hasOwn(formats, a.platform) &&
        typeof a.active === 'boolean',
    )
  for (const s of db.sources) {
    check(
      business(s.sector) &&
        sourceKinds.includes(s.kind) &&
        present(s.name) &&
        present(s.note) &&
        date(s.time) &&
        typeof s.verified === 'boolean',
    )
    check(!s.url || (str(s.url) && /^https?:\/\/[^\s/]+/i.test(s.url)))
    check(!s.file || (id(s.file) && !!s.filename && VALID_SOURCE.test(s.filename)))
    check(s.kind !== '外部参考' || !s.verified)
    check(
      s.offShelf === undefined || (typeof s.offShelf === 'boolean' && (!s.offShelf || s.kind === '企业商品')),
    )
    if (s.originTask) check(tasks.get(s.originTask)?.sector === s.sector)
  }
  for (const m of db.media) {
    mediaFields(m)
    check(briefs.get(m.batch)?.sector === m.sector)
    check(active.has(m.id) === ['producing', 'revise'].includes(m.status))
    check(m.sourceIds.every((k) => sources.get(k)?.sector === m.sector))
    check(!m.cover.image || id(m.cover.image))
  }
  const issued = new Set<string>()
  for (const t of db.tasks) {
    const m = media.get(t.mid),
      account = accounts.get(t.account)
    check(
      m &&
        m.status !== 'draft' &&
        m.status !== 'producing' &&
        m.sector === t.sector &&
        account?.sector === t.sector &&
        account.platform === m.platform &&
        present(t.accountName),
    )
    check(
      goodLog(t.log) &&
        date(t.due) &&
        date(t.created) &&
        ['open', 'shooting', 'reviewing', 'posting', 'hosting', 'reworking', 'published'].includes(t.status),
    )
    check(!issued.has(t.mid))
    issued.add(t.mid)
    if (t.selfReported) check(t.status === 'published' && !t.proof && !t.receipt)
    if (t.status === 'reviewing') check(m.status === 'review' && !isLive(m) && !needsClip(m))
    if (t.status === 'hosting') check(isLive(m) && m.status === 'ready')
    if (t.status === 'shooting') check(needsClip(m) && m.status === 'ready')
    if (t.status === 'reworking') check(m.status === 'revise')
    if (t.status === 'posting')
      check(
        m.status === 'approved' &&
          !isLive(m) &&
          !needsClip(m) &&
          t.owner === t.reviewedBy &&
          date(t.reviewed),
      )
    if (t.started) check(date(t.started) && isLive(m))
    check(!t.proof || str(t.proof))
    check(!t.receipt || id(t.receipt))
    if (t.status === 'open') check(!t.claimed && !t.owner && m.status === 'ready')
    else {
      const p = t.owner && users.get(t.owner)
      check(p && date(t.claimed))
      if (t.status !== 'published') check(canTake(m, p))
    }
    if (t.status === 'published')
      check(date(t.published) && (t.proof || t.receipt || t.selfReported === true))
    else check(!t.published && !t.feedback)
    if (t.issue) check(str(t.issue) && t.status !== 'published')
    const f = t.feedback
    if (f?.orders !== undefined) check(isLive(m) && integer(f.orders, 9999999))
    if (f?.views !== undefined) check(isLive(m) && integer(f.views, 9999999))
    if (f) check(integer(f.total, 9999999) && integer(f.valid, f.total) && str(f.note) && date(f.at))
  }
  check(db.media.every((m) => issued.has(m.id) === !['draft', 'producing'].includes(m.status)))
  for (const r of db.runs) {
    check(
      business(r.sector) &&
        integer(r.bot, agents.length - 1) &&
        present(r.action) &&
        date(r.time) &&
        textList(r.media),
    )
    check(r.media.every((mid) => media.get(mid)?.sector === r.sector) && (!r.result || str(r.result)))
  }
}
export async function verifyPictures(db: DB, uploads: Map<string, Blob>) {
  const ids = new Set([
    ...db.tasks.map((t) => t.receipt),
    ...db.media.flatMap((m) => [m, ...(m.history || [])].map((v) => v.cover.image)),
  ])
  for (const m of db.media) {
    for (const v of [m, ...(m.history || [])]) {
      if (!v.video?.file) continue
      const f = uploads.get(v.video.file)
      if (!f || !['video/mp4', 'video/webm', 'video/quicktime'].includes(f.type) || f.size > 80 * 1024 ** 2)
        throw Error('备份中的视频不完整')
    }
  }
  for (const s of db.sources)
    if (s.file && (uploads.get(s.file)?.size || 0) > 25 * 1024 ** 2) throw Error('资料附件过大')
  for (const key of ids) {
    if (!key) continue
    const file = uploads.get(key)
    if (!file || !PHOTO_TYPES.includes(file.type) || file.size > 8 * 1024 ** 2)
      throw Error('备份中的封面或截图不完整')
    try {
      const image = await createImageBitmap(file)
      image.close()
    } catch {
      throw Error('备份中的封面或截图无法读取，请改用其他备份')
    }
  }
}
