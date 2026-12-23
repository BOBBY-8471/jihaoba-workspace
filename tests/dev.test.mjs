import { test } from 'node:test'
import assert from 'node:assert/strict'
import { agents, defaultPrompt, presets, sources, validateModel } from '../src/dev/catalog.ts'
import { duration, examples, inspect, matchesRun, simulate, trace } from '../src/dev/engine.ts'

const input = () => ({
  agent: '市场情报',
  sector: 'mobile',
  sources: [...sources],
  material: '',
  model: { ...presets[0] },
  prompt: defaultPrompt('市场情报'),
})
const now = new Date(2026, 11, 23, 14).getTime()

test('调试沙盒 · 六个 Agent 支持两条独立业务线，来源、评分和费用可追溯', () => {
  const ids = new Set()
  for (const agent of agents)
    for (const sector of ['mobile', 'plate']) {
      const r = simulate({ ...input(), agent, sector, prompt: defaultPrompt(agent) }, { start: now })
      ids.add(r.id)
      const v = inspect(r, now + duration(r))
      assert.equal(v.status, '成功')
      assert.ok(v.steps.every((step) => step.state === '成功'))
      assert.equal(v.steps[0].count, r.raw.length)
      assert.equal(v.steps[2].count, r.raw.length - 1)
      assert.equal(v.steps[5].count, r.response.length)
      assert.ok(r.request.includes(sector === 'mobile' ? '手机靓号' : '车牌靓号'))
      assert.doesNotMatch(r.request, /\{\{资料\}\}/)
      assert.equal(
        r.raw.some((row) => row.text.includes(sector === 'mobile' ? '车牌' : '手机号码')),
        false,
      )
      assert.equal(v.cost, (r.inputTokens * 2 + r.outputTokens * 8) / 1000000)
      for (const o of r.response) {
        assert.ok(o.content && r.raw.some((row) => row.text === o.origin.text))
        if (agent === '市场情报') {
          assert.ok(o.score <= 100)
          assert.equal(
            o.score,
            o.reasons.reduce((sum, s) => sum + Number(s.match(/(\d+)\//)[1]), 0),
          )
        }
      }
      assert.ok(matchesRun(r, r.response[0].title, now + duration(r)))
    }
  assert.equal(ids.size, 12)
})
test('调试沙盒 · 前一版参数不会被更改，修改策略和提示词能改变输出', () => {
  const p = input()
  const a = simulate(p)
  p.model.inputRate = 99
  p.model.style = '深入'
  p.prompt = { version: 2, text: '列一份清单，只生成 2 条。' }
  const b = simulate(p, { previous: a.id })
  assert.equal(a.params.model.inputRate, 2)
  assert.equal(a.params.prompt.version, 1)
  assert.equal(a.response.length, 4)
  assert.equal(b.previous, a.id)
  assert.equal(b.response.length, 2)
  assert.match(b.response[0].title, /清单/)
  assert.match(b.response[0].content, /延伸问题/)
  assert.ok(b.request.includes(b.raw[0].text))
})
test('调试沙盒 · 自定义资料、去重、输入限制与模型校验', () => {
  const p = { ...input(), sources: [], material: '测试工作号码怎么选？\n\n测试工作号码怎么选' }
  const r = simulate(p)
  assert.equal(r.response.length, 1)
  assert.equal(r.raw.length, 2)
  assert.equal(r.response[0].origin.source, '手动输入')
  assert.throws(() => simulate({ ...p, material: ' ' }), /来源/)
  assert.throws(() => simulate({ ...p, material: '资料\n'.repeat(13) }), /12 行/)
  assert.throws(() => simulate({ ...p, model: { ...p.model, enabled: false } }), /已启用/)
  assert.throws(() => simulate({ ...p, model: { ...presets[3], enabled: true } }), /语言模型/)
  assert.match(validateModel({ ...p.model, id: 'new' }, presets), /已存在/)
  assert.match(validateModel({ ...p.model, enabled: false }, [p.model]), /保留/)
  assert.match(validateModel({ ...p.model, inputRate: NaN }, presets), /单价/)
  assert.match(validateModel({ ...p.model, code: '  ' }, presets), /ID/)
})
test('调试沙盒 · 进度、停止与模拟超时不会导出尚未完成的输出', () => {
  const run = simulate(input(), { start: now })
  const mid = trace(run, now + 450)
  assert.equal(mid.status, '运行中')
  assert.equal(mid.steps[0].state, '成功')
  assert.deepEqual(mid.response, [])
  assert.equal(mid.estimate.inputTokens, 0)
  assert.equal(mid.prompt, null)
  const abort = trace({ ...run, stoppedAt: now + 100 }, now + 60000)
  assert.equal(abort.status, '已停止')
  assert.equal(abort.durationMs, 100)
  assert.equal(abort.estimate.costCny, 0)
  assert.deepEqual(abort.response, [])
  const timeout = simulate(input(), { start: now, timeout: true })
  const failure = trace(timeout, now + 60000)
  assert.equal(failure.status, '失败')
  assert.match(failure.error, /超时/)
  assert.ok(failure.estimate.inputTokens > 0)
  assert.equal(failure.estimate.outputTokens, 0)
  assert.deepEqual(failure.response, [])
})
test('调试沙盒 · 示例记录与本地运行分开，午夜记录也能独立定位', () => {
  for (const t of [now, new Date(2026, 11, 23, 0, 0).getTime()]) {
    const samples = examples(t)
    assert.ok(samples.length > 0)
    assert.equal(samples.length, new Set(samples.map((r) => r.id)).size)
    assert.ok(samples.every((r) => r.sample && r.id.startsWith('EX-') && r.start + duration(r) <= t))
    assert.ok(samples.some((r) => r.error))
    assert.ok(!simulate(input()).sample)
  }
})

import {
  continueRun,
  finish,
  flowOf,
  modelStep,
  nodeSnapshot,
  offset,
  scored,
  stopRun,
} from '../src/dev/engine.ts'
import { defaultFlow, checkFlow, defaultProfile } from '../src/dev/workflow.ts'
import { defaults, dispatchJob, inputsFor, makeJob, resumeJob, runnableIssue } from '../src/dev/session.ts'

test('工作流 · 断点前只执行需要的节点，继续时保留任务和输入，暂停时长不计费', () => {
  const p = { ...input(), flow: defaultFlow() }
  p.flow.nodes[1].pause = true
  p.flow.nodes[4].pause = true
  let r = simulate(p, { start: now, breakpoints: true })
  const id = r.id
  assert.equal(r.steps.length, 2)
  assert.equal(r.request, '')
  assert.equal(r.generated, undefined)
  assert.deepEqual(r.response, [])
  assert.equal(inspect(r, finish(r)).status, '已暂停')
  assert.throws(() => continueRun(r, now), /暂停/)
  const when = finish(r) + 100000
  const next = resumeJob({ ...defaults(), history: [r] }, r.id, when, true).history[0]
  assert.equal(next.id, id)
  assert.equal(next.steps.length, 3)
  assert.equal(next.pauseTime, 100000)
  assert.equal(inspect(next, when).status, '运行中')
  assert.equal(inspect(next, when).elapsed, duration(r))
  r = continueRun(next, finish(next) + 500)
  assert.equal(r.steps.length, 5)
  assert.ok(r.generated.length)
  assert.deepEqual(r.response, [])
  assert.deepEqual(trace(r, finish(r)).response, [])
  assert.equal(nodeSnapshot(r, 5, finish(r)), null)
  const price = inspect(r, finish(r)).cost
  r = continueRun(r, finish(r) + 250)
  assert.equal(inspect(r, finish(r)).status, '成功')
  assert.equal(r.id, id)
  assert.equal(r.pauseTime, 100750)
  assert.equal(inspect(r, finish(r)).cost, price)
  assert.deepEqual(r.response, simulate(p).response)
})

test('工作流 · 过滤、去重顺序和节点停用会改变实际输入，未命中时不会调用模型', () => {
  const flow = defaultFlow()
  flow.nodes.splice(1, 0, { kind: 'take', id: 'sample', value: '2' })
  const p = { ...input(), flow, sources: [], material: '尾号怎么记？\n尾号怎么记\n号码哪个好？' }
  const a = simulate(p, { start: now })
  assert.equal(a.response.length, 1)
  assert.match(nodeSnapshot(a, 3, finish(a)).dropped[0].reason, /#1/)
  assert.equal(nodeSnapshot(a, 1, finish(a)).dropped[0].id, 3)
  flow.nodes.splice(3, 0, ...flow.nodes.splice(1, 1))
  const b = simulate(p)
  assert.equal(b.response.length, 2)
  assert.ok(b.request.includes('号码哪个好'))
  flow.nodes[2].off = true
  assert.equal(simulate(p).steps[2].count, 3)
  flow.nodes.splice(2, 0, { kind: 'filter', id: 'k', value: '没有匹配项' })
  const c = simulate(p, { start: now })
  assert.equal(c.steps.length, 3)
  assert.equal(inspect(c, finish(c)).calls.length, 0)
  assert.equal(inspect(c, finish(c)).status, '失败')
  assert.equal(inspect(c, finish(c)).steps.at(-1).state, '等待')
  assert.equal(nodeSnapshot(c, 2, finish(c)).dropped.length, 3)
  assert.equal(trace(c, now).error, undefined)
  assert.equal(c.request, '')
  assert.match(c.error, /全部/)
  flow.nodes[2].value = '号码'
  const d = simulate(p, { reuse: { run: c, from: 2 }, start: finish(c) + 120 })
  assert.equal(d.response.length, 1)
  assert.equal(d.previous, c.id)
  assert.equal(d.steps[0].ms, 0)
  assert.equal(d.steps[1].reused, true)
  assert.equal(inspect(d, finish(d)).calls.length, 1)
})
test('工作流 · 只重跑评分，保留模型原始返回且不重复计量，旧记录不受影响', () => {
  const before = simulate(input(), { start: now })
  const snapshot = structuredClone(before)
  const flow = structuredClone(flowOf(before))
  flow.weights = [100, 0, 0, 0]
  flow.threshold = 100
  const p = { ...input(), flow }
  const reuse = { run: before, from: modelStep(before) + 1 }
  const options = { reuse, start: finish(before) + 200 }
  const r = simulate(p, options)
  const v = inspect(r, finish(r))
  assert.notEqual(r.id, before.id)
  assert.deepEqual(before, snapshot)
  assert.ok(v.steps.slice(0, -1).every((s) => s.ms === 0 && s.reused))
  assert.equal(v.calls.length, 0)
  assert.equal(v.cost, 0)
  assert.equal(v.tokens, 0)
  assert.deepEqual(r.generated, before.generated)
  assert.ok(scored(r).length > r.response.length)
  assert.ok(r.response.every((o) => o.score === 100))
  assert.equal(nodeSnapshot(r, modelStep(r), finish(r)).output.length, before.response.length)
  assert.ok(nodeSnapshot(r, modelStep(r) + 1, finish(r)).dropped.length > 0)
  assert.throws(() => simulate({ ...p, material: '另一份资料' }, options), /上游/)
  assert.throws(() => simulate({ ...p, model: presets[1] }, options), /模型/)
  assert.throws(() => simulate(p, { ...options, start: before.start }), /上游/)
})
test('工作流 · 模拟首次超时、成功重试与 Token 上限分别计量', () => {
  const flow = { ...defaultFlow(), timeout: 1200, retries: 2 }
  const p = { ...input(), flow, fault: 'once' }
  const r = simulate(p, { start: now })
  const at = now + offset(r, modelStep(r))
  const partial = inspect(r, at + 100)
  assert.equal(partial.calls.length, 1)
  assert.equal(partial.calls[0].state, '运行中')
  assert.equal(partial.calls[0].error, undefined)
  assert.equal(trace(r, at + 100).steps[4].snapshot.output, undefined)
  const v = inspect(r, finish(r))
  assert.equal(v.status, '成功')
  assert.equal(v.calls.length, 2)
  assert.equal(v.calls[0].error, 'TIMEOUT')
  assert.equal(v.calls[0].output, 0)
  assert.equal(v.calls[1].output, r.outputTokens)
  assert.equal(v.input, r.inputTokens * 2)
  assert.equal(
    v.calls.reduce((s, c) => s + c.cost, 0),
    v.cost,
  )
  const a = simulate({ ...p, fault: 'always' })
  assert.equal(inspect(a, finish(a)).calls.length, 3)
  assert.equal(inspect(a, finish(a)).output, 0)
  const b = simulate({ ...p, flow: { ...flow, budget: 64 }, fault: 'none' })
  assert.equal(inspect(b, finish(b)).calls.length, 1)
  assert.equal(inspect(b, finish(b)).output, 64)
  assert.equal(inspect(b, finish(b)).calls[0].error, 'TOKEN_LIMIT')
  assert.deepEqual(b.response, [])
})
test('工作流 · 停止后丢弃尚未到达的模型返回，保留已发生的调用', () => {
  const r = simulate({ ...input(), flow: { ...defaultFlow(), retries: 1 }, fault: 'once' }, { start: now })
  const a = stopRun(r, now + 150)
  assert.equal(a.request, '')
  assert.equal(a.generated, undefined)
  assert.deepEqual(a.response, [])
  assert.equal(inspect(a, finish(a)).status, '已停止')
  assert.equal(inspect(a, finish(a)).tokens, 0)
  assert.equal(nodeSnapshot(a, modelStep(a), finish(a)), null)
  const b = stopRun(r, now + offset(r, modelStep(r)) + 4050)
  assert.equal(inspect(b, finish(b)).status, '已停止')
  assert.equal(inspect(b, finish(b)).calls.length, 2)
  assert.equal(inspect(b, finish(b)).calls[1].state, '已停止')
  assert.equal(b.generated, undefined)
  assert.deepEqual(b.response, [])
  const c = simulate(input(), { until: 2 })
  assert.equal(inspect(stopRun(c, finish(c)), finish(c)).status, '已停止')
})
test('工作流 · 输入约束、停用、提示词固定和模型回退', () => {
  const f = defaultFlow()
  assert.match(checkFlow({ ...f, weights: [100, 1, 1, 1] }), /合计/)
  assert.match(checkFlow({ ...f, threshold: 101 }), /门槛/)
  assert.match(checkFlow({ ...f, limit: 1.1 }), /条数/)
  assert.match(checkFlow({ ...f, budget: NaN }), /Token/)
  assert.match(checkFlow({ ...f, timeout: 2 }), /超时/)
  assert.match(checkFlow({ ...f, nodes: f.nodes.slice(1) }), /入口/)
  const data = defaults()
  data.profiles.市场情报 = { ...defaultProfile(), enabled: false, modelId: presets[1].id, prompt: 1 }
  data.prompts.市场情报 = [{ version: 2, text: '精简' }, defaultPrompt('市场情报')]
  const p = inputsFor(data, '市场情报')
  assert.equal(p.prompt.version, 1)
  assert.equal(p.model.name, presets[1].name)
  assert.match(runnableIssue(data, p), /停用/)
  data.models = data.models.filter((m) => m.id !== p.model.id)
  assert.equal(inputsFor(data, '市场情报').model.id, data.defaultId)
  assert.equal(inputsFor(data, '营销策划').prompt.version, 1)
})
test('调度 · 暂停与相互隔离，定时重开仅补跑一次，保留创建时快照', () => {
  const p = inputsFor(defaults(), '市场情报')
  const set = makeJob(p, now, 300000)
  p.material = '新资料'
  const q = makeJob({ ...p, agent: '营销策划' }, now)
  const data = { ...defaults(), queue: [set, q], queuePaused: true }
  assert.equal(dispatchJob(data, now), data)
  data.queuePaused = false
  assert.equal(dispatchJob(data, now - 200), data)
  const t = now + 1200010
  const a = dispatchJob(data, t)
  assert.equal(a.history[0].params.material, '')
  assert.equal(a.history.length, 1)
  assert.equal(a.queue.at(-1).due, now + 1500000)
  assert.equal(dispatchJob(a, t + 1), a)
  const b = dispatchJob(a, t + 10000)
  assert.equal(b.history.length, 2)
  assert.equal(b.queue.length, 1)
  const c = dispatchJob({ ...data, profiles: { 市场情报: { ...defaultProfile(), enabled: false } } }, t)
  assert.equal(c.history[0].params.agent, '营销策划')
  assert.equal(c.queue[0].id, set.id)
})
