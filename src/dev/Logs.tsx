import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, RotateCcw, Search, Square, X } from 'lucide-react'
import { marketPage } from '../../tools/market/types.ts'
import { sectors } from '../model.ts'
import { agents, promptName } from './catalog.ts'
import { inspect, matchesRun } from './engine.ts'
import type { Run } from './engine.ts'
import { useDev } from './state.tsx'
import {
  amount,
  Empty,
  Face,
  Heading,
  integer,
  runUrl,
  Samples,
  seconds,
  Select,
  stamp,
  StatusTag,
} from './ui.tsx'
import { Progress, Report } from './RunReport.tsx'

export function RunList({
  runs,
  compact = false,
  reset,
}: {
  runs: Run[]
  compact?: boolean
  reset?: () => void
}) {
  const { now } = useDev()
  if (!runs.length)
    return reset ? (
      <Empty title="没有匹配的记录" text="调整搜索内容或筛选项后再试。">
        <button className="dv-link" onClick={reset}>
          清空筛选
        </button>
      </Empty>
    ) : (
      <Empty />
    )
  return (
    <div className={'dv-table' + (compact ? ' dv-short' : '')}>
      <div className="dv-tr dv-th" aria-hidden="true">
        <span>Agent</span>
        <span className="dv-id">任务 ID</span>
        <span className="dv-model-col">模型</span>
        <span className="dv-state-col">状态</span>
        <span className="dv-time-col">耗时</span>
        <span className="dv-token-col">Token</span>
        <span className="dv-fee-col">预估费用</span>
        <span className="dv-at">执行时间</span>
        <span />
      </div>
      {runs.map((r) => {
        const info = inspect(r, now)
        return (
          <Link to={runUrl(r.id)} key={r.id} className="dv-tr" title={'查看执行详情 · ' + r.id}>
            <span className="dv-row-agent">
              <Face agent={r.params.agent} />
              <span>
                {r.params.agent} Agent{!compact && <small>{sectors[r.params.sector]}</small>}
              </span>
            </span>
            <span className="dv-id" title={r.id}>
              {r.id}
            </span>
            <span className="dv-model-col" title={r.params.model.name}>
              {r.params.model.name}
            </span>
            <span className="dv-state-col">
              <StatusTag status={info.status} />
            </span>
            <span className="dv-time-col">{seconds(info.elapsed)}</span>
            <span className="dv-token-col">{integer(info.tokens)}</span>
            <span className="dv-fee-col">{amount(info.cost)}</span>
            <time className="dv-at" dateTime={new Date(r.start).toISOString()}>
              {stamp(r.start)}
            </time>
            <ChevronRight />
          </Link>
        )
      })}
    </div>
  )
}
export function HistoryTabs({ queue = false }: { queue?: boolean }) {
  const { data } = useDev()
  return (
    <div className="dv-history-tabs">
      <Link to="/dev/logs" aria-current={!queue ? 'page' : undefined}>
        工作流执行日志
      </Link>
      <Link to="/dev/queue" aria-current={queue ? 'page' : undefined}>
        任务队列 <small>{data.queue.length}</small>
      </Link>
      <Link to={marketPage + '?history=1'}>实跑记录</Link>
    </div>
  )
}
export function Logs() {
  const { visible, now } = useDev()
  const [search, set] = useSearchParams()
  const q = search.get('q') || '',
    agent = search.get('agent') || '',
    status = search.get('status') || '',
    sector = search.get('sector') || ''
  function filter(key: string, value: string) {
    const next = new URLSearchParams(search)
    next.delete('page')
    if (value) next.set(key, value)
    else next.delete(key)
    set(next, { replace: true })
  }
  const rows = visible.filter((r) => {
    const p = r.params
    return (
      (!agent || p.agent === agent) &&
      (!status || inspect(r, now).status === status) &&
      (!sector || p.sector === sector) &&
      matchesRun(r, q, now)
    )
  })
  const size = 12
  const pages = Math.max(1, Math.ceil(rows.length / size))
  const page = Math.max(1, Math.min(pages, Math.floor(Number(search.get('page')) || 1)))
  const clear = () => set({}, { replace: true })
  const filtered = !!(q || agent || status || sector)
  return (
    <>
      <Heading title="执行记录">
        <Samples />
        <Link to="/dev/debug" className="dv-btn dv-primary">
          <RotateCcw />
          前往调试台
        </Link>
      </Heading>
      <HistoryTabs />
      <section className="dv-panel dv-log">
        <div className="dv-filters">
          <div className="dv-input">
            <Search />
            <input
              value={q}
              aria-label="搜索日志"
              placeholder="搜索任务 ID、模型或资料"
              onChange={(e) => filter('q', e.target.value)}
            />
            {q && (
              <button className="dv-icon" aria-label="清除搜索" onClick={() => filter('q', '')}>
                <X />
              </button>
            )}
          </div>
          <Select aria-label="筛选 Agent" value={agent} onChange={(e) => filter('agent', e.target.value)}>
            <option value="">全部 Agent</option>
            {agents.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
          <Select aria-label="筛选业务线" value={sector} onChange={(e) => filter('sector', e.target.value)}>
            <option value="">全部业务线</option>
            {Object.entries(sectors).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select aria-label="筛选状态" value={status} onChange={(e) => filter('status', e.target.value)}>
            <option value="">全部状态</option>
            {['成功', '失败', '运行中', '已暂停', '已停止'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          {filtered && (
            <button className="dv-link" onClick={clear}>
              重置
            </button>
          )}
        </div>
        <RunList runs={rows.slice((page - 1) * size, page * size)} reset={filtered ? clear : undefined} />
        {rows.length > 0 && (
          <div className="dv-pages">
            <span>共 {rows.length} 条记录</span>
            <div className="dv-line">
              <button
                className="dv-icon"
                disabled={page <= 1}
                aria-label="上一页"
                onClick={() => filter('page', String(page - 1))}
              >
                <ChevronLeft />
              </button>
              <span>
                第 {page} / {pages} 页
              </span>
              <button
                className="dv-icon"
                disabled={page >= pages}
                aria-label="下一页"
                onClick={() => filter('page', String(page + 1))}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      </section>
    </>
  )
}
export function LogDetail() {
  const { id } = useParams()
  const { runs, now, stop } = useDev()
  const r = runs.find((entry) => entry.id === id)
  if (!r)
    return (
      <section className="dv-panel">
        <Empty title="找不到这次执行" text="请核对任务 ID，或在原来的浏览器和端口打开记录。">
          <Link className="dv-link" to="/dev/logs">
            返回执行日志
          </Link>
        </Empty>
      </section>
    )
  const p = r.params
  const status = inspect(r, now).status
  return (
    <>
      <Heading title="执行详情" extra={<span className="dv-muted">{r.sample ? '示例' : '本地调试'}</span>}>
        <Link className="dv-btn" to="/dev/logs">
          <ArrowLeft />
          返回日志
        </Link>
        {status === '运行中' || status === '已暂停' ? (
          <button className="dv-btn dv-stop" onClick={() => stop(r.id)}>
            <Square />
            停止调试
          </button>
        ) : (
          <Link className="dv-btn dv-primary" to={'/dev/debug?from=' + r.id}>
            <RotateCcw />
            重新调试
          </Link>
        )}
      </Heading>
      <div className="dv-split dv-detail">
        <section className="dv-panel">
          <header className="dv-section">
            <h2>执行快照</h2>
            <StatusTag status={status} />
          </header>
          <div className="dv-detail-body">
            <h3>
              <Face agent={p.agent} />
              {p.agent} Agent
            </h3>
            <dl>
              <div>
                <dt>任务 ID</dt>
                <dd>{r.id}</dd>
              </div>
              <div>
                <dt>执行时间</dt>
                <dd>
                  {new Date(r.start).getFullYear()}/{stamp(r.start)}
                </dd>
              </div>
              <div>
                <dt>业务线</dt>
                <dd>{sectors[p.sector]}</dd>
              </div>
              <div>
                <dt>数据来源</dt>
                <dd>{[...p.sources, ...(p.material.trim() ? ['手动输入'] : [])].join('、')}</dd>
              </div>
              <div>
                <dt>模型</dt>
                <dd>
                  {p.model.name} · {p.model.style}
                </dd>
              </div>
              <div>
                <dt>模型 ID</dt>
                <dd>{p.model.code}</dd>
              </div>
              <div>
                <dt>Prompt 版本</dt>
                <dd>{promptName(p.prompt)}</dd>
              </div>
              <div>
                <dt>工作流</dt>
                <dd>
                  v{p.flow?.version ?? 1}
                  {p.flow?.custom ? ' 临时参数' : ''} · {p.flow?.nodes.length ?? 6} 个节点
                </dd>
              </div>
              {r.group && (
                <div>
                  <dt>A/B 实验</dt>
                  <dd>
                    <Link to={'/dev/lab?group=' + r.group} className="dv-link">
                      实验组 {r.variant} · 对比结果
                    </Link>
                  </dd>
                </div>
              )}
              {p.originId && (
                <div>
                  <dt>上游任务</dt>
                  <dd>
                    <Link className="dv-link" to={runUrl(p.originId)}>
                      {p.originId}
                    </Link>
                  </dd>
                </div>
              )}
              {r.scheduled && (
                <div>
                  <dt>队列任务</dt>
                  <dd>{r.scheduled}</dd>
                </div>
              )}
              {r.previous && (
                <div>
                  <dt>对照记录</dt>
                  <dd>
                    <Link className="dv-link" to={runUrl(r.previous)}>
                      {r.previous}
                    </Link>
                  </dd>
                </div>
              )}
            </dl>
            <div className="dv-note">记录使用执行时的参数。修改模型和提示词不会改变历史结果。</div>
          </div>
        </section>
        <Progress run={r} agent={p.agent} detail />
      </div>
      <Report run={r} detail />
    </>
  )
}
