import { lazy, Suspense, useId, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  FileCheck2,
  Send,
  Inbox,
  CircleCheckBig,
  Radio,
  CalendarClock,
  Check,
  Clock3,
  ArrowRight,
} from 'lucide-react'
import { useApp, useData, openPanel } from './store.ts'
import {
  day,
  stamp,
  shortDate,
  date,
  agents,
  crewIds,
  platforms,
  isLive,
  needsClip,
  ratio,
  time,
} from './model.ts'
import type { Task, Media, Stage } from './model.ts'
import { openItem } from './links.ts'
import { jobStats } from './production.ts'
import { aggregate } from './flow.ts'
import {
  PageTitle,
  SectionTitle,
  PlatformTag,
  Select,
  Empty,
  BotFace,
  More,
  MediaLine,
  ChannelSelect,
  Dates,
} from './ui.tsx'
import type { Icon } from './ui.tsx'
const Trend = lazy(() => import('./chart.tsx'))
function Spark({ numbers }: { numbers: number[] }) {
  const id = useId()
  const min = Math.min(...numbers),
    max = Math.max(...numbers)
  const coords = numbers.map((n, i) => [
    2 + (i * 102) / (numbers.length - 1),
    max === min ? 20 : 33 - ((n - min) / (max - min)) * 26,
  ])
  // Smooth each segment without overshooting a local maximum.
  let d = 'M ' + coords[0].join(' ')
  for (let i = 1; i < coords.length; i++) {
    const [x, y] = coords[i - 1],
      [u, v] = coords[i]
    d += ' C ' + (x + (u - x) * 0.45) + ' ' + y + ' ' + (u - (u - x) * 0.45) + ' ' + v + ' ' + u + ' ' + v
  }
  return (
    <svg className="spark" viewBox="0 0 110 45" aria-label={'近七日依次为 ' + numbers.join('、')} role="img">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + ' V45 H2Z'} fill={'url(#' + id + ')'} />
      <path d={d} stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <circle
        cx={104}
        cy={coords.at(-1)![1]}
        r="3.3"
        fill="currentColor"
        stroke="var(--panel)"
        strokeWidth="1.4"
      />
    </svg>
  )
}
function Kpi({
  name,
  values,
  icon: Icon,
  hue,
  go,
  unit,
}: {
  name: string
  values: number[]
  icon: Icon
  hue: string
  go: () => void
  unit: string
}) {
  const num = values.at(-1)!,
    delta = num - values.at(-2)!
  return (
    <button className={'metric panel ' + hue} onClick={go}>
      <div className="metric-title">
        <div className="metric-icon">
          <Icon />
        </div>
        {name}
        <ChevronRight className="metric-more" />
      </div>
      <div className="metric-body">
        <div>
          <b>{num}</b>
          <span>{unit}</span>
        </div>
        <Spark numbers={values} />
      </div>
      <div className="metric-delta">
        较昨日{' '}
        <span>
          {delta === 0 ? (
            '持平'
          ) : delta > 0 ? (
            <>
              <ArrowUpRight />
              {delta}
            </>
          ) : (
            <>
              <ArrowDownRight />
              {-delta}
            </>
          )}
        </span>
      </div>
    </button>
  )
}
function kpis(tasks: Task[], byId: Map<string, Media>, blocked: Set<string>) {
  const output = [[], [], [], []] as number[][]
  const posts = tasks.filter((t) => !isLive(byId.get(t.mid)!))
  for (let i = 6; i >= 0; i--) {
    const a = day(Date.now(), -i),
      b = i ? day(a, 1) : Date.now() + 1
    output[0].push(aggregate(posts.filter((t) => t.published && t.published >= a && t.published < b)).valid)
    output[1].push(
      posts.filter(
        (t) =>
          !needsClip(byId.get(t.mid)!) &&
          (i === 0
            ? !blocked.has(t.mid) && t.status === 'open' && !t.issue
            : t.created < b && (!t.claimed || t.claimed >= b)),
      ).length,
    )
    output[2].push(
      posts.filter((t) =>
        i === 0
          ? !blocked.has(t.mid) && t.status === 'posting' && !t.issue && !t.warned
          : t.reviewed && t.reviewed < b && (!t.published || t.published >= b),
      ).length,
    )
    output[3].push(posts.filter((t) => t.published && t.published >= a && t.published < b).length)
  }
  return output
}
export function Overview() {
  const { media, tasks, byId, db, sector, taskMap, blocked } = useData(),
    nav = useNavigate()
  const [channel, setChannel] = useState('')
  const currentDay = day()
  const pending = media.filter(
    (m) =>
      !blocked.has(m.id) &&
      taskMap.get(m.id)?.status === 'open' &&
      !taskMap.get(m.id)?.issue &&
      !isLive(m) &&
      !needsClip(m) &&
      (!channel || m.platform === channel),
  )
  const live = tasks.filter(
    (t) => isLive(byId.get(t.mid)!) && !t.published && t.due >= day() && t.due < day(Date.now(), 1),
  )
  const data = useMemo(() => kpis(tasks, byId, blocked), [media, tasks, byId, blocked, currentDay])
  const stats: [string, Icon, string, Stage, string][] = [
    ['有效咨询', FileCheck2, 'blue', 'review', '条'],
    ['待领取', Inbox, 'orange', 'open', '条'],
    ['待发布', Send, 'purple', 'posting', '条'],
    ['今日已发布', CircleCheckBig, 'green', 'published', '条'],
  ]
  const issues = tasks.filter((t) => (t.issue || t.warned) && !isLive(byId.get(t.mid)!))
  return (
    <>
      <PageTitle title="经营总览" meta={<Dates text={shortDate(Date.now())} />}>
        <button className="btn" onClick={() => nav('/admin/live')}>
          <Radio />
          今日待播 {live.length} 场
        </button>
        <button className="btn primary new-btn" onClick={() => nav('/admin/schedule')}>
          <CalendarClock />
          任务调度
        </button>
      </PageTitle>
      {issues.length > 0 && (
        <button className="warn issue-banner" onClick={() => nav('/admin/matrix?source=all&filter=异常')}>
          有 {issues.length} 条任务遇到问题，查看处理
          <ArrowRight />
        </button>
      )}
      <div className="metrics">
        {stats.map(([name, icon, color, , unit], i) => (
          <Kpi
            name={name}
            key={name}
            values={data[i]}
            icon={icon}
            hue={color}
            unit={unit}
            go={() =>
              nav(
                i === 0 || i === 3
                  ? '/admin/results?range=1'
                  : '/admin/matrix?source=all&filter=' + (i === 1 ? '待领取' : '待发布'),
              )
            }
          />
        ))}
      </div>
      <div className="dash-grid">
        <section className="panel queue-panel">
          <SectionTitle title="待领取素材" detail={<span className="count">{pending.length}</span>}>
            <div className="actions">
              <ChannelSelect value={channel} onChange={setChannel} />
              <More to="/admin/matrix?source=all&filter=待领取" />
            </div>
          </SectionTitle>
          <div className="review-list">
            {pending.slice(0, 5).map((m) => (
              <MediaLine
                m={m}
                key={m.id}
                info={stamp(m.updated)}
                action="查看"
                onClick={() => (isLive(m) ? openPanel({ kind: 'media', id: m.id }) : openItem(m.id))}
              />
            ))}
            {!pending.length && (
              <Empty
                title="当前没有待领取素材"
                sub={channel ? '切换其他平台查看内容' : '可以继续准备下一批内容。'}
              />
            )}
          </div>
        </section>
        <section className="panel agents-panel">
          <SectionTitle title="数字员工">
            <More to="/admin/agents" />
          </SectionTitle>
          <div className="bot-list">
            {crewIds.map((bot) => {
              const a = agents[bot],
                stats = jobStats(db, sector, bot),
                r = stats.last
              return (
                <button className="bot-line" key={bot} onClick={() => openPanel({ kind: 'agent', bot })}>
                  <BotFace n={bot} />
                  <div className="bot-desc">
                    <strong>{a.name}</strong>
                    <span>
                      {stats.node
                        ? stats.node.action + ' · ' + stats.list.length + ' 项'
                        : stats.reason || r?.result || r?.action || a.job}
                    </span>
                  </div>
                  <span
                    className={
                      'bot-state ' + (stats.state === '已完成' || stats.state === '运行中' ? '' : 'paused')
                    }
                  >
                    {stats.state === '已完成' ? <Check /> : <Clock3 />}
                    {stats.state}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      </div>
      <Insights />
    </>
  )
}
export function Insights({
  selected = '',
  span,
  setSpan,
  mode = 'post',
  account = '',
  hideChannels = false,
}: {
  selected?: string
  account?: string
  span?: string
  setSpan?: (v: string) => void
  mode?: string
  hideChannels?: boolean
}) {
  const { tasks, byId } = useData(),
    nav = useNavigate(),
    sector = useApp((s) => s.sector)
  const [windowSize, setWindowSize] = useState('7')
  const range = span || windowSize
  const count = Number(range),
    currentDay = day()
  const info = useMemo(() => {
    const jobs = tasks.filter(
      (t) =>
        t.published &&
        t.published >= day(Date.now(), 1 - count) &&
        (!account || t.account === account) &&
        (!selected || byId.get(t.mid)?.platform === selected) &&
        (mode === 'live') === isLive(byId.get(t.mid)!),
    )
    const labels: string[] = [],
      pubs: number[] = [],
      inquiries: (number | null)[] = []
    for (let i = count - 1; i >= 0; i--) {
      const a = day(Date.now(), -i)
      const row = aggregate(jobs.filter((t) => day(t.published!) === a))
      labels.push(date(a).replace('-', '.'))
      pubs.push(row.published)
      inquiries.push(row.filled ? row.valid : null)
    }
    const bins = platforms
      .filter((p) => p !== '抖音直播')
      .map((p) => ({ p, ...aggregate(jobs.filter((t) => byId.get(t.mid)!.platform === p)) }))
      .sort((a, b) => b.published - a.published)
    return { labels, pubs, inquiries, bins, total: jobs.length }
  }, [tasks, byId, count, selected, mode, account, currentDay])
  return (
    <div className={hideChannels ? '' : 'dash-grid insights'}>
      <section className="panel chart-panel">
        <SectionTitle title={mode === 'live' ? '直播使用趋势' : '发布与获客趋势'}>
          {!span && (
            <Select
              value={range}
              onChange={setSpan || setWindowSize}
              options={[
                ['7', '近 7 天'],
                ['14', '近 14 天'],
                ['30', '近 30 天'],
              ]}
              label="趋势范围"
            />
          )}
        </SectionTitle>
        <div className="chart-legend">
          <span>{mode === 'live' ? '直播场次' : '发布量'}</span>
          <span>有效咨询</span>
        </div>
        {info.total ? (
          <Suspense fallback={<div className="trend-view loading" />}>
            <Trend
              key={sector}
              metric={mode === 'live' ? '直播场次' : '发布量'}
              labels={info.labels}
              pubs={info.pubs}
              inquiries={info.inquiries}
            />
          </Suspense>
        ) : (
          <Empty title="所选时段还没有登记记录" />
        )}
      </section>
      {!hideChannels && (
        <section className="panel channels">
          <SectionTitle title="渠道发布占比">
            <More text="效果复盘" to={'/admin/results?range=' + range} />
          </SectionTitle>
          <div className="channel-list">
            {info.bins.map((b, i) => (
              <button
                key={b.p}
                className="channel-row"
                onClick={() => nav('/admin/results?range=' + range + '&platform=' + b.p)}
              >
                <PlatformTag p={b.p} />
                <div className={'channel-track n' + i}>
                  <span style={{ width: (info.total ? (b.published / info.total) * 100 : 0) + '%' }} />
                </div>
                <b>{b.published}</b>
                <span>{ratio(b.published, info.total)}</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
export function RunBadge({ at }: { at: number }) {
  return <span className="hint">{day(at) === day() ? time(at) : stamp(at)}</span>
}
