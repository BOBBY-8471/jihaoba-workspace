import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowUpRight, ChevronLeft, ChevronRight, RotateCcw, Search } from 'lucide-react'
import { agents } from './catalog.ts'
import { inspect, modelStep } from './engine.ts'
import { useDev } from './state.tsx'
import { amount, Empty, Heading, integer, Samples, Select, stamp, StatusTag } from './ui.tsx'
import { nodeUrl, replayUrl } from './Trace.tsx'

export default function Monitor() {
  const { now, visible, data, update } = useDev()
  const [params] = useSearchParams()
  const [days, period] = useState(Number(params.get('days')) || 0)
  const boundary = new Date(now)
  if (days === 1) boundary.setTime(now - 86400000)
  else {
    boundary.setHours(0, 0, 0, 0)
    boundary.setDate(boundary.getDate() - days + 1)
  }
  const [model, filter] = useState(params.get('model') ?? '')
  const [agent, pick] = useState('')
  const [tab, choose] = useState(params.get('tab') === 'errors' ? 2 : params.get('tab') === 'fees' ? 1 : 0)
  const [q, search] = useState('')
  const [page, jump] = useState(1)
  const [status, select] = useState('open')
  const models = [...new Map(visible.map((r) => [r.params.model.code, r.params.model.name])).entries()]
  const wanted = q.trim().toLowerCase()
  const filtered = visible.filter(
    (r) =>
      (!days || r.start >= +boundary) &&
      (!agent || r.params.agent === agent) &&
      (!model || r.params.model.code === model) &&
      (!wanted ||
        [
          r.id,
          r.params.model.name,
          r.params.model.code,
          r.params.agent,
          ...inspect(r, now).calls.map((c) => c.id),
        ].some((s) => s.toLowerCase().includes(wanted))),
  )
  const calls = filtered.flatMap((r) => inspect(r, now).calls.map((c, i) => ({ ...c, r, i })))
  const errors = filtered.filter((r) => inspect(r, now).status === '失败')
  const shown = errors.filter((r) => status === 'all' || (status === 'open') !== data.resolved.includes(r.id))
  const stats = models
    .map(([code, name]) => {
      const group = calls.filter((c) => c.r.params.model.code === code)
      return {
        name,
        code,
        total: group.length,
        cost: group.reduce((s, c) => s + c.cost, 0),
        input: group.reduce((s, c) => s + c.input, 0),
        output: group.reduce((s, c) => s + c.output, 0),
      }
    })
    .filter((m) => m.total)
    .sort((a, b) => b.cost - a.cost)
  const cost = stats.reduce((s, m) => s + m.cost, 0)
  const tokens = stats.reduce((s, m) => s + m.input + m.output, 0)
  const size = 12
  const total = [calls.length, stats.length, shown.length][tab]
  const pages = Math.max(1, Math.ceil(total / size))
  const at = Math.min(pages, page)
  const start = (at - 1) * size
  return (
    <>
      <Heading title="调用与监控">
        <Samples />
      </Heading>
      <section className="dv-panel dv-monitor">
        <div className="dv-filters">
          <div className="dv-input">
            <Search />
            <input
              value={q}
              placeholder="搜索任务 ID、调用 ID 或模型"
              aria-label="搜索调用"
              onChange={(e) => {
                search(e.target.value)
                jump(1)
              }}
            />
          </div>
          <Select
            aria-label="监控 Agent"
            value={agent}
            onChange={(e) => {
              pick(e.target.value)
              jump(1)
            }}
          >
            <option value="">全部 Agent</option>
            {agents.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </Select>
          <Select
            aria-label="监控模型"
            value={model}
            onChange={(e) => {
              filter(e.target.value)
              jump(1)
            }}
          >
            <option value="">全部模型</option>
            {models.map(([code, name]) => (
              <option value={code} key={code}>
                {name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="监控时段"
            value={days}
            onChange={(e) => {
              period(+e.target.value)
              jump(1)
            }}
          >
            <option value="0">全部时段</option>
            <option value="1">近 24 小时</option>
            <option value="7">近 7 天</option>
            <option value="14">近 14 天</option>
          </Select>
          {!!(model || agent || q || days) && (
            <button
              className="dv-text"
              onClick={() => {
                filter('')
                pick('')
                search('')
                period(0)
                jump(1)
              }}
            >
              重置
            </button>
          )}
        </div>
        <div className="dv-monitor-strip">
          {[
            ['模拟调用', integer(calls.length)],
            ['Token 用量', integer(tokens)],
            ['预估费用', amount(cost)],
            ['失败任务', errors.length],
          ].map(([label, v]) => (
            <div key={label}>
              <small>{label}</small>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <div className="dv-tabs">
          {['调用日志', '费用分布', '异常记录'].map((name, i) => (
            <button
              key={name}
              aria-pressed={i === tab}
              onClick={() => {
                choose(i)
                jump(1)
              }}
            >
              {name}
            </button>
          ))}
        </div>
        {tab === 2 && (
          <div className="dv-between dv-sets-info">
            <small>重试后成功的调用仅在调用日志中显示</small>
            <Select
              aria-label="处理状态"
              value={status}
              onChange={(e) => {
                select(e.target.value)
                jump(1)
              }}
            >
              <option value="open">待处理</option>
              <option value="closed">已处理</option>
              <option value="all">全部异常</option>
            </Select>
          </div>
        )}
        {!total ? (
          <Empty
            title={tab === 2 ? '没有匹配的异常' : '暂无匹配的调用'}
            text="调整筛选条件或运行一次调试。"
          />
        ) : tab === 0 ? (
          <>
            <div className="dv-monitor-row dv-th">
              <span>调用 ID / 时间</span>
              <span>模型 / Agent</span>
              <span>状态</span>
              <span>用时</span>
              <span>输入 → 输出</span>
              <span>预估费用</span>
              <span />
            </div>
            {calls.slice(start, start + size).map((c) => (
              <Link key={c.id} to={nodeUrl(c.r, modelStep(c.r))} className="dv-monitor-row">
                <span>
                  <code>{c.id}</code>
                  <small>
                    {stamp(c.r.start)}
                    {c.i > 0 ? ' · 重试 ' + c.i : ''}
                  </small>
                </span>
                <span>
                  <b>{c.r.params.model.name}</b>
                  <small>
                    {c.r.params.agent} · v{c.r.params.prompt.version}
                  </small>
                </span>
                <span>
                  <StatusTag status={c.state} />
                  {c.error && <small>{c.error}</small>}
                </span>
                <span>{c.ms} ms</span>
                <span>
                  {integer(c.input)} → {integer(c.output)}
                </span>
                <span>{amount(c.cost)}</span>
                <ChevronRight />
              </Link>
            ))}
          </>
        ) : tab === 1 ? (
          stats.slice(start, start + size).map((m) => (
            <article className="dv-job" key={m.code}>
              <div className="dv-between">
                <b>
                  {m.name} · {m.total} 次
                </b>
                <strong>
                  {amount(m.cost)}　{cost ? ((100 * m.cost) / cost).toFixed(1) : '0'}%
                </strong>
              </div>
              <div className="dv-cost-bar">
                <i style={{ width: (cost ? (100 * m.cost) / cost : 0) + '%' }} />
              </div>
              <div className="dv-between">
                <small>
                  输入 {integer(m.input)} · 输出 {integer(m.output)} Token
                </small>
                <button
                  className="dv-link"
                  onClick={() => {
                    filter(m.code)
                    choose(0)
                    jump(1)
                  }}
                >
                  查看调用
                  <ArrowUpRight />
                </button>
              </div>
            </article>
          ))
        ) : (
          shown.slice(start, start + size).map((r) => {
            const failed = r.steps.length - 1
            const resolved = data.resolved.includes(r.id)
            return (
              <article className="dv-job" key={r.id}>
                <div className="dv-between">
                  <b>
                    {r.sample ? '示例 · ' : ''}
                    {r.params.agent} · {r.steps[failed].name}
                  </b>
                  <small>
                    {stamp(r.start)} · {r.id}
                  </small>
                </div>
                <p className="dv-danger">{r.error}</p>
                <div className="dv-between">
                  <div className="dv-actions">
                    <Link to={nodeUrl(r, failed)} className="dv-link">
                      查看异常节点
                      <ArrowUpRight />
                    </Link>
                    <Link to={replayUrl(r, r.steps[failed].keys ? failed : 0)} className="dv-link">
                      <RotateCcw />
                      调整并重试
                    </Link>
                  </div>
                  <button
                    className="dv-text"
                    onClick={() =>
                      update({
                        resolved: resolved
                          ? data.resolved.filter((id) => id !== r.id)
                          : [...data.resolved, r.id],
                      })
                    }
                  >
                    {resolved ? '重新打开' : '标记已处理'}
                  </button>
                </div>
              </article>
            )
          })
        )}
        {total > 0 && (
          <div className="dv-pages">
            <span>共 {total} 条</span>
            <div className="dv-line">
              <button
                className="dv-icon"
                aria-label="上一页"
                disabled={at === 1}
                onClick={() => jump(at - 1)}
              >
                <ChevronLeft />
              </button>
              第 {at} / {pages} 页
              <button
                className="dv-icon"
                aria-label="下一页"
                disabled={at === pages}
                onClick={() => jump(at + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          </div>
        )}
      </section>
      <small>
        按所选范围内的全部历史快照汇总。每次重试单独计量，复用已有返回不增加调用次数。未连接真实服务。
      </small>
    </>
  )
}
