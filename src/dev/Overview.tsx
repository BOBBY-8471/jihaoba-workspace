import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  AlertCircle,
  GitBranch,
  CalendarDays,
  ArrowRight,
  Play,
  Workflow,
  CircleCheck,
  Coins,
  Wallet,
  ChartNoAxesCombined,
} from 'lucide-react'
import { flowOf, inspect } from './engine.ts'
import type { Run } from './engine.ts'
import { agents } from './catalog.ts'
import { inputsFor, profile } from './session.ts'
import { NodeIcon } from './Controls.tsx'
import { nodeUrl } from './Trace.tsx'
import { useDev } from './state.tsx'
import {
  amount,
  debugUrl,
  Face,
  Heading,
  integer,
  monthDay,
  runUrl,
  Samples,
  seconds,
  Select,
  StatusTag,
} from './ui.tsx'
import { RunList } from './Logs.tsx'

const metrics = ['执行次数', 'Token 用量', '预估费用'] as const
const accents = ['#535af5', '#0bb998', '#9270ed', '#f39b37']
const palette = ['#565cf4', '#19bca4', '#f7aa41', '#9980ec', '#68a5f6', '#9aa6bc']
type Metric = (typeof metrics)[number]
function summarize(runs: Run[], now: number) {
  let success = 0,
    finished = 0,
    tokens = 0,
    cost = 0
  for (const run of runs) {
    const view = inspect(run, now)
    if (view.status === '成功') success++
    if (view.status === '成功' || view.status === '失败') finished++
    tokens += view.tokens
    cost += view.cost
  }
  return {
    执行次数: runs.length,
    执行成功率: finished ? (success / finished) * 100 : 0,
    'Token 用量': tokens,
    预估费用: cost,
    finished,
  }
}

function periods(days: number, now: number, runs: Run[]) {
  const hours = days === 1
  const length = hours ? 8 : days
  return Array.from({ length }, (_, i) => {
    const start = new Date(now)
    if (hours) start.setTime(now - (length - i) * 3 * 3600000)
    else {
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - (length - i - 1))
    }
    const end = new Date(start)
    if (hours) end.setTime(+start + 3 * 3600000)
    else end.setDate(end.getDate() + 1)
    const items = runs.filter((r) => r.start >= +start && r.start < +end)
    const hour = (d: Date) =>
      String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')
    return {
      label: hours ? hour(start) : monthDay(start),
      range: hours ? hour(start) + ' – ' + hour(end) : monthDay(start),
      items,
      ...summarize(items, now),
    }
  })
}

// A monotone cubic segment between adjacent samples avoids inventing peaks between days.
function line(values: number[], max: number) {
  const dx = 600 / (values.length - 1)
  const y = values.map((v) => 180 - (v / max) * 180)
  const slope = y.map((v, i) => {
    const prev = v - y[i - 1],
      next = y[i + 1] - v
    if (!i) return next
    if (i === y.length - 1) return prev
    return prev * next <= 0 ? 0 : (2 * prev * next) / (prev + next)
  })
  return y.reduce(
    (s, v, i) =>
      i
        ? s +
          ' C ' +
          (i - 2 / 3) * dx +
          ' ' +
          (y[i - 1] + slope[i - 1] / 3) +
          ' ' +
          (i - 1 / 3) * dx +
          ' ' +
          (v - slope[i] / 3) +
          ' ' +
          i * dx +
          ' ' +
          v
        : 'M 0 ' + v,
    '',
  )
}

