import { platformProfiles, sectors } from '../model.ts'
import {
  agents,
  defaultPrompt,
  inputRows,
  isPlatform,
  isRunnable,
  presets,
  sources,
  promptName,
} from './catalog.ts'
import type { Material, Parameters } from './catalog.ts'
import { checkFlow, defaultFlow, describe, dimensions, keywords, nodeName, related } from './workflow.ts'
import type { Flow, Node } from './workflow.ts'

export type Status = '成功' | '失败' | '已停止' | '运行中' | '已暂停'
export type Step = {
  name: string
  detail: string
  count: number
  ms: number
  keys?: number[]
  dropped?: [number, string][]
  reused?: boolean
}
export type Output = {
  title: string
  content: string
  origin: Material
  score?: number
  reasons: string[]
  row?: number
}
type Draft = Pick<Output, 'title' | 'content' | 'row'>
type Attempt = { ms: number; error?: string }
export interface Run {
  id: string
  start: number
  sample: boolean
  previous?: string
  params: Parameters
  raw: Material[]
  request: string
  response: Output[]
  steps: Step[]
  error?: string
  stoppedAt?: number
  inputTokens: number
  outputTokens: number
  attempts?: Attempt[]
  generated?: Draft[]
  waiting?: boolean
  pauseTime?: number
  replay?: { id: string; from: number }
  group?: string
  variant?: 'A' | 'B'
  queuedAt?: number
  scheduled?: string
}

export function validateInput(p: Parameters) {
  if (!isRunnable(p.model)) return '请选择已启用的语言模型。'
  if (!p.sources.length && !p.material.trim()) return '请勾选至少一个来源，或填写输入资料。'
  if (p.material.length > 1200 || p.material.split(/\r?\n/).filter((t) => t.trim()).length > 12)
    return '输入资料最多 12 行，共 1200 个字。'
  if (!p.prompt.text.trim() || p.prompt.text.length > 1600) return '请填写提示词，最多 1600 个字。'
  return p.flow ? checkFlow(p.flow) : ''
}

export function scoreFor(p: Parameters, row: Material) {
  const { source, text } = row
  const demand = source === '客户常问' ? 35 : source === '手动输入' ? 33 : 30
  const match = related(p.sector, text)
  const clarity = text.match(/怎么|哪|如何|为什么|多久|什么|需要|[?？]/)?.[0]
  const concrete = text.match(/[0-9]+|门店|家庭|纪念日|异地|线上|新能源|出差|客服|办理/)?.[0]
  const base = [demand / 35, match ? 1 : 0.6, clarity ? 1 : 0.6, concrete ? 1 : 2 / 3]
  const evidence = [
    source,
    match ? '命中业务词「' + match + '」' : '未命中业务关键词',
    clarity ? '有明确提问「' + clarity + '」' : '缺少明确提问',
    concrete ? '包含场景或数字「' + concrete + '」' : '缺少具体场景',
  ]
  const weights = p.flow?.weights ?? defaultFlow().weights
  const scores = weights.map((w, i) => Math.round(w * base[i]))
  return {
    score: scores.reduce((a, b) => a + b, 0),
    reasons: dimensions.map((name, i) => name + ' ' + scores[i] + '/' + weights[i] + ' · ' + evidence[i]),
  }
}
function outputFor(p: Parameters, row: Material): Output {
  const { agent, model, prompt } = p
  const { text, angle, source, check } = row
  const list = /清单|分点/.test(prompt.text)
  const question = /问句|提问式/.test(prompt.text)
  const short = /精简|简短/.test(prompt.text) || model.style === '精简'
  const topic = angle.replace(/[。？?!！]+$/, '')
  const title = question ? topic + '？' : list ? '核对清单｜' + topic : topic
  const detail = short
    ? ''
    : model.style === '深入'
      ? '\n\n延伸问题\n如果条件发生变化，你会优先保留哪一项需求？先记录取舍原因，再做决定。'
      : ''
  if (agent === '市场情报') {
    const content = short
      ? check
      : list
        ? '1. 明确需求：' + text + '\n2. 核对条件：' + check
        : '从「' + text + '」切入。' + check
    return { title, content: content + detail, origin: row, ...scoreFor(p, row) }
  }
  if (isPlatform(agent)) {
    const profile = platformProfiles[agent]
    const video = agent === '抖音' || agent === '视频号'
    const outline = video
      ? ['镜头一 · ' + profile.opening, '镜头二 · ' + text, '口播 · ' + check, '收尾 · ' + profile.cta]
      : [
          '封面 · ' + title,
          '正文 · ' + profile.opening + '\n' + text + '\n' + check,
          '配图 · ' + profile.image,
          '互动 · ' + profile.cta,
        ]
    return {
      title,
      origin: row,
      content: (short ? [outline[0], check] : outline).join('\n\n') + detail,
      reasons: [profile.focus, video ? profile.video : profile.image, '仅模拟文案，未生成媒体文件。'],
    }
  }
  const lines = list
    ? ['1. 客户问题：' + text, '2. 选择角度：' + topic, '3. 核对办法：' + check]
    : [
        '如果你也在考虑「' + text + '」，可以先把自己最常遇到的情况写下来。',
        '围绕「' + topic + '」，把期望和实际条件分开记录。' + check,
        '做决定前，请在同一组条件下对照备选方案，保留核实资料。',
      ]
  return {
    title,
    origin: row,
    content: (short ? [text, check] : lines).join('\n\n') + detail,
    reasons: [
      '目标读者：关注' + sectors[p.sector] + '的用户',
      '稿件依据：' + source,
      '发布前核对事实与适用范围。',
    ],
  }
}

