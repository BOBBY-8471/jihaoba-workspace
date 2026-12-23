import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seed } from '../src/seed.ts'
import { lookup, day, uid, needsClip, isLive } from '../src/model.ts'
import {
  heartbeat,
  needsHeartbeat,
  todayBatches,
  fill,
  dailySelection,
  inventory,
  defaultPolicy,
  savePolicy,
  scheduleFor,
  editScore,
  addIdea,
  planContent,
  dailyTime,
  choices,
  defaults,
  hours,
  minutes,
  validateRules,
  ideaTopic,
  setProductState,
  importIdeas,
  importPreview,
} from '../src/planner.ts'
import {
  advance,
  statusOf,
  isActive,
  spent,
  controlJob,
  resourceFor,
  toggleAgent,
  reschedule,
  saveSettings,
  defaultSettings,
  progressOf,
} from '../src/production.ts'
import { verifySnapshot } from '../src/backup.ts'
import { claim, approve, complete } from '../src/flow.ts'
const sector = 'mobile'
const now = new Date(2026, 11, 23, 10).getTime()
const today = day(now)
const early = day(now) + 10 * minutes
const full = seed(now)
const base = seed(early)
function fresh() {
  const d = structuredClone(base)
  d.jobs = d.jobs.filter((j) => {
    const m = lookup(d.media, j.mid)
    m.status = 'draft'
    return false
  })
  for (const p of Object.values(d.plan.rules)) p.enabled = false
  return d
}
const row = (d) => d.plan.rules.mobile
const jobs = (d, kind) => d.jobs.filter((j) => j.sector === sector && (!kind || j.kind === kind))
const auto = (d) => jobs(d).filter((j) => j.schedule.origin === '每日计划')
const advanceBy = (d, start, n, step = 1000) => {
  for (let i = 1; i <= n; i++) heartbeat(d, start + i * step)
}
const own = (d, channels, opts = {}) =>
  planContent(d, sector, { ideaId: addIdea(d, sector, '新主题' + uid(), {}, now).id, channels, ...opts }, now)
