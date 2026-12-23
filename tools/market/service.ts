import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import {
  addEvidence,
  clean,
  dateKey,
  parseDate,
  queryHistory,
  relevant,
  review,
  saveHotspot,
  validate,
} from './analysis.ts'
import { usableOriginal } from './sales.ts'
import { collection } from './collection.ts'
import { publicWork } from './browser.ts'
import type { BrowserHooks } from './browser.ts'
import { runDeepSeek } from './deepseek.ts'
import { config, info } from './agent.ts'
import { KeyError } from './keys.ts'
import { historyLimit, initialTask, timeLimit, sourceNames } from './types.ts'
import type { Report, Index, Summary, ManualWork, Hit, Evidence } from './types.ts'

export const defaultFile = join(
  process.env.LOCALAPPDATA || join(homedir(), '.local', 'share'),
  'Jihaoba',
  'Developer',
  'market-v1.sqlite',
)
export class MarketError extends Error {
  status: number
  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}
type Options = { file?: string; deadline?: number }
function finishOpen(report: Report, state: 'error' | 'stopped', reason: string) {
  if (report.evidence.length) {
    report.collected = true
    report.incomplete = true
  }
  for (const e of report.events)
    if (e.state === 'running') {
      e.ms = Date.now() - e.at
      e.state = state
      e.detail = reason
    }
}
function live(pid: number) {
  try {
    process.kill(pid, 0)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

export function createMarketService(options: Options = {}) {
  const { file = defaultFile, deadline = Math.min(timeLimit, config.budget.timeoutSeconds * 1000) } = options
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec(`PRAGMA foreign_keys=ON;
 PRAGMA busy_timeout=1500;
 CREATE TABLE IF NOT EXISTS market_runs (
   id TEXT PRIMARY KEY, started INTEGER NOT NULL, state TEXT NOT NULL,
   owner INTEGER NOT NULL, cancelled INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL
 );
 CREATE UNIQUE INDEX IF NOT EXISTS only_one_active ON market_runs(state) WHERE state='running';
 CREATE TABLE IF NOT EXISTS market_shots (
   run TEXT REFERENCES market_runs(id) ON DELETE CASCADE,
   id INTEGER NOT NULL, jpeg BLOB NOT NULL, PRIMARY KEY(run,id)
 );`)
  const save = db.prepare('UPDATE market_runs SET state=?, data=? WHERE id=?')
  const persist = (r: Report) => save.run(r.state, JSON.stringify(r), r.id)
  function recover() {
    const current = db.prepare("SELECT owner,data FROM market_runs WHERE state='running'").get()
    if (!current) return
    const report: Report = JSON.parse(String(current.data))
    if (Date.now() - report.start < timeLimit + 20000 && live(Number(current.owner))) return
    report.state = 'failed'
    report.error = '采集进程已中断，保留已保存的证据。未自动重试。'
    report.end = Date.now()
    finishOpen(report, 'error', report.error)
    db.prepare("UPDATE market_runs SET state='failed',data=? WHERE id=? AND state='running'").run(
      JSON.stringify(report),
      report.id,
    )
  }
  recover()
  let active: { id: string; controller: AbortController; promise: Promise<void> } | undefined
  let closing = false
  function get(id: string) {
    const row = db.prepare('SELECT data FROM market_runs WHERE id=?').get(id)
    return row ? (JSON.parse(String(row.data)) as Report) : undefined
  }
  function index(): Index {
    recover()
    const history: Summary[] = db
      .prepare('SELECT data FROM market_runs ORDER BY started DESC, rowid DESC LIMIT ?')
      .all(historyLimit)
      .map((row) => {
        const { id, state, start, end, task, ideas, hotspots, manual }: Report = JSON.parse(String(row.data))
        return { id, state, start, end, task, count: ideas.length, hotCount: hotspots?.length, manual }
      })
    return { history, runtime: info() }
  }
  function shot(id: string, number: number) {
    return db.prepare('SELECT jpeg FROM market_shots WHERE run=? AND id=?').get(id, number)?.jpeg as
      | Uint8Array
      | undefined
  }
  async function execute(report: Report, controller: AbortController) {
    const { signal } = controller
    let timeout = false
    const timer = setTimeout(() => {
      timeout = true
      controller.abort()
    }, deadline)
    const cancelled = db.prepare('SELECT cancelled FROM market_runs WHERE id=?')
    const monitor = setInterval(() => {
      if (cancelled.get(report.id)?.cancelled) controller.abort()
    }, 350)
    let images = 0
    const hooks: BrowserHooks = {
      start(title, detail) {
        signal.throwIfAborted()
        const event = { title, detail, state: 'running' as const, at: Date.now() }
        report.events.push(event)
        persist(report)
        return event
      },
      finish(event, detail, state = 'done') {
        signal.throwIfAborted()
        event.ms = Date.now() - event.at
        event.detail = detail
        event.state = state
        persist(report)
      },
      saveShot(buffer) {
        signal.throwIfAborted()
        db.prepare('INSERT INTO market_shots(run,id,jpeg) VALUES(?,?,?)').run(report.id, ++images, buffer)
        return images
      },
    }
    const collect = collection(report, hooks, signal)
    try {
      const previous = db
        .prepare(
          "SELECT data FROM market_runs WHERE state IN ('done','partial') AND id<>? ORDER BY started DESC LIMIT ?",
        )
        .all(report.id, historyLimit)
        .map((r) => JSON.parse(String(r.data)) as Report)
      if (report.from) {
        const e = hooks.start('复用采集快照', report.from)
        hooks.finish(e, '保留原采集时间，未开放联网工具。', report.incomplete ? 'warning' : 'done')
      }
      if (report.task.analysis === 'collect') {
        if (!report.manual) {
          await collect.onlyPlatforms()
          collect.finish()
        } else {
          const e = hooks.start('手动录入公开作品', sourceNames[report.hits[0].source])
          report.collected = true
          hooks.finish(e, '由开发者提供原文，未联网核实。')
        }
        queryHistory(report, previous)
        const e = hooks.start('保存平台快照', report.manual ? '手动录入' : 'Playwright')
        hooks.finish(e, report.evidence.length + ' 条原文 · 未调用模型或全网检索')
      } else {
        const e = hooks.start('DeepSeek Harness', '启动单个无头会话')
        const drafts = await runDeepSeek(report, collect.request, signal, () => persist(report))
        signal.throwIfAborted()
        collect.finish()
        hooks.finish(
          e,
          '返回 ' +
            drafts.hotspots.length +
            ' 条热点分析、' +
            drafts.ideas.length +
            ' 个提案 · ' +
            report.model?.name,
        )
        const check = hooks.start('热点与选题复核', '核对来源、历史重复、原文编号及风险用语')
        const known = queryHistory(report, previous)
        review(report, drafts, known)
        if (!drafts.ideas.length && report.evidence.length) report.held.push('Agent 未从本轮原文提出选题。')
        hooks.finish(
          check,
          report.hotspots!.length +
            ' 条热点 · ' +
            report.ideas.length +
            ' 个候选选题 · ' +
            report.held.length +
            ' 条未采用',
        )
      }
      report.state = report.incomplete ? 'partial' : 'done'
    } catch (error) {
      const stopped = signal.aborted && !timeout
      report.state = stopped ? 'stopped' : 'failed'
      report.error = timeout
        ? '本轮超过时间上限，已结束。'
        : stopped
          ? '已停止运行，保留已采集的资料。'
          : error instanceof KeyError ||
              (error instanceof Error &&
                /^(无法启动浏览器|独立浏览器|所有来源|Harness |本轮未能)/.test(error.message))
            ? error.message
            : '本次运行中断。请查看最后完成的步骤。'
      finishOpen(report, stopped ? 'stopped' : 'error', report.error)
    } finally {
      await collect.close()
      clearTimeout(timer)
      clearInterval(monitor)
      report.end = Date.now()
      persist(report)
    }
  }
  function capture(input: ManualWork) {
    if (
      !input ||
      !['douyin', 'xiaohongshu'].includes(input.source) ||
      typeof input.url !== 'string' ||
      typeof input.title !== 'string' ||
      !input.title.trim() ||
      input.title.length > 100 ||
      typeof input.body !== 'string' ||
      input.body.trim().length < 12 ||
      input.body.length > 2000 ||
      !input.url.startsWith('https://') ||
      input.url.length > 220 ||
      /[?#]/.test(input.url) ||
      clean(input.title + ' ' + input.body).includes('[已脱敏]') ||
      /https?:|[<>]/i.test(input.body + input.title)
    )
      throw new MarketError('请填写公开作品的标题和正文，不要包含联系方式、网址或链接参数。')
    const url = publicWork(input.source, input.url)
    if (!url) throw new MarketError('请使用所选平台的 www 作品链接，不支持短链、主页或搜索页。')
    const published = input.published || undefined
    if (
      published &&
      (typeof published !== 'string' || parseDate(published) !== published || published > dateKey(Date.now()))
    )
      throw new MarketError('发布日期无效，日期未知时请留空。')
    return start(
      { ...initialTask, query: input.query, sources: [input.source], analysis: 'collect', limit: 1 },
      undefined,
      {
        hit: {
          source: input.source,
          title: clean(input.title),
          url,
          preview: '手动录入 · 未联网核实',
          published,
        },
        body: input.body,
        kind: input.source === 'douyin' ? '视频文案' : '笔记正文',
      },
    )
  }
  function start(input: unknown, from?: string, manual?: { hit: Hit; body: string; kind: Evidence['kind'] }) {
    if (from !== undefined && !/^MI-[a-f0-9-]{36}$/.test(from)) throw new MarketError('复用记录编号不正确。')
    if (closing) throw new MarketError('运行服务正在关闭。', 503)
    if (active) throw new MarketError('已有运行中的任务，请稍后再试。', 409)
    let task
    try {
      task = validate(input, from !== undefined)
    } catch (err) {
      throw new MarketError((err as Error).message)
    }
    if (task.limit > config.budget.articles) throw new MarketError('超出岗位的每渠道阅读上限。')
    if (task.analysis === 'deepseek') {
      const runtime = info()
      if (!runtime.installed) throw new MarketError('请先安装 DeepSeek Harness 运行环境。')
      if (!runtime.key) throw new MarketError('请先添加 DeepSeek API Key，或选择仅采集。')
    } else if (from !== undefined) throw new MarketError('复用快照时请选择运行 Agent。')
    const start = Date.now()
    const report: Report = {
      id: 'MI-' + randomUUID(),
      agentVersion: config.version,
      state: 'running',
      start,
      asOf: start,
      task,
      hits: [],
      evidence: [],
      hotspots: [],
      events: [],
      ideas: [],
      held: [],
    }
    if (manual) {
      const { hit, body, kind } = manual
      if (!relevant(hit.title + ' ' + body, task.query))
        throw new MarketError('作品和本轮关键词不匹配，请检查手机号业务方向。')
      report.manual = true
      report.hits.push(hit)
      addEvidence(report, hit, body, kind)
      if (!report.evidence.length) throw new MarketError('未提取到相关正文，请提供包含具体业务关键词的原文。')
      hit.outcome = '手动录入 · 提取 ' + report.evidence.length + ' 条'
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      recover()
      if (db.prepare("SELECT 1 FROM market_runs WHERE state='running'").get())
        throw new MarketError('已有运行中的任务，请稍后再试。', 409)
      if (from !== undefined) {
        const base = get(from)
        if (!base?.collected || base.state === 'running' || !base.evidence.length)
          throw new MarketError('该记录没有完整采集快照。')
        if (
          task.query !== base.task.query ||
          task.direction !== (base.task.direction ?? 'mixed') ||
          task.limit !== base.task.limit ||
          task.days !== base.task.days ||
          task.sources.join() !== base.task.sources.join()
        )
          throw new MarketError('复用原文时只能更改分析方式和关注点。')
        if (!base.evidence.some((e) => usableOriginal(task, e)))
          throw new MarketError('原快照没有符合当前获客方向的具体正文，请新建任务。')
        report.from = base.id
        report.manual = base.manual
        report.asOf = base.asOf
        report.hits = base.hits
        report.evidence = base.evidence
        report.queries = base.queries
        for (const e of report.evidence)
          saveHotspot(
            report,
            e,
            base.hits.find((h) => h.url === e.url),
          )
        report.incomplete = base.incomplete
      }
      db.prepare('INSERT INTO market_runs(id,started,state,owner,data) VALUES(?,?,?,?,?)').run(
        report.id,
        start,
        report.state,
        process.pid,
        JSON.stringify(report),
      )
      if (from)
        db.prepare('INSERT INTO market_shots SELECT ?,id,jpeg FROM market_shots WHERE run=?').run(
          report.id,
          from,
        )
      db.prepare(
        "DELETE FROM market_runs WHERE id NOT IN (SELECT id FROM market_runs ORDER BY started DESC, rowid DESC LIMIT ?) AND state<>'running'",
      ).run(historyLimit)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
    const controller = new AbortController()
    const promise = Promise.resolve()
      .then(() => execute(report, controller))
      .finally(() => {
        active = undefined
      })
    active = { id: report.id, controller, promise }
    void promise.catch(() => {
      console.error('市场情报运行记录未能保存，请检查本地存储。')
    })
    return report.id
  }
  function stop(id: string) {
    const change = db.prepare("UPDATE market_runs SET cancelled=1 WHERE id=? AND state='running'").run(id)
    if (!change.changes) throw new MarketError('任务已经结束或未找到。', 409)
    if (active?.id === id) active.controller.abort()
  }
  return {
    index,
    start,
    capture,
    get,
    shot,
    stop,
    async idle() {
      await active?.promise
    },
    async close() {
      if (closing) return
      closing = true
      active?.controller.abort()
      try {
        await active?.promise
      } finally {
        db.close()
      }
    },
  }
}
export type MarketService = ReturnType<typeof createMarketService>