const tokens = (text: string) => Math.ceil(text.replace(/[ -~]/g, '').length * 1.4 + text.length * 0.3)
export const makeId = () => 'DBG-' + crypto.randomUUID().replaceAll('-', '').slice(0, 12).toUpperCase()

export function matchesRun(run: Run, query: string, now: number) {
  const q = query.trim().toLowerCase()
  if (!q) return true
  const p = run.params
  const fields = [
    run.id,
    p.agent + ' Agent',
    p.model.name,
    p.model.code,
    p.material,
    ...run.raw.map((r) => r.text),
  ]
  if (inspect(run, now).status === '成功') fields.push(...run.response.map((item) => item.title))
  return fields.some((value) => value.toLowerCase().includes(q))
}

export const flowOf = (r: Run): Flow => r.params.flow ?? defaultFlow()
export const modelStep = (r: Run) => flowOf(r).nodes.length - 2
export const duration = (r: Run) => r.steps.reduce((t, s) => t + s.ms, 0)
export const offset = (r: Run, i: number) => r.steps.slice(0, i).reduce((t, s) => t + s.ms, 0)
export const finish = (r: Run) => r.start + (r.pauseTime ?? 0) + duration(r)
const normal = (s: string) => s.replace(/\s+/g, ' ').trim()

// Row numbers are stable even after cleaning, sorting, filtering and replay.
export function materialAt(run: Run, index: number, key: number) {
  const row = run.raw[key]
  const cleaned = flowOf(run)
    .nodes.slice(0, index + 1)
    .some((n) => n.kind === 'clean' && !n.off && n.value !== 'trim')
  return cleaned ? { ...row, text: normal(row.text) } : row
}

function transform(n: Node, keys: number[], r: Run, i: number) {
  const seen = new Map<string, number>()
  const dropped: [number, string][] = []
  const terms = keywords(n.value)
  const kept = keys.filter((k) => {
    const { text } = materialAt(r, i, k)
    let reason = ''
    if (n.kind === 'dedupe') {
      const token = n.value === 'exact' ? text : text.replace(/[\s，。！？,.?!]/g, '').toLowerCase() || text
      if (seen.has(token)) reason = '与 #' + (seen.get(token)! + 1) + ' 重复'
      else seen.set(token, k)
    } else if (n.kind === 'clean' && !text) reason = '正文为空'
    else if (n.kind === 'relate' && n.value === 'strict' && !related(r.params.sector, text))
      reason = '未命中' + sectors[r.params.sector] + '关键词'
    else if (n.kind === 'filter' || n.kind === 'exclude') {
      const hit = terms.find((t) => text.toLowerCase().includes(t))
      if (n.kind === 'filter' && !hit) reason = '未包含指定词'
      if (n.kind === 'exclude' && hit) reason = '命中排除词「' + hit + '」'
    } else if (n.kind === 'take' && keys.indexOf(k) >= Number(n.value)) reason = '超出前 ' + n.value + ' 条'
    if (reason) dropped.push([k, reason])
    return !reason
  })
  return { kept, dropped }
}

