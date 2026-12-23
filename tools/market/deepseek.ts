import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { binary, cli, config, info, plugin, profilePatch, prompt } from './agent.ts'
import { deepSeekKeys } from './keys.ts'
import { clean } from './analysis.ts'
import { taskTools } from './types.ts'
import type { Report } from './types.ts'
import type { RequestData, RequestTool } from './collection.ts'
import type { Delivery } from './analysis.ts'

type EventLine = {
  type: string
  sessionId?: string
  phase?: string
  tool?: string
  callId?: string
  status?: string
  reason?: { kind: string }
  text?: string
  usage?: { inputTokens: number; outputTokens: number }
}

function environment(home: string, key: string) {
  const env: NodeJS.ProcessEnv = {
    DSH_HOME: home,
    DSH_PERMISSION_MODE: 'read-only',
    DSH_TELEMETRY_DISABLED: '1',
    DEEPSEEK_API_KEY: key,
    HOME: home,
    USERPROFILE: home,
  }
  for (const k of ['Path', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'TMPDIR', 'LANG', 'PATHEXT', 'WINDIR'])
    if (process.env[k]) env[k] = process.env[k]
  if (process.platform !== 'win32') env.PATH = process.env.PATH
  return env
}

// Only explicit user runs reach this adapter. Credentials stay in the child's environment.
// Raw model reasoning, provider errors, stderr, and browser state never cross into the report.
export async function runDeepSeek(
  report: Report,
  request: RequestTool,
  signal: AbortSignal,
  persist: () => void,
) {
  const agent = info(),
    key = await deepSeekKeys.load()
  signal.throwIfAborted()
  if (!agent.installed || !key) throw Error('Harness 运行环境或密钥未配置。')
  const trace: NonNullable<Report['model']> = {
    name: agent.model,
    version: agent.version,
    request: prompt(report, agent),
    skills: agent.skills.map((s) => s.title),
    events: [],
  }
  report.model = trace
  persist()
  const started = Date.now()
  const base = tmpdir()
  const dir = mkdtempSync(join(base, 'jhb-market-'))
  const patch = join(dir, 'market.patch.yml')
  const work = join(dir, 'work')
  const home = join(dir, 'dsh')
  const operation = new AbortController()
  const event = (kind: string, detail: string) => {
    if (trace.events.length >= 80) return
    trace.events.push({ at: Date.now(), kind, detail })
    persist()
  }
  const allowed = new Set(taskTools(report.task, !!report.from))
  const inflight = new Set<Promise<void>>()
  let failure: unknown
  try {
    mkdirSync(work)
    mkdirSync(home)
    writeFileSync(patch, profilePatch(pathToFileURL(plugin).href, report))
    signal.throwIfAborted()
    const child = spawn(
      binary,
      [
        cli,
        '--profile',
        config.profile,
        '--patch',
        patch,
        '--json',
        '--permission-mode',
        'read-only',
        '--approval-policy',
        'never',
        '-',
      ],
      {
        cwd: work,
        env: environment(home, key),
        windowsHide: true,
        shell: false,
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      },
    )
    const cancel = () => {
      operation.abort()
      child.kill()
    }
    const closed = once(child, 'close')
      .then(([code]) => code as number | null)
      .catch(() => null)
    const fail = (error: unknown) => {
      failure ??= error
      cancel()
    }
    signal.addEventListener('abort', cancel, { once: true })
    child.stdin!.on('error', () => {})
    child.stderr!.resume()
    child.on('message', (msg: { type?: string; id: number; action: string; data: RequestData }) => {
      if (msg?.type !== 'market.request' || operation.signal.aborted || signal.aborted) return
      const job = (async () => {
        if (
          !Number.isSafeInteger(msg.id) ||
          typeof msg.action !== 'string' ||
          !msg.data ||
          !allowed.has(msg.action.split('.')[0])
        )
          throw Error('Harness 拒绝了任务范围外的采集请求。')
        const result = await request(msg.action, msg.data)
        if (signal.aborted || operation.signal.aborted || !child.connected) return
        child.send({ type: 'market.answer', id: msg.id, result }, (err) => {
          if (err && !signal.aborted) fail(Error('Harness 无法接收采集结果。'))
        })
      })().catch(() => fail(Error('Harness 工具请求与本轮来源或预算不符。')))
      inflight.add(job)
      void job.finally(() => inflight.delete(job))
    })
    const callIds = new Map<string, string>()
    let calls = 0,
      steps = 0,
      completed = 0,
      usageComplete = true,
      input = 0,
      output = 0,
      toolErrors = 0
    const lines = createInterface({ input: child.stdout!, crlfDelay: Infinity })
    lines.on('line', (line) => {
      if (operation.signal.aborted || line.length > 100000) return
      let x: EventLine
      try {
        x = JSON.parse(line)
      } catch {
        return
      }
      if (!x || typeof x.type !== 'string') return
      try {
        if (x.type === 'session' && x.sessionId && /^session-[a-z0-9-]+$/i.test(x.sessionId)) {
          trace.session = x.sessionId
          event('session', '已创建隔离会话')
        } else if (x.type === 'status' && x.phase === 'step_start') {
          if (++steps > (report.from ? 1 : config.budget.steps))
            return fail(Error('Harness 已达到本轮模型步骤上限。'))
          event('step', '模型第 ' + steps + ' 步')
        } else if (x.type === 'status' && x.phase === 'step_end') {
          completed++
          const u = x.usage
          if (!u || !Number.isSafeInteger(u.inputTokens) || !Number.isSafeInteger(u.outputTokens))
            usageComplete = false
          else {
            input += u.inputTokens
            output += u.outputTokens
          }
          event(
            'usage',
            u ? '输入 ' + u.inputTokens + ' · 输出 ' + u.outputTokens + ' Token' : '未返回本步用量',
          )
        } else if (x.type === 'tool_call') {
          if (
            !x.tool ||
            !allowed.has(x.tool) ||
            !config.tools.includes(x.tool) ||
            ++calls > allowed.size + (allowed.has('web_fetch') ? report.task.limit - 1 : 0)
          ) {
            return fail(Error('Harness 拒绝了额外的工具请求。'))
          }
          if (x.callId) callIds.set(x.callId, x.tool)
          event('tool_call', x.tool)
        } else if (x.type === 'tool_result') {
          const name = callIds.get(x.callId ?? '') || '工具'
          if (x.status !== 'completed') toolErrors++
          event('tool_result', name + (x.status === 'completed' ? ' · 已完成' : ' · 失败或受限'))
        } else if (x.type === 'final') {
          trace.reason = x.reason?.kind === 'completed' ? 'completed' : 'incomplete'
          if (typeof x.text === 'string')
            trace.response = clean(
              x.text
                .split(key)
                .join('[已隐藏]')
                .replace(/sk-[a-z0-9_-]{8,}/gi, '[已隐藏]'),
            )
          event('final', trace.reason === 'completed' ? '会话结束' : '会话未正常完成')
        } else if (x.type === 'error') event('error', '运行时返回错误，未自动重试。')
      } catch (err) {
        fail(err)
      }
    })
    try {
      child.stdin!.end(trace.request)
      const code = await closed
      operation.abort()
      await Promise.allSettled([...inflight])
      signal.throwIfAborted()
      if (failure) throw failure
      if (code !== 0 || trace.reason !== 'completed' || !trace.session)
        throw Error('Harness 运行中断，请检查运行环境、模型凭据与网络。')
      if (!report.from && !calls) throw Error('Harness 未使用本轮采集工具，结果不予采用。')
      if (toolErrors) report.incomplete = true
      const text = trace.response?.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
      let parsed
      try {
        parsed = JSON.parse(text || '')
      } catch {
        throw Error('Harness 未输出可解析的选题 JSON。')
      }
      if (
        !Array.isArray(parsed?.ideas) ||
        parsed.ideas.length > config.budget.ideas ||
        !Array.isArray(parsed.hotspots) ||
        parsed.hotspots.length > 15 ||
        Object.keys(parsed).length !== 2
      )
        throw Error('Harness 输出与选题格式约定不符。')
      return parsed as Delivery
    } finally {
      signal.removeEventListener('abort', cancel)
      if (steps > 0 && steps === completed && usageComplete) {
        trace.input = input
        trace.output = output
      }
      if (child.exitCode === null && child.signalCode === null) child.kill()
      lines.close()
    }
  } finally {
    trace.ms = Date.now() - started
    if (dirname(dir) === base) {
      try {
        rmSync(dir, { recursive: true, force: true, maxRetries: 2 })
      } catch {
        event('warning', '运行时临时目录未清理，请关闭占用它的进程。')
      }
    }
  }
}