test('每天只选最高分五题，母稿完成后解锁四图四视频，同一天幂等', () => {
  const d = structuredClone(full),
    rows = todayBatches(d, sector, now)
  assert.equal(rows.length, 5)
  const scores = rows.map((b) => lookup(d.plan.ideas, b.ideaId).score).sort((a, b) => b - a)
  assert.deepEqual(scores, [98, 97, 95, 94, 93])
  assert.equal(jobs(d, 'master').length, 5)
  assert.equal(auto(d).length, 45)
  for (const j of auto(d)) {
    assert.ok(j.schedule.start < j.schedule.due)
    if (j.kind !== 'master') {
      assert.equal(statusOf(d, j, now), '等待依赖')
      assert.ok(j.schedule.parent)
      assert.equal(lookup(d.jobs, j.schedule.parent).mid, lookup(d.media, j.mid).batch)
    }
  }
  for (let i = 1; i <= 220; i++) {
    const clock = now + i * 1000
    heartbeat(d, clock)
    const used = { copy: 0, image: 0, video: 0 }
    for (const j of jobs(d).filter((j) => j.schedule.running)) {
      if (j.schedule.parent) assert.ok(lookup(d.jobs, j.schedule.parent).finished <= clock)
      used[resourceFor(j.sequence[j.cursor])]++
    }
    for (const k of Object.keys(used)) assert.ok(used[k] <= row(d).caps[k])
  }
  assert.ok(auto(d).every((j) => j.finished && progressOf(j).percent === 100))
  for (const b of rows) {
    const media = d.media.filter((m) => m.batch === b.id)
    assert.ok(b.readyAt && b.text.includes(b.topic))
    assert.equal(media.length, 8)
    assert.equal(media.filter((m) => m.video?.sample === 'cards').length, 4)
    assert.equal(media.filter((m) => !m.video).length, 4)
    assert.ok(media.every((m) => m.status === 'ready' && m.topic === b.topic))
    assert.equal(new Set(media.map((m) => m.video?.caption || m.body)).size >= 5, true)
  }
  for (let i = 0; i < 4; i++) heartbeat(d, now + 225000, true)
  assert.equal(auto(d).length, 45)
  assert.equal(fill(d, sector, '每日计划', now + 225000).length, 0)
  assert.equal(d.plan.logs.filter((l) => l.sector === sector && l.key?.startsWith('daily-')).length, 1)
  verifySnapshot(d)
})
test('扩容至二十套只补差额，160 个版本可全部完成', () => {
  const d = structuredClone(full)
  savePolicy(d, sector, { ...row(d), top: 20 }, now)
  assert.equal(fill(d, sector, '每日计划', now).length, 15)
  assert.equal(fill(d, sector, '每日计划', now).length, 0)
  assert.equal(auto(d).length, 180)
  assert.equal(todayBatches(d, sector, now).length, 20)
  assert.equal(todayBatches(d, 'plate', now).length, 5)
  advanceBy(d, now, 800)
  assert.equal(auto(d).filter((j) => j.kind !== 'master' && j.finished).length, 160)
  verifySnapshot(d)
})
test('跨日不重复生产已覆盖渠道，选题不足时保留未评分，不追补停机日', () => {
  const d = structuredClone(full)
  const previous = todayBatches(d, sector, now)
  for (const n of [1, 2, 4, 5, 6, 7]) heartbeat(d, now + n * 24 * hours, true)
  const picks = d.plan.logs
    .filter((e) => e.sector === sector && e.what === '每日计划')
    .flatMap((e) => e.briefIds)
  assert.equal(picks.length, new Set(picks).size)
  assert.equal(todayBatches(d, sector, now + 72 * hours).length, 0)
  assert.ok(previous.every((b) => picks.includes(b.id)))
  assert.ok(picks.every((id) => lookup(d.plan.ideas, lookup(d.briefs, id).ideaId).score >= 75))
  assert.equal(dailySelection(d, sector, now + 6 * 24 * hours).length, 0)
  assert.equal(todayBatches(d, sector, now + 6 * 24 * hours).length, 1)
  assert.equal(todayBatches(d, sector, now + 7 * 24 * hours).length, 0)
  verifySnapshot(d)
})
test('自定义定时计划、岗位暂停和人工留空评分，补跑只发生一次', () => {
  const d = fresh(),
    p = defaultPolicy()
  p.clock = '11:10'
  p.routines.score.clock = '11:00'
  p.routines.notice.enabled = false
  savePolicy(d, sector, p, now)
  heartbeat(d, now)
  assert.equal(jobs(d).length, 0)
  const idea = d.plan.ideas.find((i) => i.sector === sector && i.collected)
  editScore(d, idea.id, undefined)
  const at = (clock) => dailyTime(now, clock)
  heartbeat(d, at('11:01'))
  assert.equal(idea.score, undefined)
  assert.equal(scheduleFor(d, sector, now).find((t) => t.key === 'notice').event, undefined)
  toggleAgent(d, sector, 2)
  heartbeat(d, at('11:11'))
  assert.equal(jobs(d).length, 0)
  toggleAgent(d, sector, 2)
  heartbeat(d, at('11:12'))
  assert.equal(auto(d).length, 45)
  p.clock = '17:55'
  savePolicy(d, sector, p, at('12:00'))
  heartbeat(d, at('18:00'))
  assert.equal(auto(d).length, 45)
  assert.equal(scheduleFor(d, sector, now).find((t) => t.key === 'daily').at, at('11:10'))
  assert.throws(() => validateRules({ ...p, top: 21 }))
  assert.throws(() => validateRules({ ...p, routines: { sync: { clock: '75:50', enabled: true } } }))
  verifySnapshot(d)
})
test('自主选题按岗位创建图文视频或直播，可复用母稿和新版本，不自动改分', () => {
  const d = fresh(),
    i = addIdea(d, sector, '自选题, 今天做什么？', { author: '林小雨' }, now)
  assert.equal(i.score, undefined)
  assert.throws(() => addIdea(d, sector, ' 自选题，今天做什么? '))
  assert.throws(() =>
    addIdea(d, sector, '不应跨线', { refs: [d.sources.find((s) => s.sector === 'plate').id] }),
  )
  const req = { ideaId: i.id, member: 'lin', channels: ['图文·抖音', '视频·闲鱼'], mode: '真人实拍' }
  assert.throws(() => planContent(d, sector, { ...req, member: 'sales0' }, now))
  assert.throws(() => planContent(d, sector, { ...req, member: 'xia' }, now))
  assert.throws(() => planContent(d, 'plate', req, now))
  const first = planContent(d, sector, req, now)
  assert.equal(first.master.schedule.member, 'lin')
  assert.equal(first.master.schedule.origin, '自主创作')
  assert.equal(first.media.length, 2)
  assert.equal(first.brief.author, '林小雨')
  assert.throws(() => planContent(d, sector, req, now))
  const next = planContent(d, sector, { ...req, member: 'zhou', channels: ['视频·闲鱼', '图文·小红书'] }, now)
  assert.equal(next.master.id, first.master.id)
  assert.equal(next.media.length, 1)
  const another = planContent(d, sector, { ...req, newVersion: true }, now)
  assert.ok(another.media.every((m) => m.version === 2 && m.reused))
  advanceBy(d, now, 90)
  assert.equal(i.score, undefined)
  assert.ok(needsClip(first.media[1]))
  const live = planContent(
    d,
    sector,
    { briefId: first.brief.id, member: 'xia', channels: [choices.at(-1)], liveAt: now + hours },
    now,
  )
  assert.ok(isLive(live.media[0]))
  assert.equal(live.master, undefined)
  assert.throws(
    () =>
      planContent(
        d,
        sector,
        { briefId: first.brief.id, member: 'xia', channels: [choices.at(-1)], liveAt: now + hours },
        now,
      ),
    /冲突/,
  )
  row(d).employee = false
  assert.throws(() => planContent(d, sector, { ...req, newVersion: true }, now))
  verifySnapshot(d)
})
test('优先级、并发、暂停、提前执行、改期和取消级联', () => {
  const d = fresh()
  row(d).caps.copy = 1
  const low = own(d, [defaults[0]], { priority: 1 }),
    high = own(d, [defaults[1]], { priority: 3 })
  advance(d, now)
  assert.equal(statusOf(d, high.master, now), '运行中')
  assert.equal(statusOf(d, low.master, now), '排队中')
  controlJob(d, high.master.id, 'pause', now)
  advance(d, now)
  assert.equal(statusOf(d, low.master, now), '运行中')
  controlJob(d, high.master.id, 'resume', now)
  const id = low.master.id,
    child = jobs(d).find((j) => j.schedule.parent === id)
  assert.throws(() => reschedule(d, id, now + 9 * hours, now + 10 * hours, 3, now))
  reschedule(d, id, now + hours, now + 2 * hours, 3, now)
  assert.equal(statusOf(d, low.master, now), '已排期')
  controlJob(d, child.id, 'now', now)
  assert.equal(low.master.schedule.start, now)
  controlJob(d, id, 'cancel', now)
  assert.equal(isActive(child), false)
  assert.equal(lookup(d.media, child.mid).status, 'draft')
  assert.equal(statusOf(d, low.master, now), '已取消')
  assert.throws(() => controlJob(d, id, 'resume', now))
  verifySnapshot(d)
})
test('预算不足延后，岗位手动触发和暂停不占用资源', () => {
  const d = fresh()
  row(d).budget = 1
  const a = own(d, ['视频·抖音'])
  const c = jobs(d, 'create')[0]
  saveSettings(d, sector, 2, { ...defaultSettings(d, sector, 2), trigger: '手动启动' })
  advance(d, now)
  assert.equal(statusOf(d, a.master, now), '待启动')
  controlJob(d, a.master.id, 'resume', now)
  advance(d, now)
  toggleAgent(d, sector, 2)
  assert.equal(statusOf(d, a.master, now), '已暂停')
  assert.ok(!a.master.schedule.running)
  toggleAgent(d, sector, 2)
  advanceBy(d, now, 20)
  assert.equal(spent(d, sector, now + 20000), 0.2)
  assert.equal(statusOf(d, c, now + 20000), '预算不足')
  assert.equal(needsHeartbeat(d, now + 21000), false)
  row(d).budget = 4
  advance(d, now + 30000)
  assert.equal(c.schedule.running, undefined)
  heartbeat(d, day(now, 1))
  assert.ok(c.schedule.running)
  assert.equal(spent(d, sector, day(now, 1)), 4)
  verifySnapshot(d)
})
test('无可用账号时指数退避，达到上限后手动恢复只入库一次', () => {
  const d = fresh(),
    a = own(d, ['图文·小红书'])
  const c = jobs(d, 'create')[0]
  row(d).attempts = 2
  const accounts = d.accounts.filter((a) => a.sector === sector && a.platform === '小红书')
  for (const a of accounts) a.active = false
  advanceBy(d, now, 90)
  assert.equal(c.schedule.attempts, 3)
  assert.equal(statusOf(d, c, now + 90000), '失败')
  assert.equal(c.schedule.history.filter((h) => h.what === '自动重试').length, 2)
  verifySnapshot(d)
  accounts[0].active = true
  controlJob(d, c.id, 'retry', now + 90000)
  advanceBy(d, now + 90000, 10)
  assert.equal(d.tasks.filter((t) => t.mid === a.media[0].id).length, 1)
  assert.ok(c.finished)
  verifySnapshot(d)
})
test('库存补充只填不足渠道，计入在产并遵守每日上限', () => {
  const d = fresh(),
    p = row(d),
    video = '视频·闲鱼'
  p.enabled = true
  p.top = 1
  p.max = 4
  p.replenish = true
  p.floor = 3
  p.stock = 7
  p.channels = ['图文·小红书', video]
  assert.ok(inventory(d, sector).get('图文·小红书').stock > p.floor)
  assert.equal(inventory(d, sector).get(video).stock, 0)
  heartbeat(d, now, true)
  assert.equal(todayBatches(d, sector, now).length, 4)
  assert.equal(jobs(d, 'create').length, 5)
  assert.equal(inventory(d, sector).get(video).wip, 4)
  heartbeat(d, now + minutes)
  assert.equal(jobs(d, 'create').length, 5)
  verifySnapshot(d)
})
test('在手超时释放未处理项，已核对保留并提醒，发布后不继续告警', () => {
  const d = fresh(),
    open = d.tasks.filter(
      (t) =>
        t.status === 'open' &&
        t.sector === sector &&
        lookup(d.media, t.mid).platform === '小红书' &&
        !lookup(d.media, t.mid).video,
    )
  row(d).maxHeld = 10
  const [a, b] = open
  claim(d, a.id, 'lin')
  claim(d, b.id, 'lin')
  approve(d, b.id, 'lin', lookup(d.media, b.mid).updated, true)
  const time = b.claimed + 4 * hours + 1
  heartbeat(d, time, true)
  assert.equal(a.status, 'open')
  assert.equal(a.owner, undefined)
  assert.equal(b.status, 'posting')
  assert.equal(b.owner, 'lin')
  assert.ok(b.warned)
  verifySnapshot(d)
})
test('内置选题的要点和标题逐一匹配，快照拒绝错误依赖与超限并发设置', () => {
  for (const i of full.plan.ideas.filter((i) => i.index !== undefined)) {
    const topic = ideaTopic(full, i)
    assert.equal(topic.title, i.title)
    assert.equal(topic.points.length, 3)
    assert.ok(topic.points.every((s) => s.length && s.length <= 85))
  }
  for (const mutate of [
    (d) => (jobs(d, 'create').find((j) => j.schedule.parent).schedule.parent = jobs(d, 'create')[0].id),
    (d) => (row(d).caps.copy = 0),
    (d) => (jobs(d)[0].schedule.due = 1),
    (d) => (jobs(d)[0].schedule.origin = '未授权来源'),
    (d) => (d.plan.ideas[0].score = 101),
  ]) {
    const d = structuredClone(full)
    mutate(d)
    assert.throws(() => verifySnapshot(d))
  }
})

