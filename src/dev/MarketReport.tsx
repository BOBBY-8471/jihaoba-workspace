import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Camera,
  Check,
  CircleAlert,
  Download,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Square,
  X,
} from 'lucide-react'
import { searchPlan, sellerEvidence, usableOriginal } from '../../tools/market/sales.ts'
import { recent } from '../../tools/market/analysis.ts'
import { labels, sourceNames, marketPage } from '../../tools/market/types.ts'
import type { Report, Event, Evidence, Summary, Metrics, Hit } from '../../tools/market/types.ts'
import { request } from './MarketRuntime.tsx'
import { CopyValue, Dialog, downloadJSON, seconds, stamp } from './ui.tsx'
import { JsonBlock } from './Trace.tsx'

export const runLink = (id: string) => marketPage + '?id=' + encodeURIComponent(id)
export function RunState({ state }: { state: Report['state'] }) {
  const status = { running: '运行中', failed: '失败', partial: '部分完成', stopped: '已停止', done: '成功' }[
    state
  ]
  return (
    <span className="dv-status" data-status={status}>
      {state === 'running' ? <LoaderCircle className="dv-spin" /> : <i />}
      {labels[state]}
    </span>
  )
}

export function RunHistory({ history, close }: { history: Summary[]; close: () => void }) {
  const [q, set] = useState('')
  const list = history.filter((row) =>
    (
      row.id +
      ' ' +
      row.task.query +
      ' ' +
      (row.task.direction ? searchPlan(row.task).label : '') +
      ' ' +
      row.task.focus
    )
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  )
  return (
    <Dialog title="市场情报实跑记录" close={close} wide>
      <div className="dv-form-body mi-history">
        <label className="dv-field">
          <input
            aria-label="搜索实跑记录"
            placeholder="搜索关键词、关注点或任务 ID"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        {!list.length && (
          <p className="dv-muted">
            {q ? '没有找到匹配的任务' : '还没有实跑记录。开始采集后，任务会保存在这里。'}
          </p>
        )}
        {list.map((item) => (
          <Link key={item.id} to={runLink(item.id)} onClick={close}>
            <div>
              <b>
                {item.task.query}
                {item.task.direction && !item.manual ? ' · ' + searchPlan(item.task).label : ''}
              </b>
              <small>
                {stamp(item.start)} ·{' '}
                {item.task.analysis === 'deepseek'
                  ? 'Harness · ' + (item.hotCount ?? 0) + ' 条热点 · ' + item.count + ' 个选题'
                  : item.manual
                    ? '录入作品'
                    : '仅采集'}{' '}
                · {item.id.slice(0, 11)}
              </small>
            </div>
            <RunState state={item.state} />
          </Link>
        ))}
      </div>
    </Dialog>
  )
}