export function renderPrompt(p: Parameters, rows: Material[]) {
  const material = rows.map((r) => '[' + r.source + '] ' + r.text).join('\n')
  return (
    p.prompt.text.replace(/\{\{业务线\}\}/g, sectors[p.sector]).replace(/\{\{资料\}\}/g, () => material) +
    (p.prompt.text.includes('{{资料}}') ? '' : '\n\n' + material)
  )
}
function generate(r: Run, keys: number[], i: number) {
  const p = r.params,
    f = flowOf(r)
  const rows = keys.map((k) => materialAt(r, i, k))
  r.request = renderPrompt(p, rows)
  const limit =
    f.limit ||
    Number(p.prompt.text.match(/(?:生成|输出|保留)\s*([1-9]|1[0-2])\s*(?:条|个|篇|份)/)?.[1]) ||
    (p.agent === '市场情报' ? { 精简: 2, 均衡: 4, 深入: 6 }[p.model.style] : 1)
  const choices = rows.map((row, index) => ({
    ...outputFor({ ...p, flow: undefined }, row),
    row: keys[index],
  }))
  choices.sort(
    (a, b) =>
      Number(b.origin.source === '手动输入') - Number(a.origin.source === '手动输入') ||
      (b.score ?? 0) - (a.score ?? 0),
  )
  const drafts = choices.slice(0, limit).map(({ row, title, content }) => ({ row, title, content }))
  const used = tokens(JSON.stringify(drafts))
  const ms = 430 + Math.round(used * 0.48)
  r.attempts = []
  r.inputTokens = tokens(r.request)
  for (let a = 0; a <= f.retries; a++) {
    if (p.fault === 'always' || (p.fault === 'once' && a === 0) || ms > f.timeout) {
      r.attempts.push({ ms: f.timeout, error: 'TIMEOUT' })
      if (a === f.retries) r.error = '模拟响应超时，已尝试 ' + (a + 1) + ' 次。请检查故障注入和超时设置。'
    } else if (used > f.budget) {
      r.outputTokens = f.budget
      r.attempts.push({ ms: 430 + Math.round(f.budget * 0.48), error: 'TOKEN_LIMIT' })
      r.error = '模拟返回超过 ' + f.budget + ' Token 上限，结构不完整。请减少生成条数或调高输出上限。'
      break
    } else {
      r.attempts.push({ ms })
      r.outputTokens = used
      r.generated = drafts
      break
    }
  }
  return r.attempts.reduce((sum, a) => sum + a.ms, 0)
}

