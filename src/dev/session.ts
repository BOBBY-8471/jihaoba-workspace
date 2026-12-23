import { defaultPrompt, isRunnable, presets } from './catalog.ts'
import type { Agent, Model, Prompt, Parameters } from './catalog.ts'
import { continueRun, finish, inspect, makeId, simulate, validateInput } from './engine.ts'
import type { Run } from './engine.ts'
import { defaultFlow, defaultProfile } from './workflow.ts'
import type { Flow, Profile } from './workflow.ts'

export const maxRuns = 100
export type Dataset = Pick<Parameters, 'sector' | 'sources' | 'material' | 'originId' | 'inputTitle'> & {
  id: string
  name: string
  date: number
}
export interface Job {
  id: string
  params: Parameters
  created: number
  due: number
  every: number
  paused?: boolean
  previous?: string
}
export interface Data {
  models: Model[]
  defaultId: string
  prompts: Partial<Record<Agent, Prompt[]>>
  profiles: Partial<Record<Agent, Profile>>
  flows: Partial<Record<Agent, Flow[]>>
  history: Run[]
  queue: Job[]
  queuePaused: boolean
  datasets: Dataset[]
  resolved: string[]
  showExamples: boolean
  anchor: number
  dark: boolean
}
export function defaults(): Data {
  return {
    models: presets,
    defaultId: presets[0].id,
    prompts: {},
    history: [],
    showExamples: true,
    anchor: Date.now(),
    dark: false,
    profiles: {},
    flows: {},
    queue: [],
    queuePaused: false,
    datasets: [],
    resolved: [],
  }
}
export const versions = (data: Data, agent: Agent) => data.prompts[agent] ?? [defaultPrompt(agent)]
export const revisions = (data: Data, agent: Agent) => data.flows[agent] ?? [defaultFlow()]
export const profile = (data: Data, agent: Agent) => data.profiles[agent] ?? defaultProfile()
export function inputsFor(data: Data, agent: Agent): Parameters {
  const cfg = profile(data, agent)
  const prompts = versions(data, agent)
  return {
    agent,
    sector: cfg.sector,
    sources: cfg.sources,
    material: '',
    model:
      data.models.find((m) => m.id === cfg.modelId && isRunnable(m)) ??
      data.models.find((m) => m.id === data.defaultId)!,
    prompt: prompts.find((p) => p.version === cfg.prompt) ?? prompts[0],
    flow: revisions(data, agent)[0],
  }
}
export function runnableIssue(data: Data, p: Parameters) {
  if (!profile(data, p.agent).enabled) return p.agent + ' Agent 已停用，请先在 Agent 管理中启用。'
  if (!data.models.some((m) => isRunnable(m) && m.id === p.model.id))
    return '原模型已停用或删除，请切换模型。'
  return validateInput(p)
}

export function makeJob(params: Parameters, due = Date.now(), every = 0, previous?: string): Job {
  return {
    id: makeId().replace('DBG', 'JOB'),
    params: structuredClone(params),
    created: Date.now(),
    due,
    every,
    previous,
  }
}
export const isActive = (run: Run, now: number) => run.stoppedAt == null && finish(run) > now
export function append(history: Run[], ...runs: Run[]) {
  const next = [...runs, ...history]
  // Never evict an active or paused job to make space for later runs.
  while (next.length > maxRuns) {
    let last = next.length - 1
    while (last >= 0 && (isActive(next[last], Date.now()) || (next[last].waiting && !next[last].stoppedAt)))
      last--
    if (last < 0) break
    next.splice(last, 1)
  }
  return next
}

export function dispatchJob(data: Data, now: number) {
  if (data.queuePaused || !data.queue.length || data.history.some((r) => isActive(r, now))) return data
  const job = data.queue.find((j) => !j.paused && j.due <= now && !runnableIssue(data, j.params))
  if (!job) return data
  const run = simulate(job.params, {
    start: now,
    previous: job.previous,
    id: job.id.replace('JOB', 'DBG') + (job.every ? '-' + job.due.toString(36) : ''),
  })
  run.queuedAt = job.created
  run.scheduled = job.id
  const queue = data.queue.filter((j) => j !== job)
  if (job.every) {
    // Missed intervals coalesce into a single run when the browser is reopened.
    const due = job.due + (Math.floor((now - job.due) / job.every) + 1) * job.every
    queue.push({ ...job, due, created: now })
  }
  return { ...data, history: append(data.history, run), queue }
}
export function resumeJob(data: Data, id: string, now: number, single: boolean) {
  return {
    ...data,
    history: data.history.map((r) =>
      r.id === id && inspect(r, now).status === '已暂停' ? continueRun(r, now, single) : r,
    ),
  }
}
