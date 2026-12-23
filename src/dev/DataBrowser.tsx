import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight, Download, FlaskConical, Search, Trash2 } from 'lucide-react'
import { sectors } from '../model.ts'
import { agents, inputRows, outputLabel } from './catalog.ts'
import type { Agent, Material } from './catalog.ts'
import { inspect, modelStep, scored } from './engine.ts'
import type { Run, Output } from './engine.ts'
import type { Dataset } from './session.ts'
import { inputsFor, useDev } from './state.tsx'
import { debugUrl, Dialog, downloadJSON, Empty, Face, Heading, Samples, Select, stamp } from './ui.tsx'
import { useAgent } from './Controls.tsx'
import { nodeUrl } from './Trace.tsx'
import { labUrl } from './workflow.ts'

const views = [
  ['sets', '测试数据集'],
  ['raw', '原始资料'],
  ['topics', '选题'],
  ['drafts', '母稿'],
  ['posts', '图文与脚本'],
] as const
type RecordRow = { run: Run; row: Material; output?: Output; index: number; rejected?: boolean }
function records(visible: Run[], now: number, view: string) {
  const items: RecordRow[] = []
  for (const run of visible) {
    const { agent } = run.params
    if (view === 'raw') {
      run.raw.forEach((row, index) => items.push({ run, row, index }))
      continue
    }
    if (
      (agent === '市场情报' ? 'topics' : agent === '营销策划' ? 'drafts' : 'posts') !== view ||
      inspect(run, now).status !== '成功'
    )
      continue
    const all = agent === '市场情报' && run.params.flow?.threshold ? scored(run) : run.response
    all.forEach((output) => {
      const index = run.response.findIndex(
        (o) => o === output || (o.row !== undefined && o.row === output.row),
      )
      items.push({ run, row: output.origin, output, index, rejected: index < 0 })
    })
  }
  return items
}
function DatasetList({ sets }: { sets: Dataset[] }) {
  const { data, update } = useDev()
  const defaultAgent = useAgent()
  const [agent, choose] = useState<Agent>(defaultAgent)
  const [deleting, ask] = useState<Dataset>()
  if (!sets.length)
    return (
      <Empty
        title="当前没有匹配的测试数据集"
        text="在调试台填写输入资料并点击「保存为数据集」，可在多个 Agent 间复用。"
      />
    )
  return (
    <>
      <div className="dv-between dv-sets-info">
        <small>保存输入快照，可跨 Agent 调试</small>
        <Select aria-label="目标 Agent" value={agent} onChange={(e) => choose(e.target.value as Agent)}>
          {agents.map((a) => (
            <option key={a} value={a}>
              {a} Agent
            </option>
          ))}
        </Select>
      </div>
      {sets.map((d) => {
        const rows = inputRows({ ...inputsFor(data, agent), ...d })
        return (
          <article className="dv-job" key={d.id}>
            <div className="dv-between">
              <strong>{d.name}</strong>
              <small>
                {stamp(d.date)} · {sectors[d.sector]} · {rows.length} 条
              </small>
            </div>
            <details>
              <summary>查看资料</summary>
              {rows.map((row, i) => (
                <p key={i}>
                  {row.source}　{row.text}
                </p>
              ))}
            </details>
            <div className="dv-between">
              <div className="dv-actions">
                <Link className="dv-link" to={debugUrl(agent) + '&dataset=' + d.id}>
                  载入调试
                  <ArrowRight />
                </Link>
                <Link className="dv-link" to={labUrl(agent) + '&dataset=' + d.id}>
                  <FlaskConical />
                  A/B 对比
                </Link>
              </div>
              <div className="dv-actions">
                <button
                  className="dv-text"
                  onClick={() => downloadJSON({ dataset: d, rows }, 'dataset-' + d.id)}
                >
                  <Download />
                  导出
                </button>
                <button
                  className="dv-icon dv-danger"
                  aria-label={'删除数据集 ' + d.name}
                  onClick={() => ask(d)}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          </article>
        )
      })}
      {deleting && (
        <Dialog title="删除测试数据集" close={() => ask(undefined)}>
          <p className="dv-form-body">确定删除「{deleting.name}」吗？已创建的任务与历史快照保留。</p>
          <footer>
            <button className="dv-btn" onClick={() => ask(undefined)}>
              取消
            </button>
            <button
              className="dv-btn dv-stop"
              onClick={() => {
                update({ datasets: data.datasets.filter((d) => d.id !== deleting.id) })
                ask(undefined)
              }}
            >
              确认删除
            </button>
          </footer>
        </Dialog>
      )}
    </>
  )
}
function RecordDetail({ record, close }: { record: RecordRow; close: () => void }) {
  const { row, output, run, index, rejected } = record
  const [target, choose] = useState<Agent>(run.params.agent === '市场情报' ? '营销策划' : '小红书')
  return (
    <Dialog title={output ? outputLabel(run.params.agent) + '详情' : '原始资料'} close={close} wide>
      <div className="dv-form-body dv-record">
        <div className="dv-between">
          <small>
            {sectors[run.params.sector]} · {run.params.agent} · {run.id}
          </small>
          {output?.score != null && (
            <b className={rejected ? 'dv-danger' : 'dv-good'}>
              {output.score} 分 · {rejected ? '未入选' : '入选'}
            </b>
          )}
        </div>
        {output && (
          <>
            <h3>{output.title}</h3>
            <p>{output.content}</p>
          </>
        )}
        <div className="dv-snippet">
          <b>{row.source}</b>
          <p>{row.text}</p>
          {output?.reasons.map((r) => (
            <p key={r}>{r}</p>
          ))}
        </div>
        <div className="dv-actions">
          <Link className="dv-link" to={nodeUrl(run, 0)}>
            原始输入
          </Link>
          <Link className="dv-link" to={nodeUrl(run, modelStep(run))}>
            Prompt 与返回
          </Link>
          <Link className="dv-link" to={nodeUrl(run, modelStep(run) + 1)}>
            评分与审核
          </Link>
        </div>
        {output && !rejected && (
          <div className="dv-between">
            <Select value={target} aria-label="下游 Agent" onChange={(e) => choose(e.target.value as Agent)}>
              {agents.map((a) => (
                <option key={a} value={a}>
                  {a} Agent
                </option>
              ))}
            </Select>
            <Link
              className="dv-btn dv-primary"
              to={debugUrl(target) + '&upstream=' + run.id + '&item=' + index}
            >
              作为下游输入
              <ArrowRight />
            </Link>
          </div>
        )}
      </div>
    </Dialog>
  )
}
export default function DataBrowser() {
  const { data, visible, now } = useDev()
  const [query, set] = useSearchParams()
  const view = query.get('view') ?? 'topics'
  const [sector, line] = useState('')
  const [q, edit] = useState('')
  const [which, pick] = useState('')
  const [record, open] = useState<RecordRow>()
  const [page, jump] = useState(1)
  const wanted = q.trim().toLowerCase()
  const entries =
    view === 'sets'
      ? []
      : records(visible, now, view).filter(
          ({ run, row, output, rejected }) =>
            (!sector || run.params.sector === sector) &&
            (!which || which === (rejected ? 'rejected' : 'accepted')) &&
            [run.id, run.params.agent, row.source, row.text, output?.title, output?.content].some((v) =>
              v?.toLowerCase().includes(wanted),
            ),
        )
  const sets = data.datasets.filter(
    (d) =>
      (!sector || d.sector === sector) &&
      (d.name + ' ' + d.material + ' ' + d.sources.join(' ')).toLowerCase().includes(wanted),
  )
  const pages = Math.max(1, Math.ceil(entries.length / 12))
  const at = Math.min(page, pages)
  return (
    <>
      <Heading title="调试数据">
        <Samples />
        <Link className="dv-btn dv-primary" to="/dev/debug">
          添加测试数据
        </Link>
      </Heading>
      <section className="dv-panel">
        <div className="dv-tabs dv-data-tabs">
          {views.map(([id, name]) => (
            <button
              key={id}
              aria-pressed={view === id}
              onClick={() => {
                set({ view: id })
                pick('')
                jump(1)
                edit('')
              }}
            >
              {name}
            </button>
          ))}
        </div>
        <div className="dv-filters">
          <div className="dv-input">
            <Search />
            <input
              aria-label="搜索数据"
              placeholder="搜索正文、来源或任务 ID"
              value={q}
              onChange={(e) => {
                edit(e.target.value)
                jump(1)
              }}
            />
          </div>
          <Select
            aria-label="业务线"
            value={sector}
            onChange={(e) => {
              line(e.target.value)
              jump(1)
            }}
          >
            <option value="">全部业务线</option>
            {Object.entries(sectors).map(([k, v]) => (
              <option value={k} key={k}>
                {v}
              </option>
            ))}
          </Select>
          {view === 'topics' && (
            <Select
              aria-label="入选状态"
              value={which}
              onChange={(e) => {
                pick(e.target.value)
                jump(1)
              }}
            >
              <option value="">全部选题</option>
              <option value="accepted">已入选</option>
              <option value="rejected">未入选</option>
            </Select>
          )}
          <small>{view === 'sets' ? sets.length : entries.length} 条</small>
        </div>
        {view === 'sets' ? (
          <DatasetList sets={sets} />
        ) : entries.length ? (
          <>
            {entries.slice((at - 1) * 12, at * 12).map((r, i) => (
              <button key={i} className="dv-data-entry" onClick={() => open(r)}>
                <Face agent={r.run.params.agent} />
                <span>
                  <b>{r.output?.title || r.row.text}</b>
                  <small>
                    {r.run.params.agent} · {sectors[r.run.params.sector]} · {r.row.source} · {r.run.id}
                  </small>
                </span>
                {r.output?.score != null && (
                  <span className={r.rejected ? 'dv-danger' : 'dv-good'}>
                    {r.output.score} 分{r.rejected ? ' · 未入选' : ''}
                  </span>
                )}
                <small>{stamp(r.run.start)}</small>
                <ChevronRight />
              </button>
            ))}
            <div className="dv-pages">
              <span>按执行记录展示，点击查看来源</span>
              <div className="dv-line">
                <button
                  className="dv-icon"
                  disabled={at === 1}
                  aria-label="上一页"
                  onClick={() => jump(at - 1)}
                >
                  <ChevronLeft />
                </button>
                {at} / {pages}
                <button
                  className="dv-icon"
                  disabled={at >= pages}
                  aria-label="下一页"
                  onClick={() => jump(at + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
          </>
        ) : (
          <Empty title="没有匹配的沙盒资料" text="请调整筛选条件，或先完成一次相关 Agent 调试。" />
        )}
      </section>
      <p className="dv-muted">
        这里只显示沙盒输入与模拟产出。将结果送入另一个 Agent 时，会保留上游任务 ID，不写入正式业务数据。
      </p>
      {record && <RecordDetail record={record} close={() => open(undefined)} />}
    </>
  )
}
