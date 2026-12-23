import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  ChevronRight,
  Clock3,
  SlidersHorizontal,
  Network,
  Layers3,
  CheckCircle2,
  Image as Picture,
  Film,
  ClipboardCheck,
  CalendarDays,
  ExternalLink,
  GitFork,
  UserRoundCheck,
  ChartNoAxesCombined,
  Radio,
} from 'lucide-react'
import {
  channels,
  isVideo,
  platformBots,
  platformProfiles,
  time,
  stamp,
  shortDate,
  needsClip,
  marketBot,
  strategyBot,
} from './model.ts'
import type { Channel } from './model.ts'
import { useData, openPanel } from './store.ts'
import { BotFace, PlatformIcon, SectionTitle, Select, useFilters, More } from './ui.tsx'
import { productionData } from './metrics.ts'
import { todayBatches, scheduleFor } from './planner.ts'
import { statusOf } from './production.ts'
import { openItem } from './links.ts'

const fmt = (n: number, d: number) => (d ? Math.round((n * 100) / d) + '%' : '—')
function Bar({ done, n }: { done: number; n: number }) {
  return (
    <span className={'journey-progress' + (done && done === n ? ' full' : '')}>
      <i style={{ width: (n ? Math.min(100, (done * 100) / n) : 0) + '%' }} />
    </span>
  )
}
const linkTo = (p: Channel, kind = '', source = 'daily') =>
  '/admin/matrix?platform=' + p + '&source=' + source + '&view=cards' + (kind ? '&kind=' + kind : '')
const activeLabel = (state: string, done: number, n: number, paused: boolean) =>
  paused ? '已暂停' : !n ? '暂无任务' : done === n ? '已完成' : state || '待制作'
