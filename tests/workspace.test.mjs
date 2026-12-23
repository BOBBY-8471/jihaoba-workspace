import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seed, upgrade } from '../src/seed.ts'
import { compose, topics, library } from '../src/content.ts'
import {
  day,
  uid,
  canSee,
  canTake,
  platforms,
  isLive,
  formats,
  lookup,
  needsClip,
  isVideo,
} from '../src/model.ts'
import {
  approve,
  aggregate,
  claim,
  release,
  amend,
  block,
  resolveIssue,
  feedback,
  reject,
  edit,
  complete,
  duplicate,
  newBatch,
  saveMember,
  extraAccount,
  forceReturn,
  beginLive,
  uploadCut,
} from '../src/flow.ts'
import { heartbeat } from '../src/planner.ts'
import { references } from '../src/backup.ts'
const demo = seed()
const current = () => structuredClone(demo)
const item = (d, t) => lookup(d.media, t.mid)
const ready = (d) =>
  d.tasks.filter(
    (t) => t.sector === 'mobile' && t.status === 'open' && !isVideo(item(d, t)) && !isLive(item(d, t)),
  )
const flush = (d) => {
  const base = Date.now()
  for (let i = 1; i < 95; i++) heartbeat(d, base + i * 1000)
}
const proof = 'https://example.com/demo'
test('演示记录保留业务、版本、岗位与时间关系', () => {
  verifySnapshot(demo)
  const ids = new Set(demo.media.map((m) => m.id))
  assert.equal(ids.size, demo.media.length)
  for (const t of demo.tasks) {
    const m = item(demo, t)
    assert.equal(t.sector, m.sector)
    assert.equal(lookup(demo.accounts, t.account).platform, m.platform)
    if (t.owner) assert.ok(canTake(m, lookup(demo.members, t.owner)))
    if (t.published) assert.ok(t.published >= t.claimed && t.claimed >= t.created)
    if (t.feedback) assert.ok(t.feedback.at >= t.published && t.feedback.valid <= t.feedback.total)
  }
})
test('同事不能重复领取、跨岗位操作或抢占，按账号独立流转', () => {
  const d = current(),
    [t, other] = ready(d),
    m = item(d, t)
  const second = d.accounts.find(
    (a) => a.platform === m.platform && a.sector === t.sector && a.id !== t.account,
  )
  assert.throws(() => extraAccount(d, m.id, t.account))
  const another = extraAccount(d, m.id, second.id)
  assert.notEqual(t.mid, another.mid)
  assert.equal(item(d, another).original, t.mid)
  assert.throws(() => claim(d, t.id, 'lin', second.id))
  assert.throws(() => claim(d, t.id, 'xia'))
  assert.throws(() => claim(d, t.id, 'sales0'))
  claim(d, t.id, 'lin')
  assert.throws(() => claim(d, t.id, 'zhou'))
  assert.throws(() => claim(d, other.id, 'lin'), /请先处理/)
  assert.throws(() => release(d, t.id, 'zhou'))
  assert.throws(() => approve(d, t.id, 'zhou', m.updated, true))
  assert.throws(() => forceReturn(d, t.id, t.claimed - 1))
  forceReturn(d, t.id, t.claimed)
  claim(d, t.id, 'zhou')
  release(d, t.id, 'zhou')
  assert.equal(t.owner, undefined)
  claim(d, another.id, 'lin')
  assert.equal(t.status, 'open')
  verifySnapshot(d)
})
test('领取人退回修改、二次核对、登记发布、反馈和另做草稿', () => {
  const d = current(),
    t = ready(d)[0],
    m = item(d, t)
  claim(d, t.id, 'lin')
  assert.throws(() => complete(d, t.id, 'lin', Date.now(), proof))
  assert.throws(() => reject(d, t.id, 'lin', ' ', m.updated))
  reject(d, t.id, 'lin', '精简标题并换封面', m.updated)
  assert.equal(m.status, 'revise')
  verifySnapshot(d)
  flush(d)
  assert.equal(t.status, 'reviewing')
  assert.equal(m.version, 2)
  assert.equal(m.history[0].version, 1)
  const before = structuredClone(m)
  amend(d, t.id, 'lin', { ...m, title: '月租 38 元，请核对使用条件' })
  assert.equal(m.version, 3)
  assert.throws(() => amend(d, t.id, 'lin', before))
  assert.throws(() => approve(d, t.id, 'lin', m.updated), /核实/)
  approve(d, t.id, 'lin', m.updated, true)
  assert.throws(() => release(d, t.id, 'lin'))
  assert.throws(() => complete(d, t.id, 'zhou', Date.now(), proof))
  assert.throws(() => complete(d, t.id, 'lin', Date.now() + 30000, proof))
  assert.throws(() => complete(d, t.id, 'lin', Date.now(), '坏链接'))
  block(d, t.id, 'lin', '待确认费用')
  assert.throws(() => complete(d, t.id, 'lin', Date.now(), proof))
  resolveIssue(d, t.id, 'lin')
  complete(d, t.id, 'lin', Date.now(), proof)
  assert.throws(() => complete(d, t.id, 'lin', Date.now(), proof))
  const submit = (total, valid, who = 'lin') => feedback(d, t.id, who, { total, valid, note: '汇总' })
  assert.throws(() => submit(0, 0, 'zhou'))
  assert.throws(() => submit(2, 3))
  assert.throws(() => submit(3, -1))
  assert.equal(aggregate([t]).filled, 0)
  submit(0, 0)
  assert.equal(aggregate([t]).filled, 1)
  submit(8, 3)
  assert.deepEqual(aggregate([t]), { published: 1, filled: 1, total: 8, valid: 3 })
  const draft = lookup(d.media, duplicate(d, m))
  assert.equal(draft.status, 'draft')
  assert.equal(draft.version, 4)
  edit(d, { ...draft, title: '新版内容' }, false)
  assert.notEqual(draft.title, m.title)
  edit(d, draft, true)
  assert.equal(draft.status, 'producing')
  assert.throws(() => edit(d, draft, false))
  verifySnapshot(d)
})
test('发布凭证默认选填，启用必填后支持链接或截图', () => {
  for (const mode of ['optional', 'url', 'receipt']) {
    const d = current(),
      t = d.tasks.find((t) => t.status === 'posting' && t.owner === 'lin')
    d.plan.rules[t.sector].proofRequired = mode !== 'optional'
    if (mode !== 'optional') assert.throws(() => complete(d, t.id, 'lin', Date.now(), ''))
    complete(d, t.id, 'lin', Date.now(), mode === 'url' ? proof : '', mode === 'receipt' ? uid() : undefined)
    assert.equal(t.selfReported, mode === 'optional')
    verifySnapshot(d)
  }
})
test('待拍摄脚本必须先交成片，上传替换样片后只保留真实文件', () => {
  const d = current(),
    t = d.tasks.find((t) => t.status === 'open' && t.sector === 'mobile' && needsClip(item(d, t))),
    m = item(d, t)
  claim(d, t.id, 'lin')
  assert.throws(() => claim(d, ready(d)[0].id, 'lin'), /请先处理/)
  assert.equal(needsClip(m), true)
  assert.throws(() => approve(d, t.id, 'lin', m.updated, true))
  assert.throws(() => complete(d, t.id, 'lin', Date.now(), proof))
  const clip = { file: uid(), filename: 'clip.mp4', duration: 12 }
  assert.throws(() => uploadCut(d, t.id, 'lin', { ...clip, duration: 0 }, m.updated))
  uploadCut(d, t.id, 'lin', clip, m.updated)
  verifySnapshot(d)
  assert.deepEqual(references(d), [clip.file])
  assert.equal(m.video.sample, undefined)
  flush(d)
  assert.equal(t.status, 'reviewing')
  approve(d, t.id, 'lin', m.updated, true)
  complete(d, t.id, 'lin', Date.now(), proof)
  verifySnapshot(d)
})
test('主播独立认领、开播和复盘，销售仅看授权的图文与资料', () => {
  const d = current(),
    t = d.tasks.find((t) => t.status === 'open' && isLive(item(d, t))),
    m = item(d, t)
  assert.equal(canSee(m, lookup(d.members, 'sales0')), false)
  assert.equal(canSee(item(d, ready(d)[0]), lookup(d.members, 'sales0')), true)
  assert.throws(() => claim(d, t.id, 'lin'))
  claim(d, t.id, 'xia')
  assert.throws(() => complete(d, t.id, 'xia', Date.now(), proof))
  beginLive(d, t.id, 'xia')
  assert.throws(() => release(d, t.id, 'xia'))
  complete(d, t.id, 'xia', Date.now(), proof)
  feedback(d, t.id, 'xia', { views: 387, orders: 2, total: 9, valid: 6, note: '结束' })
  assert.equal(t.feedback.orders, 2)
  assert.throws(() => saveMember(d, { ...lookup(d.members, 'lin'), active: false }))
  verifySnapshot(d)
})
test('两条业务线所有合法格式都能单独送产，草稿和参考资料隔离', () => {
  const d = current()
  for (const sector of ['mobile', 'plate']) {
    const source = library(sector, Date.now())[0]
    const made = [],
      batch = uid()
    for (const platform of platforms)
      for (const format of formats[platform]) {
        const m = compose(sector, topics[sector][0], platform, format, [source.id], batch)
        assert.ok(m.body.length > 40 && m.sector === sector && m.platform === platform)
        assert.equal(m.cover.art >= 8, sector === 'plate')
        made.push(m)
      }
    newBatch(d, made, true)
    assert.equal(d.media.filter((m) => m.batch === batch && m.status === 'producing').length, made.length)
    assert.equal(d.jobs.filter((j) => j.kind === 'master' && j.mid === batch).length, 1)
    assert.throws(() => newBatch(d, made, true))
    assert.throws(() => newBatch(d, [], false))
  }
  verifySnapshot(d)
})
test('迁移旧工作区保留历史，自动排期需显式启用', () => {
  const data = current()
  delete data.plan
  const old = upgrade(data)
  assert.equal(old.plan.rules.mobile.enabled, false)
  assert.equal(old.plan.rules.plate.enabled, false)
  assert.equal(old.tasks.length, demo.tasks.length)
  const legacy = structuredClone(demo)
  delete legacy.plan
  legacy.schema = 1
  legacy.tasks = legacy.tasks.filter((t) => t.status === 'published')
  legacy.media = legacy.media.filter((m) => legacy.tasks.some((t) => t.mid === m.id))
  legacy.runs = []
  legacy.jobs = []
  const upgraded = upgrade(legacy)
  verifySnapshot(upgraded)
  assert.equal(upgraded.tasks.length, legacy.tasks.length)
  assert.equal(upgraded.tasks[0].proof, legacy.tasks[0].proof)
})
test('覆盖本月与跨月汇总，直播不混入图文发布量', () => {
  for (const k of ['mobile', 'plate']) {
    const jobs = demo.tasks.filter((t) => t.sector === k && t.published >= day(Date.now(), -29))
    const live = jobs.filter((t) => isLive(demo.media.find((m) => m.id === t.mid)))
    assert.ok(live.length > 0)
    assert.ok(live.length < jobs.length)
    assert.ok(jobs.some((t) => !t.feedback))
    assert.ok(jobs.some((t) => t.feedback?.valid === 0))
  }
})