export function scored(r: Run): Output[] {
  if (!r.generated) return r.response
  return r.generated.map((d) => {
    const origin = materialAt(r, modelStep(r), d.row!)
    const basis =
      r.params.agent === '市场情报'
        ? scoreFor(r.params, origin)
        : { reasons: outputFor(r.params, origin).reasons }
    return { ...d, origin, ...basis }
  })
}
type Options = {
  start?: number
  id?: string
  previous?: string
  sample?: boolean
  timeout?: boolean
  until?: number
  breakpoints?: boolean
  reuse?: { run: Run; from: number; resume?: boolean }
  group?: string
  variant?: 'A' | 'B'
}
// Reuse is restricted to a completed, unchanged prefix. A new branch has its own
// clock and never charges for an earlier call when replaying only the review.
function seed(r: Run, reuse: NonNullable<Options['reuse']>, now: number) {
  const { run: old, from, resume } = reuse
  const f = flowOf(r),
    oldFlow = flowOf(old)
  const p = old.params,
    q = r.params
  const invalid =
    from < 1 ||
    from > old.steps.length ||
    from >= f.nodes.length ||
    from > inspect(old, now).steps.filter((x) => x.state === '成功').length ||
    !old.steps[from - 1]?.keys ||
    p.agent !== q.agent ||
    p.sector !== q.sector ||
    p.material !== q.material ||
    p.inputTitle !== q.inputTitle ||
    p.sources.join() !== q.sources.join() ||
    JSON.stringify(oldFlow.nodes.slice(0, from)) !== JSON.stringify(f.nodes.slice(0, from))
  if (invalid) throw Error('上游参数发生变化，请从头开始调试。')
  r.raw = structuredClone(old.raw)
  r.steps = structuredClone(old.steps.slice(0, from))
  if (resume) {
    r.start = old.start
    r.pauseTime = now - old.start - duration(old)
    r.id = old.id
    r.previous = old.previous
    r.replay = old.replay
    r.queuedAt = old.queuedAt
    r.scheduled = old.scheduled
  } else {
    r.replay = { id: old.id, from }
    r.previous = old.id
    r.steps.forEach((s) => {
      s.ms = 0
      s.reused = true
    })
  }
  if (from > modelStep(old)) {
    if (
      JSON.stringify(p.model) !== JSON.stringify(q.model) ||
      p.prompt.text !== q.prompt.text ||
      p.prompt.version !== q.prompt.version ||
      p.fault !== q.fault ||
      (['budget', 'timeout', 'limit', 'retries'] as const).some((k) => oldFlow[k] !== f[k])
    )
      throw Error('模型或生成配置已改变，请从模型节点开始调试。')
    r.generated = structuredClone(old.generated)
    r.request = old.request
    if (resume) {
      r.attempts = old.attempts
      r.inputTokens = old.inputTokens
      r.outputTokens = old.outputTokens
    }
  }
}

// Only execute up to the next breakpoint. Downstream nodes are evaluated on
// continuation, so a stopped single-step run never even builds the model request.
export function simulate(p: Parameters, options: Options = {}): Run {
  const issue = validateInput(p)
  if (issue) throw new Error(issue)
  const f = p.flow ?? defaultFlow()
  const now = options.start ?? Date.now()
  const r: Run = {
    id: options.id ?? makeId(),
    start: now,
    sample: !!options.sample,
    previous: options.previous,
    params: structuredClone({ ...p, flow: f, fault: options.timeout ? 'always' : p.fault }),
    raw: inputRows(p),
    request: '',
    response: [],
    steps: [],
    inputTokens: 0,
    outputTokens: 0,
    group: options.group,
    variant: options.variant,
  }
  if (options.reuse) seed(r, options.reuse, now)
  let keys = r.steps.at(-1)?.keys ?? r.raw.map((_, k) => k)
  for (let i = r.steps.length; i < f.nodes.length; i++) {
    const n = f.nodes[i]
    const s: Step = { name: nodeName(n, p.agent), detail: describe(n, f, p.agent), count: 0, ms: 240 }
    if (n.off) s.ms = 0
    else if (n.kind === 'source') {
      s.ms += keys.length * 15
      s.detail = [...new Set(r.raw.map((row) => row.source))].join('、')
    } else if (n.kind === 'generate') {
      s.ms = generate(r, keys, i)
      const used = r.generated?.map((x) => x.row!) ?? []
      if (!r.error)
        s.dropped = keys.filter((x) => !used.includes(x)).map((k) => [k, '受生成条数限制，未选用'])
      keys = used
      s.detail = r.error
        ? r.attempts!.at(-1)!.error!
        : p.model.name + ' · Prompt ' + promptName(p.prompt) + (r.attempts!.length > 1 ? ' · 重试成功' : '')
    } else if (n.kind === 'review') {
      const rows = scored(r)
      const pass = (o: Output) => o.score == null || o.score >= f.threshold
      r.response = rows.filter(pass)
      keys = r.response.map((x) => x.row!)
      s.dropped = rows
        .filter((o) => !pass(o))
        .map((o) => [o.row!, o.score + ' 分，低于 ' + f.threshold + ' 分'])
      s.ms = 310
      s.detail += s.dropped.length ? ' · 未通过 ' + s.dropped.length + ' 条' : ''
    } else {
      const result = transform(n, keys, r, i)
      keys = result.kept
      s.dropped = result.dropped
      s.ms = n.kind === 'relate' ? 420 + keys.length * 12 : n.kind === 'dedupe' ? 320 : 260
      if (s.dropped.length) s.detail += ' · 过滤 ' + s.dropped.length + ' 条'
      if (!keys.length) r.error = '资料全部被「' + s.name + '」过滤。请放宽条件或更换输入后重试。'
    }
    s.keys = keys
    s.count = keys.length
    r.steps.push(s)
    if (r.error) break
    if (i < f.nodes.length - 1 && ((options.breakpoints && n.pause) || i === options.until)) {
      r.waiting = true
      break
    }
  }
  return r
}

