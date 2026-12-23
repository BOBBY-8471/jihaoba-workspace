import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Check,
  ChevronRight,
  FileSearch,
  NotebookPen,
  Globe2,
  History,
  KeyRound,
  Layers3,
  Monitor,
  Play,
  RotateCcw,
  Settings2,
  Square,
} from 'lucide-react'
import {
  directions,
  initialTask,
  marketPage,
  sources,
  sourceNames,
  platformIds,
  taskTools,
} from '../../tools/market/types.ts'
import type { Index, Task, Report, RuntimeInfo, Source } from '../../tools/market/types.ts'
import { searchPlan } from '../../tools/market/sales.ts'
import { Dialog, Heading, Select, stamp } from './ui.tsx'
import { useDev, profile } from './state.tsx'
import { api, RuntimeSetup } from './MarketRuntime.tsx'
import { WorkCapture } from './WorkCapture.tsx'
import { MarketReport, RunHistory, runLink } from './MarketReport.tsx'

function SearchBrief({ task }: { task: Task }) {
  const plan = searchPlan(task)
  if (!task.query.trim() || !task.sources.length) return null
  return (
    <div className="mi-brief">
      {task.sources.includes('web') && (
        <>
          <strong>全网搜索 · {plan.queries.length} 次</strong>
          {plan.queries.map((q) => (
            <p key={q}>{q}</p>
          ))}
        </>
      )}
      {platformIds.some((id) => task.sources.includes(id)) && (
        <>
          <strong>平台检索 · 每个平台一次</strong>
          <p>{plan.platform}</p>
        </>
      )}
    </div>
  )
}
function AgentInfo({ runtime, open, task }: { runtime?: RuntimeInfo; open: () => void; task: Task }) {
  const viaWeb = task.sources.includes('web')
  const platforms = platformIds
    .filter((s) => task.sources.includes(s))
    .map((s) => sourceNames[s])
    .join('、')
  const collect = task.analysis === 'collect'
  const rows = [
    ...(viaWeb
      ? [
          {
            Icon: Globe2,
            name: '全网搜索与正文阅读',
            detail: '按用途、号型、预算和日期筛选，最多读 ' + task.limit + ' 篇原文。',
          },
        ]
      : []),
    ...(platforms
      ? [
          {
            Icon: Monitor,
            name: platforms + ' · 公开作品',
            detail: 'Playwright 每个平台最多读取 ' + task.limit + ' 条作品，保留可见互动和相关评论。',
          },
        ]
      : []),
    {
      Icon: FileSearch,
      name: collect ? '保存原文快照' : '热点池 · 归并原文',
      detail: collect
        ? '仅保存平台原文和来源。可在配置模型后复用这批材料。'
        : '按作品或网页归并证据，说明业务关联，标出历史重复和发布日期。',
    },
    ...(!collect
      ? [
          {
            Icon: Layers3,
            name: '选题池 · 衍生与复核',
            detail: '给出目标客户、选题角度和销售追问，分别评估证据和获客价值。',
          },
        ]
      : []),
  ]
  return (
    <section className="dv-panel mi-intro">
      <header className="dv-section">
        <h2>{collect ? '平台采集计划' : '本轮执行计划'}</h2>
        <span className="dv-chip">{collect ? '不调用模型' : '单 Agent · 一轮'}</span>
      </header>
      <SearchBrief task={task} />
      <ol className="mi-plan">
        {!task.sources.length ? <p>请选择至少一个来源。</p> : null}
        {rows.map(({ Icon, name, detail }) => (
          <li key={name}>
            <span>
              <Icon />
            </span>
            <div>
              <h3>{name}</h3>
              <p>{detail}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mi-tool-list">
        <small>本轮工具</small>
        <div>
          {taskTools(task).map((name) => (
            <code key={name}>{name}</code>
          ))}
        </div>
      </div>
      <div className="mi-skills">
        <div className="dv-between">
          <h3>岗位技能</h3>
          <button type="button" className="dv-link" onClick={open} disabled={!runtime}>
            查看岗位定义 <ChevronRight />
          </button>
        </div>
        {runtime?.skills.map((s, i) => (
          <details key={s.id}>
            <summary>
              <span>0{i + 1}</span>
              {s.title}
              <ChevronRight />
            </summary>
            <p>{s.text}</p>
          </details>
        ))}
      </div>
    </section>
  )
}
export default function Market() {
  const { data } = useDev()
  const enabled = profile(data, '市场情报').enabled
  const [params, setParams] = useSearchParams()
  const id = params.get('id') || ''
  const [index, setIndex] = useState<Index>()
  const [record, setRecord] = useState<Report>()
  const [form, setForm] = useState<Task>(initialTask)
  const [selection, select] = useState<Task['analysis']>()
  const [capture, openCapture] = useState(false)
  const [from, replay] = useState('')
  const [showRole, role] = useState(false)
  const [history, seeHistory] = useState(() => params.has('history'))
  const [setup, configure] = useState(false)
  const [confirm, ask] = useState(false)
  const [error, fail] = useState('')
  const [network, offline] = useState('')
  const [posting, post] = useState(false)
  const [rev, reload] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const rightRef = useRef<HTMLDivElement>(null)
  const runtime = index?.runtime
  const ready = !!(runtime?.installed && runtime?.key)
  const analysis = selection ?? 'deepseek'
  const task = {
    ...form,
    analysis,
    sources: analysis === 'collect' ? form.sources.filter((p) => p !== 'web') : form.sources,
  }
  function finishReplay() {
    replay('')
    if (form.sources.some((s) => !Object.hasOwn(sources, s))) patch({ sources: initialTask.sources })
  }
  const explicit = searchPlan(task).explicit
  const rows = index?.history || []
  const busy = rows.find((h) => h.state === 'running')
  const target = params.has('plan') && !busy ? '' : id || rows[0]?.id
  const report = record?.id === target ? record : undefined
  const issue =
    !enabled || !!network || !index || !task.sources.length || !task.query.trim() || posting || !!busy
  function patch(part: Partial<Task>) {
    setForm((current) => ({ ...current, ...part }))
    fail('')
  }
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let timer: number
    async function refresh() {
      let delay = 6500
      try {
        const list = await api<Index>('runs', undefined, signal)
        if (signal.aborted) return
        setIndex(list)
        const current = id || list.history[0]?.id
        const row = list.history.find((h) => h.id === current)
        if (row) {
          if (row.state === 'running' || !record || record.id !== current || record.end !== row.end) {
            const result = await api<Report>('runs/' + row.id, undefined, signal)
            if (!signal.aborted) setRecord(result)
          }
        } else setRecord(undefined)
        if (list.history.some((h) => h.state === 'running')) delay = 850
        if (!signal.aborted) offline('')
      } catch (err) {
        if (!signal.aborted) offline((err as Error).message)
      } finally {
        if (!signal.aborted) timer = window.setTimeout(refresh, delay)
      }
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id, rev, record?.id, record?.end])
  useEffect(() => {
    if (params.has('history')) seeHistory(true)
  }, [params])
  useEffect(() => {
    finishReplay()
    fail('')
  }, [id])
  function plan(webOnly = false) {
    finishReplay()
    if (webOnly) {
      select('deepseek')
      patch({
        sources: ['web'],
        query: report?.task.query ?? form.query,
        direction: report?.task.direction ?? form.direction,
      })
    }
    setParams({ plan: '1' })
    formRef.current?.scrollIntoView({ block: 'nearest' })
  }
  function openHistory() {
    seeHistory(true)
  }
  function closeHistory() {
    seeHistory(false)
    if (params.has('history')) setParams(id ? { id } : {}, { replace: true })
  }
  async function start() {
    ask(false)
    if (issue) return
    if (analysis === 'deepseek' && !ready) {
      configure(true)
      return
    }
    post(true)
    fail('')
    try {
      const run = await api<{ id: string }>('runs', {
        task,
        from: from || undefined,
        confirmModel: analysis === 'deepseek',
      })
      replay('')
      setParams({ id: run.id })
      reload((r) => r + 1)
      if (window.matchMedia('(max-width:760px)').matches) rightRef.current?.scrollIntoView({ block: 'start' })
    } catch (err) {
      fail((err as Error).message)
    } finally {
      post(false)
    }
  }
  async function stop() {
    if (!busy) return
    post(true)
    fail('')
    try {
      await api('runs/' + busy.id + '/stop', {})
      reload((r) => r + 1)
    } catch (err) {
      fail((err as Error).message)
    } finally {
      post(false)
    }
  }
  function useSnapshot() {
    if (!report || busy) return
    setForm({ ...report.task, analysis: 'deepseek' })
    select('deepseek')
    replay(report.id)
    fail('')
    formRef.current?.scrollIntoView({ block: 'nearest' })
  }
  return (
    <>
      <Heading title="市场情报专员">
        <Link className="dv-btn" to="/dev/debug">
          <ArrowLeft />
          模拟调试
        </Link>
        <button
          className="dv-btn"
          disabled={!!busy || posting || !!network || !index}
          onClick={() => openCapture(true)}
        >
          <NotebookPen />
          录入公开作品
        </button>
        <button className="dv-btn" onClick={openHistory}>
          <History />
          实跑记录 {rows.length || ''}
        </button>
      </Heading>
      <section className="dv-panel mi-runtime">
        <div className="dv-line">
          <span className="mi-icon">
            <Bot />
          </span>
          <div>
            <h2>
              DeepSeek Harness <small>Headless</small>
            </h2>
            <p>
              {runtime
                ? 'v' + runtime.version + ' · ' + runtime.model + ' · Playwright'
                : '单 Agent · 本机运行'}
            </p>
          </div>
        </div>
        <div className="dv-actions">
          <button className="dv-text" onClick={() => role(true)} disabled={!runtime}>
            <BookOpen />
            岗位与技能
          </button>
          <button className={'dv-btn' + (ready ? ' mi-ok' : '')} onClick={() => configure(true)}>
            {ready ? <Check /> : <Settings2 />}
            {network
              ? '服务离线'
              : !runtime
                ? '读取配置'
                : !runtime.installed
                  ? '待安装'
                  : runtime.key
                    ? '密钥与测试'
                    : '添加 API Key'}
          </button>
        </div>
      </section>
      {network && (
        <div role="alert" className="dv-alert">
          {network}{' '}
          <button className="dv-link" onClick={() => reload((r) => r + 1)}>
            重连
          </button>
        </div>
      )}
      {!enabled && (
        <div className="dv-alert">
          市场情报 Agent 已停用。
          <Link className="dv-link" to="/dev/agents">
            前往启用
          </Link>
        </div>
      )}
      {id && index && !rows.some((h) => h.id === id) && !network && (
        <p className="dv-alert">
          未找到这条实跑记录。
          <Link to={marketPage} className="dv-link">
            查看最近一次
          </Link>
        </p>
      )}
      {busy && busy.id !== target && (
        <Link className="dv-link" to={runLink(busy.id)}>
          查看运行中的任务 · {busy.task.query}
          <ChevronRight />
        </Link>
      )}
      <div
        className={'mi-layout' + (report && !from && params.get('tab') === 'ideas' ? ' mi-read-first' : '')}
      >
        <form
          className="dv-panel mi-form"
          ref={formRef}
          onSubmit={(e) => {
            e.preventDefault()
            if (analysis === 'deepseek') {
              if (!ready) configure(true)
              else ask(true)
            } else void start()
          }}
        >
          <header className="dv-section">
            <h2>{from ? '复用原文' : report && !busy ? '新任务参数' : '任务参数'}</h2>
            <button
              type="button"
              className="dv-text"
              disabled={!!busy || posting}
              onClick={() => {
                if (report) plan()
                setForm(initialTask)
                select(undefined)
                fail('')
              }}
            >
              <RotateCcw />
              重置
            </button>
          </header>
          <div className="dv-form-body">
            <div className="mi-choice" aria-label="运行方式" role="group">
              <button
                type="button"
                aria-pressed={analysis === 'deepseek'}
                disabled={!!busy || posting}
                onClick={() => {
                  select('deepseek')
                  fail('')
                }}
              >
                <Bot />
                运行 Agent
              </button>
              <button
                type="button"
                aria-pressed={analysis === 'collect'}
                disabled={!!from || !!busy || posting}
                onClick={() => {
                  select('collect')
                  fail('')
                  if (!form.sources.some((s) => s !== 'web')) patch({ sources: ['web', ...platformIds] })
                }}
              >
                <Monitor />
                仅采集
              </button>
            </div>
            <fieldset disabled={!!from || posting || !!busy}>
              <div className="mi-pair">
                <label className="dv-field">
                  检索关键词
                  <input
                    required
                    minLength={2}
                    maxLength={28}
                    aria-label="检索关键词"
                    value={task.query}
                    onChange={(e) => patch({ query: e.target.value })}
                  />
                </label>
                <label className="dv-field">
                  获客方向
                  <Select
                    aria-label="获客方向"
                    value={explicit ? 'explicit' : (task.direction ?? 'mixed')}
                    disabled={explicit}
                    onChange={(e) => patch({ direction: e.target.value as Task['direction'] })}
                  >
                    {explicit && <option value="explicit">指定问题</option>}
                    {Object.entries(directions).map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              {explicit && !from && (
                <small className="mi-hint">关键词已指定办理或售后问题，按原问题检索。</small>
              )}
              <div className="dv-field">
                <span>
                  信息来源
                  <small>{from ? '固定快照' : task.sources.length + ' 个渠道'}</small>
                </span>
                {from ? (
                  <p>{task.sources.map((s) => sourceNames[s]).join('、')}</p>
                ) : (
                  <div className="mi-channels">
                    {(Object.keys(sources) as Source[]).map((s) => {
                      const disabled = analysis === 'collect' && s === 'web'
                      return (
                        <label key={s} data-active={task.sources.includes(s)} data-disabled={disabled}>
                          <input
                            type="checkbox"
                            disabled={disabled}
                            aria-label={sources[s].name}
                            checked={task.sources.includes(s)}
                            onChange={(e) =>
                              patch({
                                sources: e.target.checked
                                  ? [...form.sources, s]
                                  : form.sources.filter((i) => i !== s),
                              })
                            }
                          />
                          <span>{sources[s].name}</span>
                          <small>{disabled ? '运行 Agent 时可用' : sources[s].note}</small>
                        </label>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="mi-pair">
                <label className="dv-field">
                  近期范围
                  <Select value={task.days} onChange={(e) => patch({ days: +e.target.value })}>
                    {[7, 30, 90].map((n) => (
                      <option value={n} key={n}>
                        近 {n} 天
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="dv-field">
                  每渠道上限
                  <Select value={task.limit} onChange={(e) => patch({ limit: +e.target.value })}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option value={n} key={n}>
                        {n} 条
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
            </fieldset>
            {from && (
              <p className="mi-reuse">
                沿用 {report ? stamp(report.asOf) : from.slice(0, 11)} 的原文，不重新打开网页。{' '}
                <button type="button" className="dv-link" onClick={finishReplay}>
                  取消复用
                </button>
              </p>
            )}
            <label className="dv-field">
              关注点
              <textarea
                rows={2}
                value={task.focus}
                maxLength={240}
                disabled={!!busy || posting}
                onChange={(e) => patch({ focus: e.target.value })}
                placeholder="使用公开的业务描述，不填写客户信息。"
              />
            </label>
            <p className="mi-hint">
              {!task.sources.length
                ? '请选择至少一个信息来源。'
                : analysis === 'collect'
                  ? '无需密钥，遇到登录或验证即停止。'
                  : !ready
                    ? '未配密钥，可先选择「仅采集」。'
                    : from
                      ? '只使用快照，调用模型可能产生费用。'
                      : task.sources.includes('web')
                        ? '全网搜索 ' + searchPlan(task).queries.length + ' 次，模型和联网工具可能计费。'
                        : '将调用模型分析平台原文，可能产生费用。'}
            </p>
            {error && (
              <p role="alert" className="dv-alert">
                {error}
              </p>
            )}
            {busy ? (
              <button type="button" className="dv-btn dv-stop" disabled={posting} onClick={stop}>
                <Square />
                停止任务
              </button>
            ) : (
              <button className="dv-btn dv-primary" type="submit" disabled={issue}>
                {analysis === 'deepseek' && !ready ? (
                  <>
                    <KeyRound />
                    查看运行配置
                  </>
                ) : (
                  <>
                    <Play />
                    {posting
                      ? '正在提交…'
                      : from
                        ? '用原文重新分析'
                        : analysis === 'collect'
                          ? '开始平台采集'
                          : '开始运行'}
                  </>
                )}
              </button>
            )}
            <small className="mi-caption">仅存本机调试库 · 保留最近 30 次运行</small>
          </div>
        </form>
        <div className="mi-right" ref={rightRef}>
          {report ? (
            <MarketReport
              key={report.id}
              report={report}
              history={rows}
              reuse={useSnapshot}
              plan={plan}
              capture={() => openCapture(true)}
              busy={!!busy || posting}
            />
          ) : (
            <AgentInfo task={task} runtime={runtime} open={() => role(true)} />
          )}
        </div>
      </div>
      {capture && (
        <WorkCapture
          query={form.query}
          close={() => openCapture(false)}
          saved={(runId) => {
            openCapture(false)
            setParams({ id: runId })
            reload((r) => r + 1)
          }}
        />
      )}
      {history && <RunHistory history={rows} close={closeHistory} />}
      {setup && (
        <RuntimeSetup
          runtime={runtime}
          close={() => configure(false)}
          changed={(status) => {
            setIndex((prev) => prev && { ...prev, runtime: { ...prev.runtime, ...status } })
            reload((n) => n + 1)
          }}
        />
      )}
      {showRole && runtime && (
        <Dialog title={'岗位与技能 · v' + runtime.agentVersion} close={() => role(false)} wide>
          <article className="dv-form-body mi-role">
            <p>{runtime.role.replace(/^#[^\n]+/, '').trim()}</p>
            <div>
              <h3>手机靓号业务知识</h3>
              <p>{runtime.knowledge}</p>
            </div>
            {runtime.skills.map((s) => (
              <div key={s.id}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </div>
            ))}
          </article>
        </Dialog>
      )}
      {confirm && (
        <Dialog title="运行市场情报专员" close={() => ask(false)}>
          <div className="dv-form-body">
            <p>
              将向 DeepSeek 提交“{task.query}”的任务参数和脱敏后的公开摘录。
              {from
                ? '只分析已有快照，不再采集。'
                : '本轮来源为' +
                  task.sources.map((s) => sourceNames[s]).join('、') +
                  '，每渠道最多阅读 ' +
                  task.limit +
                  ' 条。'}
              {!from && task.sources.includes('web')
                ? '模型、DeepSeek Search 和 Fetch 均可能产生费用。'
                : '可能产生模型费用。'}
              结果仅保存在本机调试库。
            </p>
            {!from && <SearchBrief task={task} />}
          </div>
          <footer>
            <button className="dv-btn" onClick={() => ask(false)}>
              取消
            </button>
            <button className="dv-btn dv-primary" disabled={issue} onClick={start}>
              确认运行
            </button>
          </footer>
        </Dialog>
      )}
    </>
  )
}