function Feed({ source = 'daily' }: { source?: string }) {
  const { db, sector, policy, ideas, hotspots } = useData()
  const nav = useNavigate()
  const data = productionData(db, sector, Date.now(), source)
  const { batches, events, active, totals, versions, lines, available, tasks, split } = data
  const activeBatches = batches.filter((b) => b.readyAt).length
  const marketDone = events.filter((t) => t.event).length
  const next = events.find((t) => !t.event)
  const info = [
    {
      title: '市场情报部',
      bot: marketBot,
      go: '/admin/ideas',
      n: events.length,
      done: marketDone,
      unit: '项情报任务',
      desc: next
        ? time(next.at) + ' ' + next.label
        : '热点池 ' + hotspots.length + ' 条 · 选题池 ' + ideas.filter((i) => !i.archived).length + ' 个',
    },
    {
      title: '营销策划部',
      bot: strategyBot,
      go: '/admin/briefs',
      n: batches.length,
      done: activeBatches,
      unit: '份母稿',
      desc: batches.length
        ? activeBatches === batches.length
          ? '母稿已就绪 · 按平台分发'
          : '等待 ' + (batches.length - activeBatches) + ' 份母稿完成'
        : policy.clock + ' 优选前 ' + policy.top + ' 个选题',
    },
    {
      title: '内容生产部',
      bot: -1,
      go: '/admin/matrix?source=' + source,
      n: totals.n,
      done: totals.done,
      unit: '份成品',
      desc:
        '图文 ' +
        totals.image.done +
        '/' +
        totals.image.n +
        ' · 视频 ' +
        totals.video.done +
        '/' +
        totals.video.n,
    },
  ]
  const published = versions.filter((m) => tasks.get(m.id)?.published)
  const claimed = versions.filter((m) => tasks.get(m.id)?.owner && !tasks.get(m.id)?.published)
  const other = versions.length - lines.length
  return (
    <div className="journey-feed">
      <div className="journey-tops">
        {info.map(({ title, bot, go, n, done, unit, desc }, i) => {
          const paused = bot >= 0 && db.paused.includes(sector + bot)
          return (
            <div key={title} className="j-top-wrap">
              <button className={'journey-top tone-' + i} onClick={() => nav(go)}>
                <span className="j-row">
                  {i === 2 ? (
                    <span className="j-ico">
                      <Layers3 />
                    </span>
                  ) : (
                    <BotFace n={bot} />
                  )}
                  <b>{title}</b>
                  <ChevronRight />
                </span>
                <span className="j-row j-stat">
                  <strong>
                    {done} <em>/ {n}</em>
                  </strong>
                  <span>{unit}</span>
                  <small className={paused ? 'j-warn' : done && done === n ? 'j-good' : ''}>
                    {paused ? '已暂停' : fmt(done, n)}
                  </small>
                </span>
                <Bar done={done} n={n} />
                <span className="j-sub">{desc}</span>
              </button>
              {i < 2 && (
                <span className="j-arrow">
                  <ArrowRight />
                </span>
              )}
            </div>
          )
        })}
      </div>
      <div className="j-divider">
        <span>
          <GitFork />
          平台分发
        </span>
        <small>先适配，再制作{other > 0 ? ' · 另有 ' + other + ' 份朋友圈' : ''}</small>
      </div>
      <div className="j-platforms">
        {channels.map((p) => {
          const bot = platformBots[p],
            list = lines.filter((m) => m.platform === p),
            stats = split(list)
          const running = list
            .map((m) => active.get(m.id))
            .filter((j) => !!j)
            .sort(
              (a, b) =>
                Number(!!b.error) - Number(!!a.error) ||
                Number(!!b.schedule?.running) - Number(!!a.schedule?.running),
            )
          const j = running[0]
          const action = j
            ? j.schedule?.running
              ? j.sequence[j.cursor].action.replace(p + '适配 · ', '')
              : statusOf(db, j)
            : list.some(needsClip)
              ? '待上传成片'
              : list.some((m) => !data.ready(m))
                ? '请检查商品状态'
                : ''
          const pause = db.paused.includes(sector + bot)
          const label = activeLabel(action, stats.done, stats.n, pause)
          return (
            <article key={p} className="j-platform">
              <button className="j-platform-link" onClick={() => nav(linkTo(p, '', source))}>
                <span className="j-row">
                  <PlatformIcon p={p} />
                  <b>{p}</b>
                  <ChevronRight />
                </span>
                <span className="j-row j-pct">
                  <span className={pause || j?.error ? 'j-warn' : label === '已完成' ? 'j-good' : ''}>
                    {label}
                  </span>
                  <strong>{fmt(stats.done, stats.n)}</strong>
                </span>
                <Bar done={stats.done} n={stats.n} />
              </button>
              <div className="j-dual">
                {(['image', 'video'] as const).map((kind) => (
                  <button key={kind} onClick={() => nav(linkTo(p, kind, source))}>
                    {kind === 'image' ? <Picture /> : <Film />}
                    {kind === 'image' ? '图文' : '视频'}{' '}
                    <b>
                      {stats[kind].done}/{stats[kind].n}
                    </b>
                  </button>
                ))}
              </div>
            </article>
          )
        })}
      </div>
      <div className="j-join" />
      <div className="j-out">
        <button className="j-row" onClick={() => nav('/admin/matrix?source=' + source)}>
          <span className="j-ico">
            <ClipboardCheck />
          </span>
          <b>成品中心</b>
          <span>
            {totals.done} / {totals.n} 份就绪
          </span>
          <ChevronRight />
        </button>
        <div className="j-links">
          {[
            ['待领取', available.filter((m) => !m.original).length, '待领取'],
            ['待发布', claimed.length, '在手'],
            ['已发布', published.length, '已发布'],
          ].map(([k, n, filter]) => (
            <button
              key={k}
              onClick={() => nav('/admin/matrix?view=cards&source=' + source + '&filter=' + filter)}
            >
              {k === '待发布' ? '已领取待办' : k} <b>{n}</b>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
export function DepartmentBoard() {
  const { db, sector, jobs, policy, byId } = useData(),
    { get, set } = useFilters(),
    nav = useNavigate()
  const source = get('scope') === 'today' ? 'today' : 'daily'
  const scope = productionData(db, sector, Date.now(), source)
  const upcoming = scheduleFor(db, sector, Date.now()).filter((e) => e.enabled && !e.event)
  const bad = jobs.filter(
    (j) =>
      !j.finished &&
      !j.schedule?.cancelled &&
      (j.error || j.schedule!.due < Date.now() || statusOf(db, j) === '预算不足'),
  )
  const current = jobs
    .filter((j) => !j.finished && !j.schedule?.cancelled)
    .sort(
      (a, b) =>
        Number(!!b.schedule?.running) - Number(!!a.schedule?.running) ||
        a.schedule!.start - b.schedule!.start,
    )
  return (
    <div className="s-stack">
      <section className="panel item-pad journey-board">
        <div className="j-bar">
          <div>
            <h2>今日生产进度</h2>
            <span>
              {shortDate(Date.now())} · {scope.batches.length} 套母稿 · {scope.totals.n} 份渠道内容
            </span>
          </div>
          <div className="actions">
            <Select
              value={source}
              onChange={(v) => set('scope', v)}
              label="看板范围"
              options={[
                ['daily', '今日自动计划'],
                ['today', '今日全部新增'],
              ]}
            />
            <button className="btn small" onClick={() => nav('/admin/schedule?view=rules')}>
              <SlidersHorizontal />
              调整规则
            </button>
          </div>
        </div>
        <Feed source={source} />
        <div className="j-note">
          <Clock3 />
          {upcoming.length
            ? '待执行 ' + time(upcoming[0].at) + ' ' + upcoming[0].label
            : policy.enabled
              ? '今日定时计划已完成'
              : '自动计划已关闭'}
          <More to="/admin/schedule?view=calendar" text="排期日历" />
        </div>
      </section>
      <div className="j-tail">
        <section className="panel item-pad">
          <SectionTitle
            title={bad.length ? '需要处理' : '当前任务'}
            detail={<span className="count">{(bad.length ? bad : current).length}</span>}
          >
            <More to={'/admin/schedule?view=queue' + (bad.length ? '&state=需处理' : '')} text="查看队列" />
          </SectionTitle>
          {(bad.length ? bad : current).slice(0, 4).map((j) => (
            <button key={j.id} className="item-row" onClick={() => openPanel({ kind: 'job', id: j.id })}>
              <BotFace n={j.sequence[j.cursor].bot} />
              <span>{byId.get(j.mid)?.title || db.briefs.find((b) => b.id === j.mid)?.topic}</span>
              <small>
                {stamp(j.schedule!.start)} · {statusOf(db, j)}
              </small>
              <ChevronRight />
            </button>
          ))}
          {!current.length && <p className="hint">当前没有待执行的生产任务。</p>}
        </section>
        <section className="panel item-pad">
          <SectionTitle title="今日计划">
            <More to="/admin/schedule?view=summary" text="任务总览" />
          </SectionTitle>
          <div className="j-schedule">
            <button onClick={() => nav('/admin/schedule?view=rules')}>
              <CalendarDays />
              {policy.clock} 优选前 {policy.top} 题 · 每题 {policy.channels.length} 份<ChevronRight />
            </button>
            <button onClick={() => nav('/admin/agents')}>
              <Network />
              查看数字员工协作链路
              <ChevronRight />
            </button>
            <button onClick={() => nav('/admin/schedule?view=logs')}>
              <CheckCircle2 />
              查看执行记录
              <ChevronRight />
            </button>
          </div>
        </section>
      </div>
      <p className="hint">本地规则和模板演示。直播按场次独立排期，待拍脚本上传成片后计入就绪数。</p>
    </div>
  )
}

export function WorkflowDiagram() {
  const { db, sector, briefs, jobs, taskMap, ideas, media } = useData()
  const { get, set } = useFilters(),
    nav = useNavigate()
  const today = todayBatches(db, sector)
  const options = [
    ...today,
    ...briefs.filter((b) => !today.some((d) => d.id === b.id)).sort((a, b) => b.created - a.created),
  ]
  const batch = options.find((b) => b.id === get('batch')) || options[0]
  const idea = ideas.find((i) => i.id === batch?.ideaId)
  const versions = media.filter(
    (m) =>
      m.batch === batch?.id && !m.original && m.status !== 'draft' && channels.some((p) => p === m.platform),
  )
  const stages = versions.map((m) => taskMap.get(m.id)).filter((t) => !!t)
  const shipped = stages.filter((t) => t.published)
  const explain = (p: Channel, video: boolean) => {
    const items = versions
      .filter((m) => m.platform === p && isVideo(m) === video)
      .sort((x, y) => y.version - x.version)
    const m = items[0],
      t = m && taskMap.get(m.id),
      j = m && jobs.find((j) => j.mid === m.id && !j.finished && !j.schedule?.cancelled)
    const output = j
      ? statusOf(db, j)
      : t?.published
        ? '已发布'
        : t?.owner
          ? '已领取'
          : m && needsClip(m)
            ? '待拍摄'
            : t
              ? '已入库'
              : '未安排'
    const label = video ? '视频' : '图文'
    return (
      <button
        key={label}
        className={'j-branch ' + (j ? 'busy' : t ? 'ready' : 'idle')}
        onClick={() => {
          if (!batch) return nav('/admin/ideas')
          if (j) openPanel({ kind: 'job', id: j.id })
          else if (m) openItem(m.id)
          else openPanel({ kind: 'order', briefId: batch.id, channel: label + '·' + p })
        }}
        title={j ? j.sequence[j.cursor].action : m?.title || '安排' + p + label}
      >
        <span>
          {video ? <Film /> : <Picture />}
          {label}
        </span>
        <small>{output}</small>
      </button>
    )
  }
  return (
    <section className="panel item-pad story">
      <div className="j-bar">
        <div>
          <h2>营销生产链路</h2>
          <span>选择一份母稿，查看它在四个平台的流转情况</span>
        </div>
        <Select
          label="查看生产批次"
          value={batch?.id || ''}
          options={options.map((b) => [b.id, b.topic + ' · ' + stamp(b.created)])}
          onChange={(v) => set('batch', v)}
        />
      </div>
      <div className="story-grid">
        <div className="story-entry">
          <button className="story-node" onClick={() => nav('/admin/ideas')}>
            <BotFace n={marketBot} />
            <span>
              <small>01　市场情报部</small>
              <b>热点池 → 选题池</b>
              <em>整理来源 · 生成选题 · 评价与打分</em>
            </span>
            <ChevronRight />
          </button>
          <div className="story-pass">
            <small>{idea?.score == null ? '选题' : idea.score + ' 分'}</small>
            <ArrowRight />
          </div>
          <button
            className="story-node"
            onClick={() => (batch ? openPanel({ kind: 'brief', id: batch.id }) : nav('/admin/briefs'))}
          >
            <BotFace n={strategyBot} />
            <span>
              <small>02　营销策划部</small>
              <b>母稿库 · 正文与策划评价</b>
              <em title={batch?.topic}>{batch?.topic || '受众 · 卖点 · 转化目标'}</em>
            </span>
            <ChevronRight />
          </button>
        </div>
        <div className="story-center">
          <button
            onClick={() =>
              batch ? openPanel({ kind: 'order', briefId: batch.id }) : nav('/admin/schedule?view=rules')
            }
          >
            <GitFork />
            按平台分发
            <ChevronRight />{' '}
          </button>
        </div>
        <div className="story-label">03　内容生产部 · 四个平台分别适配</div>
        <div className="story-bracket" />
        <div className="story-platforms">
          {channels.map((p) => {
            const profile = platformProfiles[p]
            return (
              <article className="story-platform" key={p}>
                <button className="j-row" onClick={() => openPanel({ kind: 'agent', bot: platformBots[p] })}>
                  <PlatformIcon p={p} />
                  <b>{p}运营</b>
                  <ChevronRight />
                </button>
                <p>{profile.focus}</p>
                <div className="mini-branch" />
                <div className="j-dual">
                  {explain(p, false)}
                  {explain(p, true)}
                </div>
              </article>
            )
          })}
        </div>
        <div className="story-bracket merge" />
        <div className="story-ed">
          <button onClick={() => nav('/admin/matrix?source=all&batch=' + batch?.id)}>
            <Layers3 />
            成品中心{' '}
            <b>
              {stages.length} / {versions.length} 已入库
            </b>
            <ChevronRight />
          </button>
        </div>
        <div className="story-exit">
          <button onClick={() => nav('/work/today')}>
            <UserRoundCheck />
            <b>员工领取</b>
            <small>{stages.filter((t) => t.owner).length} 份已领</small>
          </button>
          <ArrowRight />
          <button onClick={() => nav('/admin/operations')}>
            <ClipboardCheck />
            <b>核对发布</b>
            <small>{shipped.length} 份已发</small>
          </button>
          <ArrowRight />
          <button onClick={() => nav('/admin/results')}>
            <ChartNoAxesCombined />
            <b>效果复盘</b>
            <small>{shipped.filter((t) => t.feedback).length} 份反馈</small>
          </button>
        </div>
      </div>
      <div className="story-note">
        <span>
          <Network />
          内容生产部按平台分工，图文与视频分别排期。点未安排的分支可补产。
        </span>
        <button className="text-btn" onClick={() => nav('/admin/live')}>
          <Radio />
          直播单独排期
          <ExternalLink />
        </button>
      </div>
    </section>
  )
}