export function stopRun(r: Run, now: number) {
  const view = inspect(r, now)
  if (view.status !== '运行中' && view.status !== '已暂停') return r
  const m = view.steps[modelStep(r)]
  const hasReturn = m.state === '成功'
  return {
    ...r,
    stoppedAt: now,
    response: [],
    error: undefined,
    generated: hasReturn ? r.generated : undefined,
    request: view.requested || m.reused ? r.request : '',
    inputTokens: view.requested ? r.inputTokens : 0,
    outputTokens: view.output,
    attempts: r.attempts?.slice(0, view.calls.length),
    steps: r.steps.map((s, i) =>
      view.steps[i].state === '成功' ? s : { name: s.name, ms: s.ms, detail: '', count: 0 },
    ),
  }
}

export function continueRun(run: Run, now: number, single = false) {
  if (inspect(run, now).status !== '已暂停') throw Error('请先等待执行暂停。')
  return simulate(run.params, {
    start: now,
    reuse: { run, from: run.steps.length, resume: true },
    breakpoints: true,
    until: single ? run.steps.length : undefined,
  })
}

export function inspect(run: Run, now: number) {
  const total = duration(run)
  const elapsed = Math.min(total, Math.max(0, (run.stoppedAt ?? now) - run.start - (run.pauseTime ?? 0)))
  const status: Status =
    run.stoppedAt != null && (elapsed < total || run.waiting)
      ? '已停止'
      : elapsed >= total
        ? run.error
          ? '失败'
          : run.waiting
            ? '已暂停'
            : '成功'
        : '运行中'
  const f = flowOf(run)
  let time = 0
  const steps = f.nodes.map((n, i) => {
    const step = run.steps[i]
    const before = time
    time += step?.ms ?? 0
    const done = !!step && elapsed >= time
    const active = !!step && elapsed >= before && !done
    const state = done
      ? run.error && i === run.steps.length - 1
        ? '失败'
        : '成功'
      : active
        ? status
        : '等待'
    return {
      name: step?.name ?? nodeName(n, run.params.agent),
      detail: done ? step.detail : describe(n, f, run.params.agent),
      reused: !!step?.reused,
      off: !!n.off,
      state,
      ms: Math.max(0, Math.min(step?.ms ?? 0, elapsed - before)),
      count: done ? step.count : 0,
    }
  })
  const m = steps[modelStep(run)]
  const requested = m.state !== '等待' && !m.reused
  const model = run.params.model
  let remaining = m.ms
  const calls = requested
    ? (
        run.attempts ?? [{ ms: run.steps[modelStep(run)].ms, error: run.error ? 'TIMEOUT' : undefined }]
      ).flatMap((a, i) => {
        if (remaining < 0 || (!remaining && i > 0 && m.state !== '运行中' && m.state !== '已停止')) return []
        const done = remaining >= a.ms
        const ms = Math.min(a.ms, remaining)
        remaining -= a.ms
        const input = run.inputTokens
        const output = done && (!a.error || a.error === 'TOKEN_LIMIT') ? run.outputTokens : 0
        const cost = (input * model.inputRate + output * model.outputRate) / 1000000
        const state: Status = done ? (a.error ? '失败' : '成功') : m.state === '已停止' ? '已停止' : '运行中'
        return [
          { id: run.id + '-' + (i + 1), ms, input, output, cost, state, error: done ? a.error : undefined },
        ]
      })
    : []
  const input = calls.reduce((s, a) => s + a.input, 0)
  const output = calls.reduce((s, a) => s + a.output, 0)
  const cost = calls.reduce((s, a) => s + a.cost, 0)
  return { status, steps, elapsed, total, input, output, tokens: input + output, cost, requested, calls }
}

