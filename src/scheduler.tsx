import { channels } from './model.ts'
import { PlatformIcon } from './ui.tsx'
import { DepartmentBoard } from './journey.tsx'
import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Activity,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Clock3,
  Cpu,
  FileText,
  Film,
  History,
  Image as ImageIcon,
  ListChecks,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Timer,
  Workflow,
  Zap,
} from 'lucide-react'
import {
  agents,
  currentBots,
  canTake,
  date,
  day,
  isLive,
  localInput,
  lookup,
  shortDate,
  stamp,
  time,
  videoModes,
} from './model.ts'
import type { Job, Policy, Priority, Resource, VideoMode } from './model.ts'
import { close, hosted, mutate, notify, openPanel, useData } from './store.ts'
import {
  BotFace,
  Empty,
  Modal,
  More,
  PageTitle,
  SearchBox,
  SectionTitle,
  Select,
  Timeline,
  useFilters,
  usePage,
  PlatformTag,
  type Icon,
} from './ui.tsx'
import {
  compareJobs,
  controlJob,
  estimateMs,
  isActive,
  jobName,
  pendingReason,
  priorityNames,
  progressOf,
  reschedule,
  resourceFor,
  resourceNames,
  statusOf,
  spent,
} from './production.ts'
import {
  choices,
  defaultPolicy,
  defaults,
  fill,
  timers,
  dailySelection,
  heartbeat,
  inventory,
  logEvent,
  savePolicy,
  scheduleFor,
  todayBatches,
  validateRules,
} from './planner.ts'

