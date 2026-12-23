import {
  imageLimit,
  countSlides,
  canTake,
  inactiveSource,
  uid,
  isLive,
  lookup,
  needsClip,
  isVideo,
  formats,
  videoModes,
} from './model.ts'
import type { DB, Media, Member, Task, Entry, Feedback, Brief } from './model.ts'
import { scheduleDraft, hours } from './planner.ts'
import { briefOf, createJob, makeAvailable } from './production.ts'
const admin = '运营负责人'
function assert(ok: unknown, why: string): asserts ok {
  if (!ok) throw new Error(why)
}
function note(what: string, detail?: string, by = admin, at = Date.now()): Entry {
  return { at, by, what, detail }
}

function requireCurrent(db: DB, m: Media) {
  const blocked = inactiveSource(db, m.sourceIds)
  if (blocked) throw Error('商品已下架，暂不可使用「' + blocked.name + '」')
}
export function validateMedia(m: Media) {
  assert(countSlides(m) <= imageLimit, '每份图文含封面最多 10 张')
  assert(m.title.trim() && m.body.trim(), '请填写完整标题和正文')
  assert(m.title.length <= 100 && m.body.length <= 8000, '标题限 100 字，正文限 8000 字')
  assert(m.cover.line1.trim() || m.cover.image, '请填写封面主标题或上传图片')
  if (m.format === '图文笔记' || m.format === '商品图文')
    assert(
      m.slides.every((s) => s.replace(/^\d+  \/  /, '').trim()),
      '请填写分图内容，避免导出空白图片',
    )

  assert(formats[m.platform]?.includes(m.format), '请为该平台选择支持的内容形式')
  if (isVideo(m))
    assert(
      m.video && videoModes.includes(m.video.mode) && m.video.caption.trim(),
      '请补全视频制作方式和发布文案',
    )
  if (isLive(m))
    assert(
      m.live && Number.isFinite(m.live.start) && Number.isFinite(m.live.end) && m.live.end > m.live.start,
      '直播结束时间需晚于开始时间',
    )
}
export function newBatch(db: DB, batch: Media[], submit: boolean, brief?: Brief) {
  assert(batch.length > 0 && batch.length <= 24, '一次可创建 1 至 24 份素材')
  const now = Date.now()
  for (const input of batch) {
    const m = structuredClone(input)
    assert(!db.media.some((x) => x.id === m.id), '这些草稿已保存，请勿重复提交')
    validateMedia(m)
    assert(
      m.sourceIds.every((id) => db.sources.some((s) => s.id === id && s.sector === m.sector)),
      '请重新选择参考资料',
    )
    if (!db.briefs.some((b) => b.id === m.batch))
      db.briefs.unshift(brief && brief.id === m.batch ? structuredClone(brief) : briefOf(m))
    assert(lookup(db.briefs, m.batch).sector === m.sector, '母稿与素材必须属于同一业务线')
    m.status = 'draft'
    m.updated = now
    db.media.unshift(m)
    if (submit) scheduleDraft(db, m, now)
  }
}
function applyText(m: Media, input: Media) {
  assert(m.updated === input.updated, '素材刚刚更新，请重新打开')
  assert(
    m.format === input.format && m.platform === input.platform && m.sector === input.sector,
    '素材信息有变，请重新打开',
  )
  validateMedia(input)
  m.title = input.title.trim()
  m.body = input.body.trim()
  m.cover = structuredClone(input.cover)
  m.slides = [...input.slides]
  if (m.video && input.video) m.video.caption = input.video.caption.trim()
  m.updated = Math.max(m.updated + 1, Date.now())
}
export function edit(db: DB, input: Media, submit: boolean) {
  const m = lookup(db.media, input.id)
  assert(m.status === 'draft', '此素材已启动生产，请重新打开')
  applyText(m, input)
  if (input.live) m.live = structuredClone(input.live)
  if (m.video && input.video) m.video.mode = input.video.mode
  m.log.push(note('保存草稿', 'V' + m.version))
  if (submit) scheduleDraft(db, m, Date.now())
}
export function duplicate(db: DB, from: Media) {
  const m = structuredClone(lookup(db.media, from.id))
  const now = Date.now()
  m.id = uid()
  m.version = 1 + Math.max(...db.media.filter((x) => x.group === m.group).map((x) => x.version))
  m.created = m.updated = now
  m.status = 'draft'
  m.batch = uid()
  delete m.approved
  delete m.submitted
  delete m.notes
  delete m.sourceNotes
  delete m.history
  delete m.original
  delete m.scheduledDue
  delete m.plannedAccount
  delete m.masterVersion
  if (m.video) m.video = { mode: m.video.mode, caption: m.video.caption }
  if (m.live) {
    m.live.start = now + 3600000
    m.live.end = now + 10800000
  }
  m.log = [note('复用为新草稿', '源版本 V' + from.version)]
  db.media.unshift(m)
  db.briefs.unshift(briefOf(m))
  return m.id
}
export function claim(db: DB, tid: string, person: string, accountId?: string) {
  const t = lookup(db.tasks, tid),
    m = lookup(db.media, t.mid),
    p = lookup(db.members, person)
  assert(t.status === 'open' && !t.owner && m.status === 'ready', '这份素材已被领取，请查看其他内容')
  assert(canTake(m, p), '当前岗位无法领取此内容')
  requireCurrent(db, m)
  assert(!t.issue, '请先处理异常')
  const rules = db.plan?.rules[m.sector]
  if (rules && !isLive(m)) {
    const count = db.tasks.filter(
      (x) =>
        x.owner === person &&
        x.sector === m.sector &&
        ['posting', 'reviewing', 'reworking', 'shooting'].includes(x.status),
    ).length
    assert(count < rules.maxHeld, '请先处理手里已领的 ' + rules.maxHeld + ' 份素材')
  }
  const account = lookup(db.accounts, accountId || t.account)
  assert(
    account.active && account.sector === m.sector && account.platform === m.platform,
    '请选择该平台的可用账号',
  )
  assert(!isLive(m) || account.id === t.account, '请使用本场直播账号')
  assert(
    !db.tasks.some(
      (v) =>
        v.id !== t.id &&
        v.account === account.id &&
        db.media.find((a) => a.id === v.mid)?.group === m.group &&
        lookup(db.media, v.mid).version === m.version,
    ),
    '当前账号已使用或领取此版本',
  )
  t.account = account.id
  t.accountName = account.name
  t.owner = p.id
  t.claimed = Date.now()
  delete t.warned
  delete t.protectedAt
  t.status = isLive(m) ? 'hosting' : needsClip(m) ? 'shooting' : 'reviewing'
  if (t.status === 'reviewing') m.status = 'review'
  m.updated = t.claimed
  t.log.push(note(isLive(m) ? '认领场次' : needsClip(m) ? '领取制作' : '领取素材', t.accountName, p.name))
}
function mine(db: DB, t: Task, person: string): Member {
  const p = lookup(db.members, person)
  assert(
    t.owner === p.id && p.active && p.sectors.includes(t.sector) && canTake(lookup(db.media, t.mid), p),
    '只能操作本人领取的内容',
  )
  return p
}
function current(db: DB, id: string, person: string, expected?: number) {
  const t = lookup(db.tasks, id),
    p = mine(db, t, person),
    m = lookup(db.media, t.mid)
  assert(expected === undefined || m.updated === expected, '内容已变更，请重新查看')
  return { t, p, m }
}
function snapshot(m: Media, reason: string) {
  m.history ??= []
  m.history.unshift({
    version: m.version,
    title: m.title,
    body: m.body,
    cover: structuredClone(m.cover),
    slides: [...m.slides],
    video: structuredClone(m.video),
    at: Date.now(),
    reason,
  })
}
export function release(db: DB, id: string, person: string, expected?: number) {
  const { t, p, m } = current(db, id, person, expected)
  assert(
    (t.status === 'reviewing' || t.status === 'shooting' || t.status === 'hosting') && !t.started,
    '仅可放回尚未核对或开播的内容',
  )
  t.log.push(note(isLive(m) ? '放回场次' : '放回素材专区', t.accountName, p.name))
  t.status = 'open'
  m.status = 'ready'
  m.updated = Date.now()
  delete t.warned
  delete t.protectedAt
  delete t.owner
  delete t.claimed
  delete t.issue
}
export function amend(db: DB, id: string, person: string, input: Media) {
  const { t, p, m } = current(db, id, person, input.updated)
  assert(t.mid === input.id && ['reviewing', 'shooting'].includes(t.status), '仅可编辑本人待处理的素材')
  t.protectedAt = Date.now()
  snapshot(m, '领取人修改')
  applyText(m, input)
  m.version++
  m.log.push(note('员工修改内容', 'V' + m.version, p.name))
}
export function needsVerification(m: Media) {
  return (
    !!m.cover.image ||
    /\d{8,}|\d+[.。\d]*\s*元|[￥¥]\s*\d|在售|现货|保证|包办|百分之百|保号/.test(
      [m.title, m.body, m.cover.line1, m.cover.line2, m.video?.caption, ...m.slides].join('\n'),
    )
  )
}
export function approve(db: DB, id: string, person: string, expected: number, verified = false) {
  const { t, p, m } = current(db, id, person, expected)
  assert(
    t.status === 'reviewing' && m.status === 'review' && !needsClip(m) && !isLive(m),
    '请先领取可核对的完整素材',
  )
  assert(!t.issue, '请先解决上报的异常')
  requireCurrent(db, m)
  assert(!needsVerification(m) || verified, '请核实号码、费用或承诺类信息')
  validateMedia(m)
  m.status = 'approved'
  m.approved = m.updated = Date.now()
  t.status = 'posting'
  t.reviewed = m.approved
  t.reviewedBy = p.id
  t.log.push(note('核对通过', 'V' + m.version, p.name))
  delete t.issue
}
export function reject(db: DB, id: string, person: string, reason: string, expected: number) {
  const { t, p, m } = current(db, id, person, expected)
  assert(t.status === 'reviewing' && m.status === 'review', '仅可退回本人待核对的素材')
  assert(reason.trim(), '请填写具体的修改意见')
  t.protectedAt = Date.now()
  snapshot(m, reason.trim())
  m.notes = reason.trim()
  t.status = 'reworking'
  t.log.push(note('退回修改', m.notes, p.name))
  createJob(db, m, 'revision')
}
export function uploadCut(
  db: DB,
  id: string,
  person: string,
  clip: { file: string; filename: string; duration: number },
  expected: number,
) {
  const { t, p, m } = current(db, id, person, expected)
  assert(
    m.video && isVideo(m) && (t.status === 'shooting' || t.status === 'reviewing'),
    '请先领取视频制作或核对',
  )
  assert(
    clip.file && clip.filename && Number.isFinite(clip.duration) && clip.duration > 0,
    '请上传能播放的视频',
  )
  snapshot(m, '上传成片')
  m.video = { mode: m.video.mode, caption: m.video.caption, ...clip }
  m.version++
  t.status = 'reworking'
  t.log.push(note('上传成片', clip.filename, p.name))
  createJob(db, m, 'upload')
}
export function beginLive(db: DB, id: string, person: string) {
  const { t, p, m } = current(db, id, person)
  requireCurrent(db, m)
  assert(isLive(m) && t.status === 'hosting' && !t.started, '请先认领场次，已开播的场次无需再次开始')
  t.started = Date.now()
  t.log.push(note('进入直播工作区', '本地记录开播时间', p.name))
}
export function resolveIssue(db: DB, id: string, person: string) {
  const { t, p } = current(db, id, person)
  assert(t.issue, '异常已处理')
  delete t.issue
  t.log.push(note('已解决异常', undefined, p.name))
}
export function block(db: DB, tid: string, uid: string, issue: string) {
  const t = lookup(db.tasks, tid),
    p = mine(db, t, uid)
  assert(t.status !== 'open' && t.status !== 'published' && issue.trim(), '请填写异常说明')
  t.issue = issue.trim()
  t.log.push(note('报告异常', issue, p.name))
}
export function complete(db: DB, tid: string, uid: string, at: number, proof: string, receipt?: string) {
  const t = lookup(db.tasks, tid),
    p = mine(db, t, uid)
  const m = lookup(db.media, t.mid)
  if (!t.started) requireCurrent(db, m)
  assert(
    isLive(m)
      ? t.status === 'hosting'
      : t.status === 'posting' && t.reviewedBy === p.id && m.status === 'approved' && !needsClip(m),
    '请先完成素材核对或领取直播场次',
  )
  assert(!t.issue, '请先解决上报的异常')
  assert(!isLive(m) || t.started, '请先进入直播工作区')
  const earliest = t.started || t.reviewed || t.claimed || t.created
  assert(
    Number.isFinite(at) && at <= Date.now() && at >= Math.floor(earliest / 60000) * 60000,
    '登记时间需在核对或开播后，且不能晚于当前时间',
  )
  if (proof.trim()) {
    let url: URL | undefined
    try {
      url = new URL(proof.trim())
    } catch {}
    assert(url && ['http:', 'https:'].includes(url.protocol), '请填写有效的 http 或 https 链接')
  }
  assert(!db.plan?.rules[t.sector].proofRequired || receipt || proof.trim(), '请填写发布链接或上传截图')
  t.selfReported = !receipt && !proof.trim()
  delete t.warned
  const live = isLive(lookup(db.media, t.mid))
  t.status = 'published'
  t.published = Math.max(at, earliest)
  t.proof = proof.trim()
  t.receipt = receipt
  delete t.issue
  t.log.push(
    note(
      live ? '登记直播使用' : '登记发布',
      t.accountName + (t.selfReported ? ' · 本人确认，未附凭证' : ''),
      p.name,
    ),
  )
}
export function feedback(db: DB, tid: string, person: string, f: Feedback) {
  const t = lookup(db.tasks, tid),
    by = mine(db, t, person).name
  assert(t.status === 'published', '请先完成发布登记')
  assert(
    [f.total, f.valid].every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 9999999),
    '请输入 0 到 9999999 之间的整数',
  )
  assert(f.valid <= f.total, '有效咨询数不能超过咨询总数')
  if (f.views !== undefined || f.orders !== undefined) {
    assert(isLive(lookup(db.media, t.mid)), '仅直播记录支持观看和成交统计')
    assert(
      [f.views, f.orders].every(
        (v) => v === undefined || (Number.isSafeInteger(v) && v >= 0 && v <= 9999999),
      ),
      '观看和成交须为非负整数',
    )
  }
  t.feedback = { ...f, note: f.note.trim(), at: Date.now() }
  db.runs.unshift({
    id: uid(),
    sector: t.sector,
    bot: 7,
    action: '汇总反馈',
    time: t.feedback.at,
    media: [t.mid],
    result: '有效咨询 ' + f.valid + ' 条',
  })
  t.log.push(note('更新反馈', '咨询 ' + f.total + ' 条，有效 ' + f.valid + ' 条', by))
}
export function aggregate(tasks: Task[]) {
  const filled = tasks.filter((t) => t.feedback)
  return {
    published: tasks.length,
    filled: filled.length,
    total: filled.reduce((s, t) => s + t.feedback!.total, 0),
    valid: filled.reduce((s, t) => s + t.feedback!.valid, 0),
  }
}
export function saveMember(db: DB, person: Member) {
  assert(person.name.trim() && person.sectors.length, '请填写成员姓名和业务范围')
  assert(!db.members.some((m) => m.id !== person.id && m.name === person.name.trim()), '该成员名已存在')
  const changed = db.members.map((p) => (p.id === person.id ? { ...person, favorites: p.favorites } : p))
  if (!db.members.some((p) => p.id === person.id)) changed.push(person)
  for (const s of ['mobile', 'plate'] as const) {
    for (const r of ['发布人员', '合作主播'] as const)
      assert(
        changed.some((p) => p.active && p.role === r && p.sectors.includes(s)),
        '每条业务线需保留一位可用的' + r,
      )
  }
  assert(
    !db.tasks.some(
      (t) => t.owner === person.id && t.status !== 'published' && !canTake(lookup(db.media, t.mid), person),
    ),
    '请先让该成员完成任务或放回未处理的素材',
  )
  db.members = changed
}
export function favorite(db: DB, memberId: string, sourceId: string) {
  const p = lookup(db.members, memberId),
    s = lookup(db.sources, sourceId)
  assert(
    p.active &&
      p.role === '销售顾问' &&
      p.sectors.includes(s.sector) &&
      s.verified &&
      !s.offShelf &&
      ['企业商品', '客户常问'].includes(s.kind),
    '此资料已更新，暂时无法收藏',
  )
  const list = p.favorites || []
  p.favorites = list.includes(s.id) ? list.filter((id) => id !== s.id) : [s.id, ...list]
}
export function forceReturn(db: DB, id: string, expected?: number) {
  const t = lookup(db.tasks, id),
    m = lookup(db.media, t.mid)
  assert(
    t.claimed === expected &&
      t.owner &&
      !t.started &&
      ['reviewing', 'shooting', 'posting'].includes(t.status),
    '当前任务不可解锁',
  )
  t.log.push(note('管理员确认未发布，放回专区'))
  delete t.owner
  delete t.claimed
  delete t.protectedAt
  delete t.warned
  delete t.reviewed
  delete t.reviewedBy
  delete t.issue
  t.status = 'open'
  m.status = 'ready'
  m.updated = Date.now()
  delete m.approved
}
export function extraAccount(db: DB, id: string, account: string) {
  const src = lookup(db.media, id),
    a = lookup(db.accounts, account)
  requireCurrent(db, src)
  assert(
    !needsClip(src) && !isLive(src) && ['ready', 'review', 'approved'].includes(src.status),
    '请选择已就绪的图文或成片',
  )
  assert(a.active && a.platform === src.platform && a.sector === src.sector, '账号不匹配')
  const root = src.original || src.id
  const siblings = new Set(db.media.filter((m) => m.id === root || m.original === root).map((m) => m.id))
  assert(!db.tasks.some((t) => t.account === account && siblings.has(t.mid)), '此账号已有该素材任务')
  const m = structuredClone(src)
  m.id = uid()
  m.original = root
  m.created = Date.now()
  m.updated = m.created
  m.log = [note('复用至其他账号', a.name)]
  delete m.approved
  delete m.history
  db.media.unshift(m)
  const t = makeAvailable(db, m, m.created, account)
  t.due = m.created + 8 * hours
  return t
}