import { sections, spoken } from '../src/script.ts'
import { favorite } from '../src/flow.ts'
test('分镜和直播提词能提取台词，保留用户自由编辑的正文', () => {
  const make = (p, f) => compose('mobile', topics.mobile[1], p, f, [], uid())
  const cuts = make('视频号', '视频分镜'),
    live = make('抖音直播', '直播提纲'),
    video = make('抖音', '口播脚本')
  assert.equal(sections(cuts).length, 5)
  assert.equal(sections(live).length, 4)
  assert.equal(sections(video).length, 6)
  assert.ok(spoken(cuts).includes('8888'))
  assert.ok(!spoken(cuts).includes('镜头 01'))
  assert.ok(spoken(live).includes('欢迎'))
  assert.ok(!spoken(video).includes('字幕提示'))
  const hand = { ...video, body: '自己写的开场\n\n自己写的讲解' }
  assert.equal(spoken(hand), hand.body)
  assert.deepEqual(sections(hand), [])
})
test('销售答复按成员收藏，限制未确认资料、非销售岗位和跨业务引用', () => {
  const d = current(),
    s = d.sources.find((s) => s.verified && s.kind === '客户常问')
  favorite(d, 'sales0', s.id)
  const a = d.members.find((p) => p.id === 'sales0'),
    b = d.members.find((p) => p.id === 'sales1')
  assert.deepEqual(a.favorites, [s.id])
  assert.ok(!b.favorites)
  assert.throws(() => favorite(d, 'lin', s.id))
  assert.throws(() => favorite(d, 'sales1', d.sources.find((s) => !s.verified).id))
  favorite(d, 'sales0', s.id)
  assert.deepEqual(a.favorites, [])
  const m = compose('plate', topics.plate[0], '小红书', '图文笔记', [s.id], uid())
  assert.throws(() => newBatch(d, [m], true), /参考资料/)
})

import { verifySnapshot } from '../src/backup.ts'
test('导入前验证整份备份，拒绝错配的账号、稿件、记录、岗位与资料', () => {
  assert.doesNotThrow(() => verifySnapshot(current()))
  for (const change of [
    (d) => d.accounts.splice(0, 1),
    (d) => (d.tasks[0].mid = 'missing'),
    (d) => d.tasks.push({ ...d.tasks[0], id: uid() }),
    (d) => (d.media[0].cover.art = 200),
    (d) => (d.media[0].sourceIds = [d.sources.find((s) => s.sector !== d.media[0].sector).id]),
    (d) => (d.media[0].log = [{ by: '管理员' }]),
    (d) => (d.sources[0].kind = '未知分类'),
    (d) => (d.members[0].role = '无效岗位'),
    (d) => (d.runs[0].bot = 888),
    (d) => (d.tasks.find((t) => t.feedback).feedback.valid = -1),
  ]) {
    const d = current()
    change(d)
    assert.throws(() => verifySnapshot(d))
  }
})