export const goJob = (id: string) => openPanel({ kind: 'job', id })
export const goOrder = () => openPanel({ kind: 'order' })
const labelMap: Record<string, string> = {
  已完成: 'ok',
  成品就绪: 'ok',
  已发布: 'ok',
  已取消: 'off',
  待重试: 'bad',
  失败: 'bad',
  异常: 'bad',
  已暂停: 'amber',
  待启动: 'amber',
  预算不足: 'amber',
  已排期: 'violet',
  等待依赖: 'off',
  运行中: 'blue',
  排队中: 'plain',
  待拍摄: 'amber',
  待领取: 'blue',
  返工中: 'bad',
  待核对: 'amber',
  待发布: 'violet',
}
export function Pill({ value, tone }: { value: string; tone?: string }) {
  return (
    <span className={'s-pill ' + (tone || labelMap[value] || 'off')}>
      <i />
      {value}
    </span>
  )
}
type Tab = [string, string, Icon?]
export function NavStrip({
  tabs,
  value,
  select,
}: {
  tabs: Tab[]
  value: string
  select: (v: string) => void
}) {
  return (
    <div className="s-nav">
      {tabs.map(([key, name, I]) => (
        <button key={key} aria-pressed={value === key} onClick={() => select(key)}>
          {I && <I />}
          {name}
        </button>
      ))}
    </div>
  )
}
export function ChannelPicker({
  value,
  onChange,
  live = false,
  onlyLive = false,
}: {
  value: string[]
  onChange: (c: string[]) => void
  live?: boolean
  onlyLive?: boolean
}) {
  return (
    <div className="channel-choose channel-grid">
      {[...channels, '朋友圈', '抖音直播']
        .filter((p) => (onlyLive ? p === '抖音直播' : p !== '抖音直播' || live))
        .map((p) => (
          <div className="route-choice" key={p}>
            <b>
              <PlatformIcon p={p as (typeof channels)[number]} />
              {p}
            </b>
            {choices
              .filter((c) => c.endsWith('·' + p))
              .map((c) => {
                const on = value.includes(c)
                return (
                  <button
                    key={c}
                    type="button"
                    className="pick-chip"
                    aria-label={c}
                    aria-pressed={on}
                    onClick={() => onChange(on ? value.filter((x) => x !== c) : [...value, c])}
                  >
                    <span>{on && <Check />}</span>
                    {c.split('·')[0]}
                  </button>
                )
              })}
            {p === '朋友圈' && <small>仅图文</small>}
            {p === '抖音直播' && <small>独立排期</small>}
          </div>
        ))}
    </div>
  )
}
export function Toggle({
  checked,
  onChange,
  label,
  sub,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  sub?: string
}) {
  return (
    <label className="s-toggle">
      <span>
        <strong>{label}</strong>
        {sub && <small>{sub}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}
export const subtitle = (n: number) =>
  n >= 3600000
    ? Math.ceil(n / 3600000) + ' 小时'
    : n >= 60000
      ? Math.ceil(n / 60000) + ' 分钟'
      : Math.max(1, Math.ceil(n / 1000)) + ' 秒'
const tabs: Tab[] = [
  ['home', '部门看板', Workflow],
  ['summary', '任务总览', Activity],
  ['queue', '任务队列', ListChecks],
  ['calendar', '排期日历', CalendarDays],
  ['rules', '调度规则', SlidersHorizontal],
  ['logs', '执行记录', History],
]
export function Schedule() {
  const { get, set } = useFilters(),
    view = get('view', 'home'),
    { policy } = useData()
  const nav = useNavigate()
  return (
    <div className="s-main">
      <PageTitle
        title="任务调度中心"
        meta={
          <Pill
            value={policy.enabled ? '自动调度中' : '自动计划已关闭'}
            tone={policy.enabled ? 'ok' : 'off'}
          />
        }
      >
        <button className="btn" onClick={() => nav('/admin/matrix')}>
          <Workflow />
          成品中心
        </button>
        <button className="btn primary" onClick={goOrder}>
          <Plus />
          新建任务
        </button>
      </PageTitle>
      <NavStrip tabs={tabs} value={view} select={(v) => (v === view ? null : set('view', v))} />
      {view === 'queue' ? (
        <Queue />
      ) : view === 'calendar' ? (
        <Calendar />
      ) : view === 'rules' ? (
        <Rules />
      ) : view === 'logs' ? (
        <Logs />
      ) : view === 'summary' ? (
        <Summary />
      ) : (
        <DepartmentBoard />
      )}
    </div>
  )
}
export function Numbers({
  items,
}: {
  items: {
    label: string
    num: string | number
    unit?: string
    note: string
    icon: Icon
    tone: string
    go?: () => void
  }[]
}) {
  return (
    <div className="s-numbers">
      {items.map(({ label, num, unit, note, icon: I, tone, go }) => {
        const content = (
          <>
            <div className="s-number-name">
              <span className={'metric-icon ' + tone}>
                <I />
              </span>
              {label}
              {go && <ChevronRight />}
            </div>
            <div className="s-val">
              {num}
              <small>{unit}</small>
            </div>
            <div className="s-note">{note}</div>
          </>
        )
        return go ? (
          <button className={'s-number panel ' + tone} key={label} onClick={go}>
            {content}
          </button>
        ) : (
          <div className={'s-number panel ' + tone} key={label}>
            {content}
          </div>
        )
      })}
    </div>
  )
}
function Summary() {
  const { jobs, db, policy, sector } = useData()
  const nav = useNavigate(),
    today = day(),
    now = Date.now()
  const batch = todayBatches(db, sector),
    active = jobs.filter(isActive)
  const done = jobs.filter((j) => j.finished && j.finished >= today)
  const autoVersions = jobs.filter(
    (j) =>
      j.kind === 'create' &&
      j.created >= today &&
      !j.schedule?.cancelled &&
      ['每日计划', '库存补充'].includes(j.schedule!.origin),
  ).length
  const scope = jobs.filter(
    (j) =>
      !j.schedule?.cancelled &&
      ((j.schedule!.start >= today && j.schedule!.start < day(today, 1)) ||
        (j.finished && j.finished >= today) ||
        (isActive(j) && j.schedule!.start < today)),
  )
  const run = active.filter((j) => statusOf(db, j) === '运行中')
  const fail = active.filter((j) => j.error || j.schedule!.due < now || statusOf(db, j) === '预算不足')
  const future = active.filter((j) => j.schedule!.start > now)
  const waiting = active.filter((j) => statusOf(db, j) === '等待依赖')
  const timed = scheduleFor(db, sector, now),
    used = spent(db, sector, now)
  const next = timed.find((t) => t.enabled && !t.event && t.at > now)
  const eligible = dailySelection(db, sector, now).length
  const queue = (s = '') => nav('/admin/schedule?view=queue' + (s ? '&state=' + s : ''))
  return (
    <div className="s-stack">
      <Numbers
        items={[
          {
            label: '今日排期',
            num: scope.length,
            unit: '项',
            note: '自动 ' + batch.length + ' 套 / ' + autoVersions + ' 份 · 含母稿及其他任务',
            icon: CalendarClock,
            tone: 'blue',
            go: () => queue('今日'),
          },
          {
            label: '运行中',
            num: run.length,
            unit: '项',
            note:
              '排队 ' +
              active.filter((j) => statusOf(db, j) === '排队中').length +
              ' 项 · 等待依赖 ' +
              waiting.length +
              ' 项',
            icon: Activity,
            tone: 'purple',
            go: () => queue('运行中'),
          },
          {
            label: '今日完成',
            num: done.length,
            unit: '项',
            note:
              '母稿 ' +
              done.filter((j) => j.kind === 'master').length +
              ' 份 · 渠道任务 ' +
              done.filter((j) => j.kind !== 'master').length +
              ' 项',
            icon: CircleCheck,
            tone: 'green',
            go: () => queue('今日完成'),
          },
          {
            label: '需处理',
            num: fail.length,
            unit: '项',
            note: '失败、超期或预算不足',
            icon: ShieldAlert,
            tone: 'orange',
            go: () => queue('需处理'),
          },
        ]}
      />
      <div className="s-cols">
        <section className="panel item-pad s-today">
          <SectionTitle title="今日调度" detail={<span className="hint">{shortDate(now)}</span>}>
            <More to="/admin/schedule?view=calendar" text="查看排期" />
          </SectionTitle>
          <div className="s-automatic">
            <div className="s-auto-text">
              <span className="s-auto-icon">
                <Zap />
              </span>
              <div>
                <b>
                  {policy.enabled
                    ? '每天 ' + policy.clock + ' 优选前 ' + policy.top + ' 个选题'
                    : '自动计划已关闭'}
                </b>
                <small>
                  {policy.minScore} 分起 · 每套 {policy.channels.filter((c) => c.startsWith('图文')).length}{' '}
                  图文 + {policy.channels.filter((c) => c.startsWith('视频')).length} 视频 · 目标{' '}
                  {policy.top * policy.channels.length} 份
                </small>
              </div>
            </div>
            <button className="text-btn" onClick={() => nav('/admin/schedule?view=rules')}>
              <Settings2 />
              调整规则
            </button>
          </div>
          <div className="s-timeline">
            {timed
              .filter(
                (t) =>
                  (t.enabled || !!t.event || !policy.enabled) &&
                  ['hot', 'score', 'daily', 'shelf', 'restock', 'report'].includes(t.key),
              )
              .map((t) => (
                <button
                  className={'s-stop ' + (t.event ? 'finished' : t.at === next?.at ? 'next' : '')}
                  key={t.key}
                  onClick={() => nav('/admin/schedule?view=' + (t.event ? 'logs' : 'calendar&track=routine'))}
                  title={t.event ? stamp(t.event.at) + ' 执行 · ' + t.event.detail : t.label}
                >
                  <time>{time(t.at)}</time>
                  <span>
                    <i>{t.event ? <Check /> : <Clock3 />}</i>
                  </span>
                  <b>
                    {
                      (
                        {
                          hot: '热点整理',
                          score: '选题评分',
                          daily: '自动生产',
                          shelf: '库存检查',
                          restock: '补充检查',
                          report: '经营复盘',
                        } as Record<string, string>
                      )[t.key]
                    }
                  </b>
                </button>
              ))}
          </div>
          <div className="s-today-foot">
            <span>
              <Timer />
              {policy.enabled
                ? next
                  ? '下一项　' + time(next.at) + ' ' + next.label
                  : '今日定时计划已结束'
                : '已保留原有任务'}
            </span>
            <span>{future.length} 项待启动</span>
          </div>
        </section>
        <section className="panel item-pad s-cpu">
          <SectionTitle title="并发资源">
            <span className="hint">占用 / 上限</span>
          </SectionTitle>
          <div className="s-meters">
            {(['copy', 'image', 'video'] as Resource[]).map((key, i) => {
              const I = [FileText, ImageIcon, Film][i],
                n = run.filter((j) => resourceFor(j.sequence[j.cursor]) === key).length
              const cap = policy.caps[key]
              return (
                <button
                  key={key}
                  className={'s-meter ' + key}
                  onClick={() => nav('/admin/schedule?view=queue&resource=' + key)}
                >
                  <span>
                    <I />
                    {resourceNames[key]}
                  </span>
                  <i>
                    {Array.from({ length: cap }, (_, x) => (
                      <em key={x} className={x < n ? 'on' : ''} />
                    ))}
                  </i>
                  <span>
                    <b>{n}</b> / {cap}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="s-today-foot">
            <span>
              <Cpu />
              今日模拟成本
            </span>
            <span>
              ¥{used.toFixed(2)} / {policy.budget ? '¥' + policy.budget : '不限额'}
            </span>
          </div>
        </section>
      </div>
      {policy.enabled && eligible < policy.top && (
        <div className="note warn">
          <ShieldAlert />
          <span>
            下批可选 {eligible} 个，目标 {policy.top} 个。补充已评分选题后可继续生产。
          </span>
          <button className="text-btn" onClick={() => nav('/admin/ideas?tab=ideas')}>
            查看选题池
          </button>
        </div>
      )}
      <Queue brief />
      <p className="hint">
        {hosted
          ? '本机服务可在关闭网页后继续调度，需保持电脑和服务运行。'
          : '离线模式在页面打开时推进排期，重新打开会检查当日计划。'}{' '}
        生成使用本地模板，不调用外部模型或付费服务。
      </p>
    </div>
  )
}
const states = [
  '今日',
  '进行中',
  '运行中',
  '排队中',
  '已排期',
  '等待依赖',
  '已暂停',
  '待启动',
  '待重试',
  '失败',
  '预算不足',
  '需处理',
  '今日完成',
  '已完成',
  '已取消',
]
function Queue({ brief = false }: { brief?: boolean }) {
  const { db, jobs, byId } = useData()
  const { get, set } = useFilters(),
    nav = useNavigate(),
    clear = () => nav('/admin/schedule?view=queue')
  const [q, search] = useState('')
  const state = brief ? '进行中' : get('state', '全部'),
    resource = brief ? '' : get('resource'),
    bot = brief ? '' : get('bot')
  const today = day(),
    now = Date.now()
  const rows = useMemo(
    () =>
      jobs
        .map((j) => {
          const node = j.sequence[Math.min(j.cursor, j.sequence.length - 1)]
          return { j, node, state: statusOf(db, j), m: byId.get(j.mid), title: jobName(db, j) }
        })
        .filter(({ j, node, state: s, m, title }) => {
          const slot = j.schedule!,
            active = isActive(j)
          if (
            q &&
            ![title, m?.platform, j.id, agents[node.bot].name, slot.author]
              .join(' ')
              .toLowerCase()
              .includes(q.trim().toLowerCase())
          )
            return false
          if (bot && +bot !== node.bot) return false
          if (resource && resourceFor(node) !== resource) return false
          if (state === '今日')
            return (
              !slot.cancelled &&
              ((slot.start >= today && slot.start < day(today, 1)) ||
                (!!j.finished && j.finished >= today) ||
                (active && slot.start < today))
            )
          if (state === '今日完成') return j.finished && j.finished >= today
          if (state === '进行中') return active
          if (state === '需处理') return active && (j.error || slot.due < Date.now() || s === '预算不足')
          return state === '全部' || state === s
        })
        .sort((a, b) => {
          const rank = (s: string) =>
            [
              '失败',
              '待重试',
              '预算不足',
              '运行中',
              '排队中',
              '待启动',
              '等待依赖',
              '已暂停',
              '已排期',
              '已完成',
              '已取消',
            ].indexOf(s)
          if (!isActive(a.j) && !isActive(b.j))
            return (
              (b.j.finished || b.j.schedule!.cancelled || 0) - (a.j.finished || a.j.schedule!.cancelled || 0)
            )
          return rank(a.state) - rank(b.state) || compareJobs(a.j, b.j)
        }),
    [jobs, db, byId, bot, resource, q, state, today],
  )
  const { slice, pager } = usePage(rows, 12)
  const shown = brief ? rows.slice(0, 6) : slice
  return (
    <section className="panel item-pad queue-box">
      {brief ? (
        <SectionTitle title="当前任务" detail={<span className="count">{rows.length}</span>}>
          <More to="/admin/schedule?view=queue" text="全部任务" />
        </SectionTitle>
      ) : (
        <div className="s-tools">
          <SearchBox
            value={q}
            onChange={(v) => {
              search(v)
              set('pg', '')
            }}
            placeholder="搜索选题、编号或员工"
          />
          <Select
            label="任务状态"
            options={['全部', ...states]}
            value={state}
            onChange={(v) => set('state', v)}
          />
          <Select
            label="并发资源"
            options={[
              ['', '全部资源'],
              ['copy', '文案'],
              ['image', '图文'],
              ['video', '视频'],
            ]}
            value={resource}
            onChange={(v) => set('resource', v)}
          />
          <Select
            label="数字员工"
            options={[
              ['', '全部员工'],
              ...currentBots.map((i) => [String(i), agents[i].name] as [string, string]),
            ]}
            value={bot}
            onChange={(v) => set('bot', v)}
          />
          <span className="hint">共 {rows.length} 项</span>
          {(state !== '全部' || resource || bot || q) && (
            <button
              className="text-btn"
              onClick={() => {
                search('')
                clear()
              }}
            >
              清除筛选
            </button>
          )}
        </div>
      )}
      <div className="queue-grid q-head">
        <span>任务 / 来源</span>
        <span>执行岗位</span>
        <span>计划开始 / 截止</span>
        <span>执行进度</span>
        <span>优先级</span>
        <span>状态</span>
        <span />
      </div>
      {shown.map(({ j, node, state: s, m, title }) => {
        const slot = j.schedule!,
          progress = progressOf(j),
          I = j.kind === 'master' ? FileText : m?.video ? Film : m?.live ? Activity : ImageIcon
        return (
          <button key={j.id} className="queue-grid q-line" onClick={() => goJob(j.id)}>
            <div className="q-title">
              <span className={'s-kind ' + (m?.video ? 'video' : m?.live ? 'live' : m ? 'image' : 'copy')}>
                <I />
              </span>
              <div>
                <strong title={title}>{title}</strong>
                <small>
                  {!m ? '共享母稿' : m.platform + ' · ' + (m.video ? '视频' : m.live ? '直播' : '图文')}　
                  {slot.origin}
                </small>
              </div>
            </div>
            <div className="q-agent">
              <BotFace n={node.bot} />
              <div>
                <b>{agents[node.bot].name}</b>
                <small>{node.action}</small>
              </div>
            </div>
            <div className="q-time">
              <b>{stamp(slot.start)}</b>
              <small className={slot.due < now && isActive(j) ? 'danger' : ''}>{stamp(slot.due)} 截止</small>
            </div>
            <div className="q-progress">
              <span>{progress.percent}%</span>
              <div className="s-bar">
                <i style={{ width: progress.percent + '%' }} />
              </div>
            </div>
            <span className={'q-priority p' + slot.priority}>{priorityNames[slot.priority]}</span>
            <Pill value={s} />
            <ChevronRight />
          </button>
        )
      })}
      {!shown.length && (
        <Empty
          title={brief ? '当前没有排队任务' : '没有匹配的任务'}
          sub={brief ? '新的定时计划将在到点后自动加入。' : '调整筛选或新建一条排期。'}
        />
      )}
      {!brief && pager}
    </section>
  )
}

function Calendar() {
  const { db, jobs, sector } = useData()
  const { get, set } = useFilters()
  const [base, move] = useState(day()),
    [week, scale] = useState(false),
    [bot, filter] = useState('')
  const view = get('track', 'production'),
    routine = view === 'routine'
  const reset = () => set('pg', '')
  const start = week ? day(base, -((new Date(base).getDay() + 6) % 7)) : base,
    end = day(start, week ? 7 : 1)
  const nav = useNavigate(),
    now = Date.now()
  const windowSize = end - start
  const x = (n: number) => Math.max(0, Math.min(100, ((n - start) * 100) / windowSize))
  const days = Array.from({ length: week ? 7 : 1 }, (_, i) => day(start, i))
  const routines = days
    .flatMap((d) => scheduleFor(db, sector, d))
    .filter((t) => !bot || String(t.bot) === bot)
  const filtered = jobs
    .filter(
      (j) =>
        !j.schedule!.cancelled &&
        j.schedule!.start < end &&
        j.schedule!.due > start &&
        (!bot || j.sequence.some((n) => n.bot === +bot)),
    )
    .sort(
      (a, b) =>
        Number(isActive(b)) - Number(isActive(a)) ||
        a.schedule!.start - b.schedule!.start ||
        compareJobs(a, b),
    )
  const { slice, pager } = usePage(filtered, 16)
  return (
    <section className="panel item-pad cal-box">
      <div className="s-tools">
        <button
          className="iconbtn"
          aria-label="上一时段"
          onClick={() => {
            move(day(base, week ? -7 : -1))
            reset()
          }}
        >
          <ChevronLeft />
        </button>
        <h2>{week ? date(start, true) + ' 至 ' + date(day(end, -1)) : shortDate(start)}</h2>
        <button
          className="iconbtn"
          aria-label="下一时段"
          onClick={() => {
            move(day(base, week ? 7 : 1))
            reset()
          }}
        >
          <ChevronRight />
        </button>
        <button
          className="btn small"
          onClick={() => {
            move(day())
            reset()
          }}
        >
          今天
        </button>
        <input
          aria-label="跳至日期"
          className="date-jump"
          type="date"
          value={date(base, true)}
          onChange={(e) => {
            if (e.target.value) {
              move(+new Date(e.target.value + 'T00:00'))
              reset()
            }
          }}
        />
        <div className="s-grow" />
        <Select
          label="按岗位看排期"
          value={bot}
          onChange={(v) => {
            filter(v)
            reset()
          }}
          options={[
            ['', '全部岗位'],
            ...currentBots.map((i) => [String(i), agents[i].name] as [string, string]),
          ]}
        />
        <div className="tabs compact">
          <button
            aria-pressed={!week}
            onClick={() => {
              scale(false)
              reset()
            }}
          >
            日
          </button>
          <button
            aria-pressed={week}
            onClick={() => {
              scale(true)
              reset()
            }}
          >
            周
          </button>
        </div>
      </div>
      <div className="s-hint-row">
        <div className="tabs compact">
          <button aria-pressed={!routine} onClick={() => set('track', 'production')}>
            生产任务 · {filtered.length}
          </button>
          <button aria-pressed={routine} onClick={() => set('track', 'routine')}>
            定时计划 · {new Set(routines.map((t) => t.key)).size}
          </button>
        </div>
        <div className="s-grow" />
        <span className="s-dot" />
        <span>{routine ? '待执行' : '计划开始至截止'}</span>
        <span className="s-dot green" />
        <span>已完成</span>
        {!routine && (
          <>
            <span className="s-dot amber" />
            <span>已超时</span>
          </>
        )}
        <span className="hint">竖线表示当前时间</span>
      </div>
      <div className="cal-scroll">
        <div
          className={'gantt ' + (week ? 'weekly' : '')}
          style={{ '--spacing': 100 / (week ? 7 : 12) + '%' } as React.CSSProperties}
        >
          <div className="g-row g-top">
            <b>{routine ? '例行计划 / 岗位' : '制作任务 / 进度'}</b>
            <div>
              {Array.from({ length: week ? 7 : 12 }, (_, i) => (
                <span key={i} style={{ left: (i * 100) / (week ? 7 : 12) + '%' }}>
                  {week
                    ? date(days[i]) + ' 周' + '一二三四五六日'[i]
                    : String(i * 2).padStart(2, '0') + ':00'}
                </span>
              ))}
            </div>
          </div>
          {routine &&
            Array.from(new Set(routines.map((t) => t.key))).map((k) => {
              const series = routines.filter((t) => t.key === k),
                first = series[0]
              return (
                <button
                  key={k}
                  className="g-row"
                  onClick={() => nav('/admin/schedule?view=' + (first.event ? 'logs' : 'rules'))}
                >
                  <div className="g-name">
                    <BotFace n={first.bot} />
                    <span>
                      {first.label}
                      <small>
                        {time(first.at)} · {first.enabled ? agents[first.bot].name : '已停用'}
                      </small>
                    </span>
                  </div>
                  <div className="g-track">
                    {series.map((t) => (
                      <span
                        className={'g-pulse ' + (t.event ? 'complete' : !t.enabled ? 'off' : '')}
                        key={t.at}
                        style={{ left: 'clamp(0px,' + x(t.at) + '%,calc(100% - 8px))' }}
                        title={
                          t.label +
                          ' · ' +
                          stamp(t.at) +
                          ' · ' +
                          (t.event?.detail || (t.enabled ? '计划中' : '已停用'))
                        }
                      />
                    ))}
                  </div>
                </button>
              )
            })}
          {!routine &&
            slice.map((j) => {
              const s = j.schedule!,
                x0 = x(s.start),
                x1 = x(s.due)
              const n = j.sequence[Math.min(j.cursor, j.sequence.length - 1)],
                status = statusOf(db, j)
              return (
                <button
                  className="g-row"
                  key={j.id}
                  onClick={() => goJob(j.id)}
                  title={jobName(db, j) + ' · ' + stamp(s.start) + ' 至 ' + stamp(s.due) + ' · ' + status}
                >
                  <div className="g-name">
                    <BotFace n={n.bot} />
                    <span>
                      {jobName(db, j)}
                      <small>
                        {j.kind === 'master' ? '共享母稿' : db.media.find((m) => m.id === j.mid)?.platform} ·{' '}
                        {agents[n.bot].name} · {status}
                      </small>
                    </span>
                  </div>
                  <div className="g-track">
                    <span
                      className={'g-block ' + (j.finished ? 'complete' : s.due < now ? 'over' : '')}
                      style={{ left: x0 + '%', width: x1 - x0 + '%' }}
                    >
                      {x1 - x0 > 17 && time(s.start) + ' – ' + time(s.due)}
                    </span>
                  </div>
                </button>
              )
            })}
          {now >= start && now < end && (
            <div className="g-now">
              <span style={{ left: x(now) + '%' }} />
            </div>
          )}
        </div>
      </div>
      {!routine && pager}
      {!(routine ? routines.length : filtered.length) && (
        <Empty
          title={routine ? '该岗位暂无定时计划' : '此时段还没有制作任务'}
          sub={
            routine
              ? '选择其他岗位，或查看生产任务。'
              : '每日选题到点后生成制作任务。可先查看定时计划或手动新建任务。'
          }
        >
          <button className="btn" onClick={() => set('track', routine ? 'production' : 'routine')}>
            {routine ? '查看生产任务' : '查看定时计划'}
          </button>
        </Empty>
      )}
      <p className="hint">
        {routine
          ? '圆点代表每天的执行时间。已完成的计划保留当时的排期，可在调度规则中修改后续计划。'
          : '横条表示计划开始到截止的范围。未完成任务优先显示，点击可查看步骤、调整排期。'}
      </p>
    </section>
  )
}
function Logs() {
  const { events, runs, db, jobs } = useData()
  const [type, pick] = useState('全部'),
    [q, search] = useState('')
  type Log = {
    id: string
    at: number
    name: string
    title: string
    detail: string
    type: string
    go?: () => void
  }
  const rows: Log[] = [
    ...events.map((e) => ({
      id: e.id,
      at: e.at,
      name: e.bot != null ? agents[e.bot].name : e.by,
      title: e.what,
      detail: (e.scheduledAt ? '计划 ' + time(e.scheduledAt) + ' · ' : '') + (e.detail || ''),
      type: '计划',
      go: e.briefIds?.length ? () => openPanel({ kind: 'brief', id: e.briefIds![0] }) : undefined,
    })),
    ...runs
      .filter((r) => r.media.length)
      .map((r) => ({
        id: r.id,
        at: r.time,
        name: agents[r.bot].name,
        title: r.action,
        detail: (r.result || '') + ' · ' + (db.media.find((m) => m.id === r.media[0])?.title || ''),
        type: '岗位',
        go: () => openPanel({ kind: 'media', id: r.media[0] }),
      })),
    ...jobs.flatMap((j) =>
      j
        .schedule!.history.filter((h) => h.by === '调度中心' && !h.what.includes(' · '))
        .map((h, i) => ({
          id: j.id + i,
          at: h.at,
          name: h.by,
          title: h.what,
          detail: (h.detail ? h.detail + ' · ' : '') + jobName(db, j),
          type: '任务',
          go: () => goJob(j.id),
        })),
    ),
  ]
  const list = rows
    .filter((e) => (type === '全部' || e.type === type) && (e.title + e.name + e.detail).includes(q.trim()))
    .sort((a, b) => b.at - a.at)
  const { slice, pager } = usePage(list, 15)
  return (
    <section className="panel item-pad">
      <div className="s-tools">
        <SearchBox value={q} onChange={search} placeholder="搜索执行记录" />
        <Select value={type} label="记录来源" options={['全部', '计划', '任务', '岗位']} onChange={pick} />
        <span className="hint">共 {list.length} 条记录</span>
      </div>
      {slice.map((e) => (
        <button key={e.id} className="s-log" disabled={!e.go} onClick={e.go}>
          <time>{stamp(e.at)}</time>
          <span>{e.name}</span>
          <strong>{e.title}</strong>
          <small>{e.detail}</small>
          {e.go && <ChevronRight />}
        </button>
      ))}
      {!list.length && <Empty title="没有匹配的记录" />}
      {pager}
    </section>
  )
}
export function NumField({
  label,
  n,
  change,
  min = 0,
  max = 999,
  unit,
}: {
  label: string
  n: number
  change: (v: number) => void
  min?: number
  max?: number
  unit?: string
}) {
  return (
    <label className="field">
      <span>
        {label}
        {unit && <small>（{unit}）</small>}
      </span>
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        step={1}
        value={Number.isNaN(n) ? '' : n}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  )
}
function Rules() {
  const { sector, policy, db } = useData()
  const [draft, put] = useState(() => structuredClone(policy)),
    [busy, lock] = useState(false)
  const [baseline, remember] = useState(() => JSON.stringify(policy))
  const dirty = JSON.stringify(draft) !== baseline
  function patch(value: Partial<Policy>) {
    put({ ...draft, ...value })
  }
  function number(
    key:
      | 'top'
      | 'max'
      | 'minScore'
      | 'hours'
      | 'floor'
      | 'stock'
      | 'budget'
      | 'attempts'
      | 'maxHeld'
      | 'holdHours'
      | 'quota',
    label: string,
    min: number,
    max: number,
    unit?: string,
  ) {
    return (
      <NumField
        n={draft[key]}
        label={label}
        min={min}
        max={max}
        unit={unit}
        change={(v) => patch({ [key]: v })}
      />
    )
  }
  const counts = inventory(db, sector)
  const target = Number.isFinite(draft.top) && draft.top > 0 ? draft.top : 0
  const current = todayBatches(db, sector)
  const scheduledToday = new Set(
    db
      .plan!.logs.filter((e) => e.sector === sector && e.what === '每日计划' && e.at >= day())
      .flatMap((e) => e.briefIds || []),
  ).size
  const room = Number.isFinite(draft.max)
    ? Math.max(0, Math.min(target - scheduledToday, draft.max - current.length))
    : 0
  async function save(run = false) {
    try {
      validateRules(draft)
    } catch (e) {
      return notify((e as Error).message, true)
    }
    lock(true)
    let n = 0
    const ok = await mutate((d) => {
      if (JSON.stringify(d.plan!.rules[sector]) !== baseline) throw Error('规则已被修改，请重新打开')
      const now = Date.now()
      if (dirty) savePolicy(d, sector, draft, now)
      if (run) {
        n = fill(d, sector, '每日计划', now).length
        logEvent(d, sector, now, '手动检查今日名额', '新安排 ' + n + ' 套', { by: '运营负责人' })
      }
      heartbeat(d, now, true)
    })
    if (ok) remember(JSON.stringify(draft))
    if (ok)
      notify(
        run
          ? n
            ? '已追加 ' + n + ' 套生产任务'
            : '今日名额已满或暂时没有符合条件的新选题'
          : '调度规则已保存',
      )
    lock(false)
  }
  return (
    <div className="s-stack">
      <div className="s-rule-layout">
        <div className="s-stack">
          <section className="panel item-pad stack">
            <Toggle
              label="每日自动生产"
              sub="按评分从高到低取未生产的选题，跳过未评分和重复版本。"
              checked={draft.enabled}
              onChange={(v) => patch({ enabled: v })}
            />
            <div className="s-fields">
              <label className="field">
                每日开始时间
                <input type="time" value={draft.clock} onChange={(e) => patch({ clock: e.target.value })} />
              </label>
              {number('top', '优先选题数', 1, 100, '套')}
              {number('max', '每日自动上限', 1, 100, '含补充')}
              {number('minScore', '最低评分', 0, 100, '0–100')}
              {number('hours', '单批生产期限', 1, 72, '小时')}
              <label className="field">
                视频制作方式
                <Select
                  label="视频制作方式"
                  options={videoModes.map(
                    (m) =>
                      [
                        m,
                        m === '全 AI 视频'
                          ? '模板样片 · 模拟 AI'
                          : m === '数字人口播'
                            ? '数字人口播 · 待上传'
                            : m,
                      ] as [string, string],
                  )}
                  value={draft.mode}
                  onChange={(v) => patch({ mode: v as VideoMode })}
                />
              </label>
            </div>
            <div className="between">
              <h3>每套渠道版本</h3>
              <button className="inline-action" onClick={() => patch({ channels: [...defaults] })}>
                标准 4 图文 + 4 视频
              </button>
            </div>
            <ChannelPicker value={draft.channels} onChange={(channels) => patch({ channels })} />
            <div className="note">
              <Workflow />
              <span>
                每日优选 {target} 套 × {draft.channels.length} 个渠道版本，预计{' '}
                {target * draft.channels.length} 份。今天已选 {scheduledToday} 套，还可追加 {room} 套。
                <br />
                检查名额时跳过已制作的版本，实际产量取决于可用选题。请在发布前确认账号支持相应形式。
              </span>
            </div>
          </section>
          <section className="panel item-pad stack">
            <div className="between">
              <h2>每日定时计划</h2>
              <span className="hint">按本机时间执行</span>
            </div>
            <p className="hint">
              开启每日自动生产后生效。已运行过的计划当天不重复执行，错过的计划在恢复运行时补做当天一次。选题和生产按各自时间执行，建议先评分再生产。
            </p>
            <div className="routine-list">
              {timers
                .filter((t) => t.key !== 'daily')
                .map((t) => {
                  const config = draft.routines?.[t.key] || { clock: t.clock, enabled: true }
                  const set = (v: Partial<typeof config>) =>
                    patch({ routines: { ...draft.routines, [t.key]: { ...config, ...v } } })
                  return (
                    <div className="routine-item" key={t.key}>
                      <BotFace n={t.bot} />
                      <div>
                        <strong>{t.label}</strong>
                        <small>{agents[t.bot].name}</small>
                      </div>
                      <input
                        aria-label={t.label + '时间'}
                        type="time"
                        value={config.clock}
                        onChange={(e) => set({ clock: e.target.value })}
                      />
                      <label className="s-toggle">
                        <input
                          type="checkbox"
                          checked={config.enabled}
                          aria-label={t.label}
                          role="switch"
                          onChange={(e) => set({ enabled: e.target.checked })}
                        />
                      </label>
                    </div>
                  )
                })}
            </div>
          </section>
          <section className="panel item-pad stack">
            <Toggle
              label="库存不足时自动补充"
              sub="每日优选启动后，每分钟按渠道检查。计入在产和待拍，避免重复投产。"
              checked={draft.replenish}
              onChange={(v) => patch({ replenish: v })}
            />
            <div className="form-grid">
              {number('floor', '低于此数补充', 0, 999, '份')}
              {number('stock', '补至目标库存', 1, 1000, '份')}
            </div>
            <div className="inv-mini">
              {draft.channels.map((k) => {
                const c = counts.get(k)!
                return (
                  <div key={k}>
                    <span>{k}</span>
                    <strong>{c.stock} 份</strong>
                    <small>
                      {c.wip} 在产 · {c.shoot} 待拍
                    </small>
                  </div>
                )
              })}
            </div>
            <p className="hint">仅对已启用的渠道补充。选题不足时等待新选题，不会使用未评分内容凑数。</p>
          </section>
        </div>
        <div className="s-stack">
          <section className="panel item-pad stack">
            <h2>资源限制</h2>
            <div className="form-grid">
              {(['copy', 'image', 'video'] as const).map((r) => (
                <NumField
                  key={r}
                  n={draft.caps[r]}
                  label={resourceNames[r] + '并发'}
                  min={1}
                  max={50}
                  change={(n) => patch({ caps: { ...draft.caps, [r]: n } })}
                />
              ))}
              {number('attempts', '失败重试次数', 0, 8)}
            </div>
            {number('budget', '每日模拟预算', 0, 999999, '元，0 为不限')}
            <p className="hint">
              按业务线独立控制。任务首次启动时计入模拟成本，额度不足延后至次日。仅做容量演示，无实际扣费。
            </p>
          </section>
          <section className="panel item-pad stack">
            <Toggle
              label="允许员工自主创作"
              checked={draft.employee}
              onChange={(v) => patch({ employee: v })}
              sub="发布人员和主播可按岗位选择未评分选题或复用母稿。"
            />
            <Toggle
              label="发布凭证必填"
              checked={!!draft.proofRequired}
              onChange={(v) => patch({ proofRequired: v })}
              sub="开启后需提供链接或截图。关闭时允许本人直接确认发布或直播。"
            />
            {number('maxHeld', '个人在手上限', 1, 50, '份')}
            {number('holdHours', '超时提醒', 1, 72, '小时')}
            {number('quota', '个人每日发布目标', 1, 200, '条')}
            <p className="hint">
              仅未开始核对的普通成品超时自动释放。已编辑、已核准或使用中的内容只提醒，拍摄和直播按各自排期执行。
            </p>
          </section>
        </div>
      </div>
      <div className="sticky-actions panel">
        <button className="text-btn" onClick={() => put(defaultPolicy())}>
          <RotateCcw />
          载入默认值
        </button>
        <div className="actions">
          <button className="btn" disabled={busy} onClick={() => save(true)}>
            <RefreshCw />
            {dirty ? '保存并检查今日名额' : '检查今日名额'}
          </button>
          <button className="btn primary" disabled={busy || !dirty} onClick={() => save()}>
            <Check />
            保存规则
          </button>
        </div>
      </div>
    </div>
  )
}

export function JobPanel({ id, work = false }: { id: string; work?: boolean }) {
  const { db, jobs, briefs, byId, person } = useData()
  const j = jobs.find(
    (x) => x.id === id && (!work || x.kind === 'master' || canTake(byId.get(x.mid)!, person)),
  )
  if (!j)
    return (
      <Modal title="任务已变更">
        <Empty />
      </Modal>
    )
  return (
    <JobInfo
      key={id}
      j={j}
      db={db}
      work={work}
      briefId={j.kind === 'master' ? briefs.find((b) => b.id === j.mid)?.id : byId.get(j.mid)?.batch}
    />
  )
}
function JobInfo({
  j,
  db,
  work,
  briefId,
}: {
  j: Job
  db: ReturnType<typeof useData>['db']
  work: boolean
  briefId?: string
}) {
  const now = Date.now(),
    slot = j.schedule!,
    state = statusOf(db, j),
    active = isActive(j),
    stats = progressOf(j),
    reason = pendingReason(db, j)
  const [edit, toggle] = useState(false),
    [start, setStart] = useState(localInput(slot.start)),
    [due, setDue] = useState(localInput(slot.due)),
    [priority, level] = useState<Priority>(slot.priority),
    [confirm, ask] = useState(false)
  const parent = slot.parent && db.jobs.find((p) => p.id === slot.parent)
  const m = j.kind === 'master' ? null : lookup(db.media, j.mid)
  const nodes = j.sequence
  const { person, byId } = useData()
  const children = db.jobs.filter(
    (c) => c.schedule?.parent === j.id && (!work || canTake(byId.get(c.mid)!, person)),
  )
  const cmd = async (action: Parameters<typeof controlJob>[2]) => {
    if (
      await mutate((d) => {
        controlJob(d, j.id, action)
        heartbeat(d)
      }, '任务状态已更新')
    ) {
      ask(false)
      if (action === 'now') setStart(localInput(Date.now()))
    }
  }
  const save = async () => {
    if (
      await mutate((d) => {
        reschedule(d, j.id, +new Date(start), +new Date(due), priority)
        heartbeat(d)
      }, '排期已更新')
    )
      toggle(false)
  }
  return (
    <Modal
      side
      title={
        <>
          任务详情 <Pill value={state} />
        </>
      }
      footer={
        work ? undefined : confirm ? (
          <>
            <button className="btn" onClick={() => ask(false)}>
              返回
            </button>
            <button className="btn red" onClick={() => cmd('cancel')}>
              确认取消{j.kind === 'master' ? '及下游任务' : ''}
            </button>
          </>
        ) : edit ? (
          <>
            <button className="btn" onClick={() => toggle(false)}>
              返回详情
            </button>
            <button className="btn primary" onClick={save}>
              <Check />
              保存排期
            </button>
          </>
        ) : active ? (
          <div className="actions">
            {['create', 'master'].includes(j.kind) && (
              <button className="btn danger" onClick={() => ask(true)}>
                <Square />
                取消任务
              </button>
            )}
            {!j.paused && !j.error && (
              <button className="btn" onClick={() => cmd('pause')}>
                <Pause />
                暂停
              </button>
            )}
            {j.error ? (
              <button className="btn primary" onClick={() => cmd('retry')}>
                <RefreshCw />
                重试
              </button>
            ) : j.paused || reason === '等待手动启动' ? (
              <button className="btn primary" onClick={() => cmd('resume')}>
                <Play />
                {j.paused ? '恢复' : '启动节点'}
              </button>
            ) : slot.start > now ? (
              <button className="btn primary" onClick={() => cmd('now')}>
                <Play />
                立即调度
              </button>
            ) : null}
          </div>
        ) : (
          <button className="btn primary" onClick={close}>
            完成
          </button>
        )
      }
    >
      <div className="stack">
        <div>
          <div className="meta">
            {m ? <PlatformTag p={m.platform} /> : <span>共享母稿</span>}
            <i />
            {slot.origin}
            <i />
            {slot.author || '调度中心'}
          </div>
          <h2 className="job-title">{jobName(db, j)}</h2>
        </div>
        {confirm && (
          <div className="note warn">
            将停止{j.kind === 'master' ? '此母稿及其未完成的下游任务' : '此任务'}，已生成草稿会保留。
          </div>
        )}
        {(j.error || reason || (slot.due < now && active)) && (
          <div className="note warn">
            {j.error || reason || '已过计划截止时间'}
            {slot.retry && ' · ' + stamp(slot.retry) + ' 自动重试'}
          </div>
        )}
        <div className="between">
          <h3>执行排期</h3>
          {!work && active && !edit && !confirm && (
            <button className="inline-action" onClick={() => toggle(true)}>
              <CalendarClock />
              调整排期
            </button>
          )}
        </div>
        {edit ? (
          <div className="stack">
            <label className="field">
              计划开始
              <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
            </label>
            <label className="field">
              计划截止
              <input type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            <PrioritySelect value={priority} change={level} />
          </div>
        ) : (
          <div className="detail-pairs">
            <span>
              计划开始<b>{stamp(slot.start)}</b>
            </span>
            <span>
              截止时间<b>{stamp(slot.due)}</b>
            </span>
            <span>
              优先级<b>{priorityNames[slot.priority]}</b>
            </span>
            <span>
              模拟成本<b>¥ {slot.cost.toFixed(2)}</b>
            </span>
            <span>
              实际开始<b>{slot.began ? stamp(slot.began) : '尚未开始'}</b>
            </span>
            <span>
              {active ? '剩余处理时长' : '结束时间'}
              <b>{active ? '约 ' + subtitle(estimateMs(j)) : stamp(j.finished || slot.cancelled!)}</b>
            </span>
          </div>
        )}
        {parent && (
          <button className="item-row" onClick={() => goJob(parent.id)}>
            <Workflow />
            <span>上游母稿 · {statusOf(db, parent)}</span>
            <ChevronRight />
          </button>
        )}
        <div>
          <div className="between">
            <h3>生产步骤</h3>
            <b>{stats.percent}%</b>
          </div>
          <div className="s-bar big">
            <i style={{ width: stats.percent + '%' }} />
          </div>
          {nodes.map((n, i) => (
            <button
              key={i}
              className="node-run"
              disabled={work}
              onClick={() => openPanel({ kind: 'agent', bot: n.bot })}
            >
              <BotFace n={n.bot} />
              <span>
                <strong>{agents[n.bot].name}</strong>
                <small>{n.action}</small>
              </span>
              <span>
                {i < j.cursor ? n.total : i === j.cursor ? j.count : 0} / {n.total} {n.unit}
              </span>
              {i < j.cursor ? <Check className="good" /> : <Clock3 />}
            </button>
          ))}
        </div>
        {briefId && (
          <button className="item-row" onClick={() => openPanel({ kind: 'brief', id: briefId })}>
            <FileText />
            <span>查看母稿与参考资料</span>
            <ChevronRight />
          </button>
        )}
        {m && !work && (
          <button className="btn primary" onClick={() => openPanel({ kind: 'media', id: m.id })}>
            <ArrowRight />
            {j.finished ? '查看产出与流转' : '查看素材草稿'}
          </button>
        )}
        {children.length > 0 && (
          <div>
            <h3>下游任务 · {children.length}</h3>
            {children.map((c) => {
              const v = lookup(db.media, c.mid)
              return (
                <button key={c.id} className="item-row" onClick={() => goJob(c.id)}>
                  <PlatformTag p={v.platform} />
                  <span>{isLive(v) ? '直播' : v.video ? '视频' : '图文'}</span>
                  <Pill value={statusOf(db, c)} />
                  <ChevronRight />
                </button>
              )
            })}
          </div>
        )}
        <details className="log-block">
          <summary>执行记录 · {slot.history.length}</summary>
          <Timeline entries={slot.history} />
        </details>
        <p className="hint">任务编号 {j.id} · 时长按本地步骤估计，未含等待时间。</p>
      </div>
    </Modal>
  )
}
export function PrioritySelect({ value, change }: { value: Priority; change: (p: Priority) => void }) {
  return (
    <label className="field">
      优先级
      <Select
        label="优先级"
        options={[
          ['3', '高'],
          ['2', '普通'],
          ['1', '低'],
        ]}
        value={String(value)}
        onChange={(v) => change(+v as Priority)}
      />
    </label>
  )
}