function Curve({
  values,
  max,
  color,
  mini = false,
}: {
  values: number[]
  max: number
  color: string
  mini?: boolean
}) {
  const id = useId()
  const path = line(values, max)
  return (
    <svg className="dv-curve" aria-hidden="true" viewBox="0 0 600 180" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={mini ? 0.23 : 0.19} />
          <stop offset="100%" stopColor={color} stopOpacity=".005" />
        </linearGradient>
      </defs>
      <path d={path + ' L 600 180 L 0 180 Z'} fill={'url(#' + id + ')'} />
      <path
        d={path}
        stroke={color}
        fill="none"
        strokeWidth={mini ? 1.8 : 2.6}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
function Trend({ buckets }: { buckets: ReturnType<typeof periods> }) {
  const [metric, select] = useState<Metric>('执行次数')
  const [active, point] = useState<number | null>(null)
  const values = buckets.map((b) => b[metric])
  const top = Math.max(...values)
  const unit = Math.pow(10, Math.floor(Math.log10(top / 4 || 1)))
  const step = Math.max(
    metric === '预估费用' ? 0.0001 : 1,
    ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((m) => m * unit >= top / 4) ?? 10) * unit,
  )
  const max = step * 4
  function format(v: number, axis = false) {
    if (metric === '预估费用') return amount(v, axis ? Math.max(2, Math.ceil(-Math.log10(step))) : 4)
    if (axis && v >= 1000) return Number((v / 1000).toFixed(2)) + 'k'
    return integer(v)
  }
  return (
    <section className="dv-panel dv-trend">
      <header className="dv-section">
        <h2>执行趋势</h2>
        <div className="dv-segments">
          {metrics.map((m) => (
            <button key={m} aria-pressed={m === metric} onClick={() => select(m)}>
              {m === 'Token 用量' ? 'Token' : m === '预估费用' ? '费用' : m}
            </button>
          ))}
        </div>
      </header>
      {top === 0 ? (
        <div className="dv-zero">
          <ChartNoAxesCombined />
          所选时段暂无{metric}数据
        </div>
      ) : (
        <div className="dv-plot" data-buckets={buckets.length} data-cost={metric === '预估费用'}>
          {[4, 3, 2, 1, 0].map((t) => (
            <div key={t} className="dv-gridline" style={{ top: (4 - t) * 25 + '%' }}>
              <span>{format(t * step, true)}</span>
            </div>
          ))}
          <Curve values={values} max={max} color="var(--dv-primary)" />
          {buckets.map((b, i) => {
            const x = (i / (values.length - 1)) * 100,
              y = 100 - (values[i] / max) * 100
            const shown = i === active
            return (
              <div key={i} className={'dv-data' + (shown ? ' dv-hover' : '')} style={{ left: x + '%' }}>
                <i className="dv-point" style={{ top: y + '%' }} />
                <span className="dv-tick">{b.label}</span>
                <button
                  onPointerEnter={() => point(i)}
                  onPointerLeave={() => point(null)}
                  onFocus={() => point(i)}
                  onBlur={() => point(null)}
                  style={{ width: 'min(80px, ' + 100 / (values.length - 1) + 'cqw)' }}
                  aria-label={b.range + ' ' + metric + ' ' + format(values[i])}
                />
                {shown && (
                  <span
                    className={'dv-tip' + (x > 65 ? ' dv-end' : '')}
                    style={{ top: Math.max(0, y - 28) + '%' }}
                  >
                    {b.range}
                    <b>
                      {metric}　{format(values[i])}
                    </b>
                  </span>
                )}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Distribution({ runs, now }: { runs: Run[]; now: number }) {
  const [active, choose] = useState(-1)
  const counts = new Map<string, number>()
  for (const r of runs) {
    const view = inspect(r, now)
    if (!view.requested) continue
    const name = r.params.model.name
    counts.set(name, (counts.get(name) ?? 0) + view.calls.length)
  }
  const all = [...counts].sort((a, b) => b[1] - a[1])
  const total = all.reduce((sum, m) => sum + m[1], 0)
  const groups = all.slice(0, 5)
  if (all.length > 5) groups.push(['其他', all.slice(5).reduce((sum, m) => sum + m[1], 0)])
  let start = 0
  const current = groups[active]
  return (
    <section className="dv-panel dv-donut-panel">
      <header className="dv-section">
        <h2>模型调用占比</h2>
        <span className="dv-muted">按调用次数</span>
      </header>
      {!total ? (
        <div className="dv-zero">
          <ChartNoAxesCombined />
          所选时段暂无调用
        </div>
      ) : (
        <div className="dv-distribution">
          <div className="dv-donut">
            <svg viewBox="0 0 160 160" aria-hidden="true">
              {groups.map(([name, n], i) => {
                const share = (n / total) * 100,
                  gap = groups.length === 1 ? 0 : Math.min(0.75, share * 0.25)
                const offset = start
                start += share
                return (
                  <circle
                    key={name}
                    cx="80"
                    cy="80"
                    r="66"
                    fill="none"
                    stroke={palette[i]}
                    strokeWidth={active === i ? 23 : 19}
                    transform="rotate(-90 80 80)"
                    pathLength={100}
                    strokeDasharray={share - gap + ' ' + (100 - share + gap)}
                    strokeDashoffset={-offset}
                    onPointerEnter={() => choose(i)}
                    onPointerLeave={() => choose(-1)}
                  />
                )
              })}
            </svg>
            <div>
              <b>{integer(current?.[1] ?? total)}</b>
              <span>{current?.[0] ?? '总调用次数'}</span>
            </div>
          </div>
          <div className="dv-legend">
            {groups.map(([name, n], i) => (
              <div
                key={name}
                tabIndex={0}
                onPointerEnter={() => choose(i)}
                onPointerLeave={() => choose(-1)}
                onFocus={() => choose(i)}
                onBlur={() => choose(-1)}
              >
                <i style={{ background: palette[i] }} />
                <span title={name}>{name}</span>
                <b>{((n / total) * 100).toFixed(1)}%</b>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

function RunRibbon({ runs, days }: { runs: Run[]; days: number }) {
  const { now, data } = useDev()
  const [index, move] = useState(0)
  const at = Math.min(index, runs.length - 1)
  const r = runs[at]
  const unresolved = runs.filter(
    (run) => !data.resolved.includes(run.id) && inspect(run, now).status === '失败',
  )
  if (!r)
    return (
      <section className="dv-panel dv-first-run">
        <div className="dv-line">
          <GitBranch />
          <div>
            <h2>从一次调试开始</h2>
            <small>运行后可逐个节点检查输入、输出和评分依据。</small>
          </div>
        </div>
        <Link to="/dev/workflows" className="dv-btn">
          编辑工作流
          <ArrowRight />
        </Link>
      </section>
    )
  const v = inspect(r, now)
  const f = flowOf(r)
  const longest = Math.max(1, ...v.steps.map((s) => s.ms))
  return (
    <section className="dv-panel dv-ribbon">
      <header className="dv-section">
        <div className="dv-line">
          <GitBranch />
          <h2>执行链路</h2>
          <Link to={runUrl(r.id)} className="dv-ribbon-id">
            {r.id}
            <ArrowUpRight />
          </Link>
        </div>
        <div className="dv-line">
          <span className="dv-muted">{at === 0 ? '最近一次' : at + 1 + ' / ' + runs.length}</span>
          <button className="dv-icon" disabled={!at} aria-label="更新的执行" onClick={() => move(at - 1)}>
            <ChevronLeft />
          </button>
          <button
            className="dv-icon"
            disabled={at >= runs.length - 1}
            aria-label="更早的执行"
            onClick={() => move(at + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      </header>
      <div className="dv-ribbon-mid">
        <div className="dv-between">
          <div className="dv-line">
            <Face agent={r.params.agent} />
            <strong>{r.params.agent} Agent</strong>
            <StatusTag status={v.status} />
            <small>
              {r.sample ? '示例 · ' : ''}
              {r.params.model.name} · Prompt v{r.params.prompt.version}
              {r.params.prompt.experimental ? ' 草稿' : ''}
            </small>
          </div>
          <Link className="dv-link" to={runUrl(r.id)}>
            执行详情
            <ArrowRight />
          </Link>
        </div>
        <div className="dv-lane" data-wide={f.nodes.length > 6}>
          {v.steps.map((s, i) => (
            <Link
              key={i}
              className="dv-milestone"
              to={nodeUrl(r, i)}
              data-step={s.state}
              title={'检查 ' + s.name + ' · ' + s.detail}
            >
              <div>
                <NodeIcon node={f.nodes[i]} />
                <small>
                  {s.off ? '跳过' : s.reused ? '复用' : s.state === '成功' ? s.count + ' 条' : s.state}
                </small>
              </div>
              <b>{s.name}</b>
              <div>
                <span>
                  <i style={{ width: (100 * s.ms) / longest + '%' }} />
                </span>
                <time>{s.ms ? (s.ms >= 1000 ? seconds(s.ms) : s.ms + 'ms') : '—'}</time>
              </div>
              {i < v.steps.length - 1 && <ChevronRight />}
            </Link>
          ))}
        </div>
      </div>
      <footer>
        <div className="dv-line">
          <span>
            耗时 <b>{seconds(v.elapsed)}</b>
          </span>
          <span>
            Token <b>{integer(v.tokens)}</b>
          </span>
          <span>
            预估费用 <b>{amount(v.cost)}</b>
          </span>
        </div>
        {unresolved.length ? (
          <Link className="dv-text" to={'/dev/monitor?tab=errors&days=' + days}>
            <AlertCircle />
            {unresolved.every((x) => x.sample) ? '示例 · ' : ''}
            {unresolved.length} 条异常待查看
            <ChevronRight />
          </Link>
        ) : (
          <Link className="dv-link" to="/dev/monitor">
            查看调用
            <ChevronRight />
          </Link>
        )}
      </footer>
    </section>
  )
}

function AgentActivity({ runs }: { runs: Run[] }) {
  const { data, now } = useDev()
  return (
    <section className="dv-panel dv-activity">
      <header className="dv-section">
        <h2>Agent 运行情况</h2>
        <Link className="dv-link" to="/dev/agents">
          管理 Agent
          <ArrowRight />
        </Link>
      </header>
      <div className="dv-activity-head">
        <span>Agent</span>
        <span>当前模型</span>
        <span>最近 12 次 · 由新到旧</span>
        <span>成功 / 完成</span>
        <span>预估费用</span>
        <span />
      </div>
      {agents.map((a) => {
        const group = runs.filter((r) => r.params.agent === a)
        const p = inputsFor(data, a)
        const stats = summarize(group, now)
        const good = group.filter((r) => inspect(r, now).status === '成功').length
        return (
          <div key={a} className="dv-activity-row">
            <Link className="dv-line" to={'/dev/agents?agent=' + encodeURIComponent(a)}>
              <Face agent={a} />
              <b>{a}</b>
            </Link>
            <span>{profile(data, a).enabled ? p.model.name : '已停用'}</span>
            <div className="dv-mini-bars">
              {Array.from({ length: 12 }, (_, i) => {
                const r = group[i]
                if (!r) return <i key={i} />
                const status = inspect(r, now).status
                return (
                  <Link
                    key={r.id}
                    aria-label={a + ' ' + status + ' ' + r.id}
                    data-step={status}
                    title={r.id + ' · ' + status}
                    to={runUrl(r.id)}
                  />
                )
              })}
            </div>
            <span>
              {good} / {stats.finished}
            </span>
            <span>{amount(stats.预估费用)}</span>
            <Link className="dv-link" to={debugUrl(a)}>
              调试
              <ArrowUpRight />
            </Link>
          </div>
        )
      })}
    </section>
  )
}
export default function Overview() {
  const { now, visible } = useDev()
  const [days, setDays] = useState(7)
  const buckets = periods(days, now, visible)
  const runs = buckets.flatMap((b) => b.items).sort((a, b) => b.start - a.start)
  const total = summarize(runs, now)
  const tiles = [
    ['执行次数', Workflow, integer(total.执行次数), ''],
    [
      '执行成功率',
      CircleCheck,
      total.finished ? total.执行成功率.toFixed(1) : '—',
      total.finished ? '%' : '',
    ],
    ['Token 用量', Coins, integer(total['Token 用量']), ''],
    ['预估费用', Wallet, amount(total.预估费用, 2), ''],
  ] as const
  return (
    <>
      <Heading title="系统总览">
        <Samples />
        <Select
          icon={<CalendarDays />}
          aria-label="统计时段"
          value={days}
          onChange={(e) => setDays(+e.target.value)}
        >
          <option value="1">近 24 小时</option>
          <option value="7">近 7 天</option>
          <option value="14">近 14 天</option>
        </Select>
        <Link className="dv-btn dv-primary" to="/dev/debug">
          <Play fill="currentColor" />
          开始调试
        </Link>
      </Heading>
      <div className="dv-kpis">
        {tiles.map(([name, Icon, value, unit], i) => {
          const values = buckets.map((b) => b[name])
          const base = name === '执行成功率' ? Math.max(0, Math.min(...values) - 3) : 0
          return (
            <section
              key={name}
              className="dv-panel dv-kpi"
              title={name === '执行成功率' ? '成功次数 ÷（成功次数 + 失败次数）' : undefined}
            >
              <div className="dv-kpi-label">
                <span style={{ color: accents[i] }}>
                  <Icon />
                </span>
                {name}
              </div>
              <div>
                <strong>
                  {value}
                  {unit}
                </strong>
                <div className="dv-spark">
                  <Curve
                    mini
                    values={values.map((x) => x - base)}
                    max={Math.max(...values, 0.00001) - base}
                    color={accents[i]}
                  />
                </div>
              </div>
            </section>
          )
        })}
      </div>
      <RunRibbon runs={runs} days={days} />
      <div className="dv-charts">
        <Trend buckets={buckets} />
        <Distribution runs={runs} now={now} />
      </div>
      <AgentActivity runs={runs} />
      <section className="dv-panel dv-recent">
        <header className="dv-section">
          <h2>最近执行</h2>
          <Link className="dv-link" to="/dev/logs">
            查看全部 <ArrowRight />
          </Link>
        </header>
        <RunList runs={runs.slice(0, 6)} compact />
      </section>
    </>
  )
}