test('商品下架实时冻结关联生产、库存和待发布，跨业务与历史记录不受影响', () => {
  const d = structuredClone(full)
  const m = jobs(d, 'master')[0],
    b = lookup(d.briefs, m.mid)
  const product = b.sourceIds[0]
  const used = (t) => lookup(d.media, t.mid).sourceIds.includes(product)
  const available = d.tasks.find(
    (t) => used(t) && t.status === 'open' && lookup(d.media, t.mid).platform === '小红书',
  )
  const posting = d.tasks.find((t) => used(t) && t.status === 'posting' && t.owner === 'lin')
  const published = d.tasks.find((t) => used(t) && t.published)
  const snapshot = structuredClone(published)
  const previous = inventory(d, sector).get('图文·小红书').stock
  assert.ok(previous > 0)
  setProductState(d, product, true, now + 1000)
  assert.equal(statusOf(d, m, now + 1000), '已暂停')
  assert.equal(inventory(d, sector).get('图文·小红书').stock, 0)
  assert.throws(() => claim(d, available.id, 'lin'), /下架/)
  assert.throws(() => complete(d, posting.id, posting.owner, Date.now(), ''), /下架/)
  assert.throws(() => planContent(d, sector, { briefId: b.id, channels: ['图文·朋友圈'] }, now), /下架/)
  assert.ok(d.jobs.some((j) => j.sector === 'plate' && j.schedule.running))
  assert.deepEqual(published, snapshot)
  verifySnapshot(d)
  setProductState(d, product, false, now + 2000)
  assert.equal(inventory(d, sector).get('图文·小红书').stock, previous)
  assert.equal(statusOf(d, m, now + 2000), '运行中')
  assert.deepEqual(published, snapshot)
  verifySnapshot(d)
})

test('批量导入去重，留空分数不参加自动计划，格式错误不部分保存', () => {
  const d = fresh()
  const before = d.plan.ideas.length
  const raw = '选题标题\t评分\t要点1\n套餐如何比\t99\t核对套餐与最低消费\n套餐如何比？\t85\n手机选号思路'
  const preview = importPreview(d, sector, raw)
  assert.equal(preview.list.length, 2)
  assert.equal(preview.duplicates, 1)
  assert.throws(() => importIdeas(d, sector, raw + '\n错行\t102', now))
  assert.equal(d.plan.ideas.length, before)
  assert.equal(importIdeas(d, sector, raw, now), 2)
  assert.throws(() => importIdeas(d, sector, raw, now))
  const selected = dailySelection(d, sector, now)
  assert.equal(selected[0].title, '套餐如何比')
  assert.equal(ideaTopic(d, selected[0]).points[0], '核对套餐与最低消费')
  assert.ok(!selected.some((i) => i.title === '手机选号思路'))
  verifySnapshot(d)
})