export function nodeSnapshot(run: Run, i: number, now: number) {
  const view = inspect(run, now),
    step = view.steps[i]
  if (!step || step.state === '等待') return null
  const f = flowOf(run),
    n = f.nodes[i]
  const rows = (k: number) =>
    (run.steps[k]?.keys ?? []).map((key) => ({
      id: key + 1,
      ...materialAt(run, k, key),
      keyword:
        f.nodes[k].kind === 'relate'
          ? (related(run.params.sector, materialAt(run, k, key).text) ?? null)
          : undefined,
    }))
  const old = !run.params.flow
  const input =
    i === 0
      ? { sector: sectors[run.params.sector], sources: run.params.sources, material: run.params.material }
      : n.kind === 'review'
        ? (run.generated ?? run.response)
        : n.kind === 'generate'
          ? { model: run.params.model.code, prompt: run.request, budget: old ? undefined : f.budget }
          : old
            ? undefined
            : rows(i - 1)
  const output =
    step.state !== '成功'
      ? undefined
      : n.kind === 'review'
        ? run.response
        : n.kind === 'generate'
          ? (run.generated ?? run.response)
          : old
            ? i === 0
              ? run.raw
              : undefined
            : rows(i)
  const dropped =
    step.state === '成功' || step.state === '失败'
      ? run.steps[i].dropped?.map(([id, reason]) => ({ id: id + 1, text: run.raw[id].text, reason }))
      : undefined
  return {
    node: n,
    step,
    input,
    output,
    dropped,
    legacy: !run.params.flow,
    error: step.state === '失败' ? run.error : undefined,
  }
}
// Only expose finished results and errors, even on cancellation and partial execution.
export function trace(run: Run, now: number) {
  const view = inspect(run, now)
  return {
    id: run.id,
    previous: run.previous,
    group: run.group,
    variant: run.variant,
    sample: run.sample,
    start: new Date(run.start).toISOString(),
    status: view.status,
    durationMs: view.elapsed,
    parameters: run.params,
    raw: run.raw,
    replay: run.replay,
    steps: view.steps.map((s, i) =>
      s.state === '等待' ? { name: s.name, state: s.state } : { ...s, snapshot: nodeSnapshot(run, i, now) },
    ),
    prompt: view.requested || view.steps[modelStep(run)]?.reused ? run.request : null,
    response: view.status === '成功' ? run.response : [],
    error: view.status === '失败' ? run.error : undefined,
    calls: view.calls,
    estimate: { inputTokens: view.input, outputTokens: view.output, costCny: view.cost },
  }
}

export function examples(anchor: number) {
  const result: Run[] = []
  const volumes = [10, 14, 9, 18, 13, 20, 15, 12, 19, 11, 16, 22, 14, 18]
  for (let day = 0; day < volumes.length; day++) {
    const count = volumes[day]
    for (let i = 0; i < count; i++) {
      const n = result.length
      const when = new Date(anchor)
      when.setDate(when.getDate() - day)
      if (day > 0) when.setHours(21, 40, 0, 0)
      const span = day
        ? 13 * 3600000
        : Math.min(11 * 3600000, (when.getHours() * 60 + when.getMinutes()) * 60000)
      const start = when.getTime() - Math.round((span * (i + 0.035)) / count) - 12000 - i
      const agent = agents[[0, 1, 3, 2, 0, 4, 5, 1, 3, 0, 5, 2, 4][n % 13]]
      const params: Parameters = {
        agent,
        sector: n % 4 === 3 ? 'plate' : 'mobile',
        sources: sources.filter((_, k) => k !== n % 5),
        material: '',
        model: presets[[0, 1, 0, 2, 0, 1, 2, 0, 1, 0, 0][n % 11]],
        prompt: defaultPrompt(agent),
      }
      result.push(
        simulate(params, {
          id: 'EX-' + start.toString(36).toUpperCase(),
          start,
          sample: true,
          timeout: n % 23 === 3,
        }),
      )
    }
  }
  return result
}