function Screenshot({ id, shot, close }: { id: string; shot: number; close: () => void }) {
  const [src, setSrc] = useState('')
  const [error, setError] = useState(false)
  useEffect(() => {
    const control = new AbortController()
    let url = ''
    request('runs/' + id + '/shots/' + shot, undefined, control.signal)
      .then((r) => r.blob())
      .then((blob) => {
        if (control.signal.aborted) return
        if (blob.type !== 'image/jpeg') throw Error()
        url = URL.createObjectURL(blob)
        setSrc(url)
      })
      .catch(() => {
        if (!control.signal.aborted) setError(true)
      })
    return () => {
      control.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [id, shot])
  return (
    <Dialog wide title="浏览器现场截图" close={close}>
      <div className="mi-shot">
        {src ? (
          <img alt="Playwright 公开页面快照" src={src} />
        ) : (
          <p>{error ? '未能读取截图。' : '正在读取截图…'}</p>
        )}
      </div>
    </Dialog>
  )
}

function Interactions({ metrics }: { metrics?: Metrics }) {
  if (!metrics || !Object.keys(metrics).length) return null
  return (
    <div className="mi-meta">
      <span>采集时可见</span>
      {Object.entries(metrics).map(([k, v]) => (
        <span key={k}>
          {k} {v}
        </span>
      ))}
    </div>
  )
}
function Signals({ labels }: { labels?: string[] }) {
  return labels?.length ? (
    <div className="mi-meta mi-signals">
      {labels.map((s) => (
        <b key={s}>{s}</b>
      ))}
    </div>
  ) : null
}

function sourceTitle(title: string) {
  const [first, ...more] = title.split('_')
  return more.length >= 3 && first.length >= 10 ? first : title
}

function SearchHit({ hit: h, running }: { hit: Hit; running: boolean }) {
  return (
    <article>
      <div className="mi-meta">
        <span>{sourceNames[h.source]}</span>
        <span>{h.published || '日期未知'}</span>
        <b>{h.outcome || (running ? '待阅读' : '未处理')}</b>
      </div>
      <a href={h.url} target="_blank" rel="noreferrer">
        {sourceTitle(h.title)}
        <ArrowUpRight />
      </a>
      <Signals labels={h.signals} />
      <p>{h.preview}</p>
      <Interactions metrics={h.metrics} />
    </article>
  )
}
function TextEvidence({ entry, view }: { entry: Evidence; view: (n: number) => void }) {
  return (
    <div className="mi-evidence">
      <div className="mi-meta">
        <b>{entry.id}</b>
        <span>{entry.publisher}</span>
        <span>{entry.published || '发布日期未知'}</span>
        <span>{entry.kind || (entry.source === 'rules' ? '公开资料' : '新闻案例')}</span>
      </div>
      <blockquote>{entry.excerpt}</blockquote>
      <div className="mi-meta">
        <a href={entry.url} rel="noreferrer" target="_blank">
          {sourceTitle(entry.title)}
          <ArrowUpRight />
        </a>
        {entry.shot && (
          <button className="dv-text" onClick={() => view(entry.shot!)}>
            <Camera />
            截图
          </button>
        )}
      </div>
    </div>
  )
}

function EventRow({ entry, view }: { entry: Event; view: (n: number) => void }) {
  const Icon =
    entry.state === 'running'
      ? LoaderCircle
      : entry.state === 'done'
        ? Check
        : entry.state === 'stopped'
          ? Square
          : entry.state === 'warning'
            ? CircleAlert
            : X
  return (
    <li data-state={entry.state}>
      <span>
        <Icon className={entry.state === 'running' ? 'dv-spin' : ''} />
      </span>
      <div>
        <strong>{entry.title}</strong>
        <small>{entry.detail}</small>
      </div>
      {entry.shot && (
        <button
          className="dv-icon"
          title="查看截图"
          aria-label={'查看截图 · ' + entry.title}
          onClick={() => view(entry.shot!)}
        >
          <Camera />
        </button>
      )}
      <time>{entry.ms !== undefined ? seconds(entry.ms) : '…'}</time>
    </li>
  )
}

export function MarketReport({
  report,
  reuse,
  history,
  plan,
  capture,
  busy,
}: {
  report: Report
  reuse: () => void
  history: Summary[]
  plan: (webOnly?: boolean) => void
  capture: () => void
  busy: boolean
}) {
  const [tab, show] = useState(() =>
    new URLSearchParams(window.location.search).get('tab') === 'ideas' ? 2 : 0,
  )
  const [focus, filter] = useState('')
  const [shot, view] = useState(0)
  const [now, tick] = useState(Date.now)
  const { events, evidence, ideas, task, model, hits, held, from, state, hotspots = [] } = report
  const running = state === 'running'
  const picked = hits.filter((h) => !h.selection || h.selection === 'picked')
  const reserve = hits.filter((h) => h.selection === 'reserve')
  const excluded = hits.filter((h) => h.selection === 'excluded')
  const sales = task.direction && !report.manual && !searchPlan(task).explicit
  // Recheck only the saved excerpts. Keep the original report and its scores untouched.
  const supported = (refs: string[]) =>
    !sales || evidence.some((e) => refs.includes(e.id) && e.kind !== '公开评论' && sellerEvidence(e.excerpt))
  const short = ideas.filter((i) => !supported(i.refs)).length
  const dated = hotspots.filter((h) => recent(h.published, report.asOf, task.days)).length
  const completeSnapshot = report.collected && !!evidence.length && !running
  const canReuse = completeSnapshot && evidence.some((e) => usableOriginal(task, e))
  useEffect(() => {
    if (!running) return
    const timer = window.setInterval(() => tick(Date.now()), 500)
    return () => window.clearInterval(timer)
  }, [running])
  const tabs = ['执行过程', '热点池', '选题池', '原文证据', '检索结果', 'Harness', 'JSON']
  const counts = [events.length, hotspots.length, ideas.length, evidence.length, hits.length, null, null]
  function switchTab(i: number, hot = '') {
    filter(hot)
    show(i)
  }
  const partial = report.incomplete || events.some((e) => e.state === 'warning')
  return (
    <section className="dv-panel mi-report">
      <header className="dv-section">
        <div className="dv-line">
          <h2>{task.query}</h2>
          <RunState state={state} />
        </div>
        <div className="dv-actions">
          {!busy && (
            <button className="dv-text" onClick={() => plan()}>
              新任务
            </button>
          )}
          {canReuse && !busy && (
            <button className="dv-link" onClick={reuse}>
              <RotateCcw />
              复用原文
            </button>
          )}
          <button className="dv-text" onClick={() => downloadJSON(report, report.id)}>
            <Download />
            导出 JSON
          </button>
        </div>
      </header>
      <div className="mi-summary">
        <div className="mi-meta">
          <span>{stamp(report.start)}</span>
          {task.direction && !report.manual && <b>{searchPlan(task).label}</b>}
          <span>
            {task.analysis === 'deepseek' ? 'DeepSeek Harness' : report.manual ? '手动录入' : '仅采集'}
          </span>
          {report.agentVersion && <span>岗位 v{report.agentVersion}</span>}
          <span>{seconds(Math.max(0, (report.end ?? now) - report.start))}</span>
          <code title={report.id}>{report.id.slice(0, 11)}</code>
          <CopyValue value={report.id} label="复制 ID" />
        </div>
        <p>
          {from
            ? '复用 ' + stamp(report.asOf) + ' 的快照'
            : task.sources.map((s) => sourceNames[s]).join('、')}{' '}
          · 优先近 {task.days} 天 · 每渠道最多 {task.limit} 条
        </p>
        {from && history.some((h) => h.id === from) && (
          <Link className="dv-link" to={runLink(from)}>
            查看原任务 <ArrowUpRight />
          </Link>
        )}
        {completeSnapshot && !canReuse && <p>原快照没有可用于当前获客分析的正文，可新建任务重新检索。</p>}
        {report.manual && <p className="mi-warning">开发者录入的公开摘录，来源未联网核实。</p>}
        {report.error && (
          <p className="mi-warning" role="alert">
            {report.error}
          </p>
        )}
        {partial && state !== 'failed' && (
          <p className="mi-warning">本轮有渠道受限或步骤未完成，仅展示实际取得的材料。</p>
        )}
        {running ? (
          <p className="mi-running" role="status">
            {[...events].reverse().find((e) => e.state === 'running')?.title || '正在运行'} ·
            关闭本页后，后台仍会继续执行。
          </p>
        ) : state === 'done' || state === 'partial' ? (
          <p className="mi-result-line">
            {evidence.length} 条摘录 ·{' '}
            {task.analysis === 'collect'
              ? evidence.length
                ? '未调用模型，可复用原文分析'
                : '未调用模型'
              : hotspots.length + ' 条素材 · ' + ideas.length + ' 个候选选题'}
          </p>
        ) : null}
        {sales && !running && hotspots.length > 0 && (
          <p className="mi-recency">
            近 {task.days} 天 {dated} 篇 · 历史或日期未明 {hotspots.length - dated} 篇
            {dated === 0 && '，仅作选题参考，无法判断近期热度。'}
          </p>
        )}
      </div>
      <div className="dv-tabs">
        {tabs.map((label, i) => (
          <button key={label} aria-pressed={tab === i} onClick={() => switchTab(i)}>
            {label}
            {counts[i] !== null && <span>{counts[i]}</span>}
          </button>
        ))}
      </div>
      <div className="mi-content" key={String(tab) + focus}>
        {focus && (
          <div className="mi-meta">
            <span>仅展示 {focus} 的关联内容</span>
            <button className="dv-link" onClick={() => filter('')}>
              查看全部
            </button>
          </div>
        )}
        {tab === 0 && (
          <>
            {running && model?.events.length ? (
              <p className="mi-live">{model.events.at(-1)?.detail}</p>
            ) : null}
            <ol className="mi-trace">
              {events.map((e, i) => (
                <EventRow entry={e} key={i} view={view} />
              ))}
            </ol>
            {!events.length && <p className="dv-muted">任务已提交，等待后端开始。</p>}
            {!running &&
              !busy &&
              !report.from &&
              task.sources.some((p) => p === 'douyin' || p === 'xiaohongshu') &&
              (partial || !evidence.length) && (
                <div className="mi-fallback">
                  <p>平台访问受限时，可录入可公开引用的作品，或改用全网搜索。</p>
                  <div className="dv-actions">
                    <button onClick={capture} className="dv-btn">
                      录入作品
                    </button>
                    <button onClick={() => plan(true)} className="dv-btn">
                      切换到全网搜索
                    </button>
                  </div>
                </div>
              )}
            {!running &&
              !!(hotspots.length || ideas.length || evidence.length || hits.length || held.length) && (
                <div className="mi-next">
                  <button
                    className="dv-link"
                    onClick={() =>
                      switchTab(
                        hotspots.length ? 1 : ideas.length ? 2 : evidence.length ? 3 : hits.length ? 4 : 2,
                      )
                    }
                  >
                    <FolderOpen />
                    {hotspots.length
                      ? '查看热点与衍生选题'
                      : ideas.length
                        ? '查看候选与依据'
                        : evidence.length
                          ? '查看原文证据'
                          : hits.length
                            ? '查看检索结果'
                            : '查看复核说明'}
                  </button>
                </div>
              )}
          </>
        )}
        {tab === 1 && (
          <>
            {!hotspots.length && (
              <p>
                {running
                  ? '正在提取原文。'
                  : report.hotspots === undefined
                    ? '旧记录未单独保存热点，可查看原文证据。'
                    : '本轮没有可展示的候选热点。'}
              </p>
            )}
            {hotspots
              .filter((h) => !focus || h.id === focus)
              .map((h) => {
                const related = ideas.filter((i) => i.hotIds?.includes(h.id))
                return (
                  <article key={h.id}>
                    <div className="mi-meta">
                      <b>{h.id}</b>
                      <span>{sourceNames[h.source]}</span>
                      <span>{h.published || '日期未知'}</span>
                      <span>{h.relation ? '已分析' : '待分析'}</span>
                    </div>
                    <h3>{sourceTitle(h.title)}</h3>
                    {!supported(h.refs) ? (
                      <p className="mi-warning">本地复核发现摘录缺少具体选号依据，请先补充正文。</p>
                    ) : (
                      <Signals labels={h.signals} />
                    )}
                    {h.relation && (
                      <p>
                        <strong>业务关联</strong>　{h.relation}
                      </p>
                    )}
                    <Interactions metrics={h.metrics} />
                    {h.previous &&
                      (history.some((i) => i.id === h.previous) ? (
                        <Link className="dv-link" to={runLink(h.previous)}>
                          查看此前采集记录 <ArrowUpRight />
                        </Link>
                      ) : (
                        <p>历史任务已采集该来源</p>
                      ))}
                    <details open={hotspots.length === 1}>
                      <summary>原文与出处 · {h.refs.length} 条</summary>
                      {evidence
                        .filter((e) => h.refs.includes(e.id))
                        .map((e) => (
                          <TextEvidence key={e.id} entry={e} view={view} />
                        ))}
                    </details>
                    {related.length > 0 && (
                      <button className="dv-link mi-derive" onClick={() => switchTab(2, h.id)}>
                        衍生选题 {related.length} 个 <ArrowUpRight />
                      </button>
                    )}
                  </article>
                )
              })}
          </>
        )}
        {tab === 3 && (
          <>
            {!evidence.length && (
              <p className="dv-muted">{running ? '正在等待可引用的原文。' : '本次未取得可引用的原文。'}</p>
            )}
            {evidence.map((e) => (
              <article key={e.id}>
                <h3>{e.topic}</h3>
                {sales && e.kind !== '公开评论' && !sellerEvidence(e.excerpt) && (
                  <p className="mi-warning">当前复核未通过，缺少具体选号依据。</p>
                )}
                <TextEvidence entry={e} view={view} />
              </article>
            ))}
          </>
        )}
        {tab === 2 && (
          <>
            {!ideas.length && (
              <p className="dv-muted">
                {task.analysis === 'collect'
                  ? canReuse
                    ? '仅采集模式不生成选题。可选择「复用原文」进行分析。'
                    : '仅采集模式不生成选题。'
                  : running
                    ? '等待 Agent 交回结果。'
                    : '没有通过复核的候选。'}
              </p>
            )}
            {!focus && short > 0 && (
              <div className="mi-review">
                <strong>
                  本地复核 · {ideas.length - short} 题有正文依据，{short} 题待补证
                </strong>
                <p>仅核对已保存的摘录。下方保留实跑时的候选和评分。</p>
              </div>
            )}
            {ideas
              .filter((idea) => !focus || idea.hotIds?.includes(focus))
              .sort((a, b) => Number(supported(b.refs)) - Number(supported(a.refs)))
              .map((idea, i) => (
                <article key={idea.title}>
                  <div className="mi-meta">
                    <b>{idea.topic}</b>
                    <span>{idea.recent ? '有近期证据' : '历史或日期未明'}</span>
                    {!supported(idea.refs) && <b className="mi-flag">待补证</b>}
                    <span>
                      {short ? '原证据评分' : '证据评分'} {idea.score}
                    </span>
                    {idea.value !== undefined && (
                      <span>
                        {sales ? '获客价值' : '选题价值'} {idea.value}
                      </span>
                    )}
                  </div>
                  <h3>{idea.title}</h3>
                  {!supported(idea.refs) && (
                    <p className="mi-warning">引用的原文没有给出具体选号依据，暂不建议用于获客。</p>
                  )}
                  <div className="mi-meta">
                    {idea.hotIds?.map((id) => (
                      <button className="dv-link" key={id} onClick={() => switchTab(1, id)}>
                        来源热点 {id} <ArrowUpRight />
                      </button>
                    ))}
                  </div>
                  {idea.audience && (
                    <p>
                      <strong>目标读者</strong>　{idea.audience}
                    </p>
                  )}
                  <p>
                    <strong>切入角度</strong>　{idea.angle}
                  </p>
                  {idea.reason && (
                    <p>
                      <strong>选题依据</strong>　{idea.reason}
                    </p>
                  )}
                  {idea.inquiry && (
                    <p className="mi-inquiry">
                      <strong>销售追问</strong>　{idea.inquiry}
                    </p>
                  )}
                  <p className="mi-warning">待核实 · {idea.caution}</p>
                  <details open={i === 0 && !sales}>
                    <summary>依据与评分 · {idea.refs.length} 条原文</summary>
                    <p>证据评分　{idea.reasons.join('，')}</p>
                    {idea.valueReasons && (
                      <p>
                        {sales ? '获客价值' : '选题价值'}　{idea.valueReasons.join('，')}
                      </p>
                    )}
                    {evidence
                      .filter((e) => idea.refs.includes(e.id))
                      .map((e) => (
                        <TextEvidence key={e.id} entry={e} view={view} />
                      ))}
                  </details>
                </article>
              ))}
            {!focus && held.length > 0 && (
              <div>
                <h3>未采用的原因</h3>
                {held.map((text, i) => (
                  <p key={i}>{text}</p>
                ))}
              </div>
            )}
          </>
        )}
        {tab === 4 && (
          <>
            {report.queries?.length ? <p>全网检索词　{report.queries.join(' · ')}</p> : null}
            {!hits.length && <p className="dv-muted">暂无公开检索结果，请查看执行过程。</p>}
            {hits.some((h) => h.selection) && (
              <p>
                入选 {picked.length} 条 · 候补 {reserve.length} 条 · 已排除 {excluded.length}{' '}
                条。以下摘要仅用于筛选，选题依据见原文证据。
              </p>
            )}
            {picked.map((h, i) => (
              <SearchHit key={i} hit={h} running={running} />
            ))}
            {reserve.length > 0 && (
              <details className="mi-discard">
                <summary>候补结果 · {reserve.length} 条</summary>
                {reserve.map((h, i) => (
                  <SearchHit key={i} hit={h} running={running} />
                ))}
              </details>
            )}
            {excluded.length > 0 && (
              <details className="mi-discard">
                <summary>已排除 · {excluded.length} 条，查看原因</summary>
                {excluded.map((h, i) => (
                  <SearchHit key={i} hit={h} running={running} />
                ))}
              </details>
            )}
          </>
        )}
        {tab === 5 &&
          (model ? (
            <>
              <div className="mi-meta">
                <b>{model.name}</b>
                <span>v{model.version}</span>
                <span>
                  {model.input === undefined
                    ? '未收到完整用量'
                    : '输入 ' + model.input + ' · 输出 ' + model.output + ' Token'}
                </span>
              </div>
              <p>{model.session}</p>
              <div>
                {model.events.map((e, i) => (
                  <p className="mi-event" key={i}>
                    <time>{stamp(e.at, false)}</time>
                    <span>{e.kind}</span>
                    {e.detail}
                  </p>
                ))}
              </div>
              <JsonBlock title="提交给 Harness 的任务" value={model.request} />
              {model.response && <JsonBlock title="最终返回（脱敏）" value={model.response} />}
            </>
          ) : (
            <p className="dv-muted">本次还没有 Harness 会话。</p>
          ))}
        {tab === 6 && <JsonBlock title="任务记录" value={report} />}
      </div>
      {shot > 0 && <Screenshot id={report.id} shot={shot} close={() => view(0)} />}
    </section>
  )
}
