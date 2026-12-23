import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  BookOpenText,
  ChevronRight,
  Flame,
  Lightbulb,
  ListChecks,
  RefreshCw,
  ScrollText,
  Sparkles,
  Workflow,
} from 'lucide-react'
import { day, stamp, time, marketBot, strategyBot, type Hotspot, type Idea, type RecordLog } from './model.ts'
import { close, mutate, notify, openPanel, useData } from './store.ts'
import { BotFace, Empty, Modal, More, SearchBox, SectionTitle, Select, useFilters, usePage } from './ui.tsx'
import { goJob, Pill } from './scheduler.tsx'
import {
  deriveIdea,
  latestBrief,
  normalized,
  ranked,
  refreshIntel,
  scheduleFor,
  todayBatches,
} from './planner.ts'
import { isActive, statusOf } from './production.ts'
import { excerpt, hotReview, hotSuggestions, ideaReview, wordCount } from './editorial.ts'

const showHot = (id: string, create = false) => openPanel({ kind: 'hot', id, create })
const showIdea = (id: string) => openPanel({ kind: 'idea', id })
const showBrief = (id: string) => openPanel({ kind: 'brief', id })
const master = (id: string) => openPanel({ kind: 'order', ideaId: id, solo: true })
const part = (strategy: boolean) => (strategy ? '/admin/briefs' : '/admin/ideas')
const isToday = (t: number) => t >= day() && t < day(Date.now(), 1)

export function IdeaEntry({
  idea: i,
  rank,
  badge,
  status,
}: {
  idea: Idea
  rank: number
  badge: string
  status: string
}) {
  return (
    <article className="ed-row ed-idea">
      <span className="ed-rank">{String(rank).padStart(2, '0')}</span>
      <div className="ed-copy">
        <div className="ed-row-title">
          <button onClick={() => showIdea(i.id)}>{i.title}</button>
          <span className={i.score != null && i.score >= 90 ? 'ed-score high' : 'ed-score'}>
            {i.score != null ? i.score + ' 分' : '未评分'}
          </span>
        </div>
        <p className="ed-review">
          <b>Agent 评价</b>
          {ideaReview(i)}
        </p>
        <div className="ed-meta">
          {badge && <span className="ed-mark">{badge}</span>}
          <span>{i.origin}</span>
          <span>{stamp(i.created)}</span>
          {!!i.hotIds?.length && <span>关联 {i.hotIds.length} 条热点</span>}
          <button className="text-btn" onClick={() => showIdea(i.id)}>
            查看依据
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="ed-action">
        {i.archived ? (
          <Pill value="已归档" />
        ) : status ? (
          <Pill tone={status === '已生成' ? 'ok' : 'blue'} value={status} />
        ) : (
          <button className="btn small primary" onClick={() => master(i.id)}>
            生成母稿
          </button>
        )}
      </div>
    </article>
  )
}
export function IdeaOrigins({ idea }: { idea: Idea }) {
  const { hotspots } = useData()
  const linked = hotspots.filter((h) => idea.hotIds?.includes(h.id))
  if (!linked.length) return null
  return (
    <div>
      <h3 className="form-heading">关联热点 · {linked.length}</h3>
      {linked.map((h) => (
        <button key={h.id} className="item-row" onClick={() => showHot(h.id)}>
          <Flame />
          <span>{h.title}</span>
          <ChevronRight />
        </button>
      ))}
    </div>
  )
}
function Gather() {
  const { sector } = useData()
  const [busy, lock] = useState(false)
  async function run() {
    if (busy) return
    lock(true)
    let n = 0
    if (
      await mutate((d) => {
        n = refreshIntel(d, sector)
      })
    )
      notify(n ? '已整理出 ' + n + ' 条新热点' : '本地资料已核对，没有重复添加热点')
    lock(false)
  }
  return (
    <button className="btn small" disabled={busy} onClick={run}>
      <RefreshCw />
      {busy ? '正在整理' : '整理本地资料'}
    </button>
  )
}

export function DepartmentOverview({ strategy }: { strategy: boolean }) {
  const { db, sector, policy, hotspots, ideas, briefs, media, jobs, events } = useData()
  const nav = useNavigate()
  const bot = strategy ? strategyBot : marketBot
  const timers = scheduleFor(db, sector, Date.now()).filter((t) => t.bot === bot && t.enabled)
  const done = timers.filter((t) => t.event).length
  const paused = db.paused.includes(sector + bot)
  const selected = todayBatches(db, sector)
  const chosen = new Set(selected.map((b) => b.id))
  const picked = new Set(selected.map((b) => b.ideaId))
  const news = hotspots.filter((h) => isToday(h.created)).sort((a, b) => b.created - a.created)
  const added = ideas.filter((i) => isToday(i.created) && !i.archived)
  const newlyAssigned = briefs
    .filter((b) => chosen.has(b.id) || (!!b.origin && isToday(b.created)))
    .sort(
      (a, b) =>
        b.created - a.created ||
        (ideas.find((i) => i.id === b.ideaId)?.score ?? 0) -
          (ideas.find((i) => i.id === a.ideaId)?.score ?? 0),
    )
  const pending = new Set(jobs.filter((j) => j.kind === 'master' && isActive(j)).map((j) => j.mid))
  const waiting = briefs.filter(
    (b) =>
      b.origin &&
      b.readyAt &&
      !media.some(
        (m) => m.batch === b.id && (m.masterVersion || 1) === (b.version || 1) && m.status !== 'draft',
      ),
  )
  const top = ranked(db, sector, policy.minScore).slice(0, policy.top)
  const recent = events.find((e) => e.bot === bot && isToday(e.at))
  const next = timers.find((t) => !t.event)
  const base = part(strategy)
  const metrics: [string, number, string, string][] = strategy
    ? [
        ['今日排入', newlyAssigned.length, '份', 'briefs&scope=today'],
        [
          '今日完成',
          briefs.filter((b) => b.origin && b.readyAt && isToday(b.readyAt)).length,
          '份',
          'briefs&scope=complete',
        ],
        ['待完成', pending.size, '份', 'briefs&scope=pending'],
        ['待分发', waiting.length, '份', 'briefs&scope=waiting'],
      ]
    : [
        ['今日热点', news.length, '条', 'hot&range=today'],
        ['新增选题', added.length, '个', 'ideas&filter=new'],
        ['今日入选', picked.size, '个', 'ideas&filter=today'],
        ['未评分', ideas.filter((i) => i.score == null && !i.archived).length, '个', 'ideas&filter=unrated'],
      ]
  return (
    <div className="s-stack ed-home">
      <section className="panel ed-stats">
        {metrics.map(([label, n, unit, tab]) => (
          <button key={label} onClick={() => nav(base + '?tab=' + tab)}>
            <span>
              {label}
              <ChevronRight />
            </span>
            <strong>{n}</strong>
            <small>{unit}</small>
          </button>
        ))}
      </section>
      <section className="panel ed-run">
        <BotFace n={bot} />
        <strong>{strategy ? '营销策划' : '市场情报'} Agent</strong>
        <span className="ed-run-progress">
          {paused ? '已暂停' : !timers.length ? '定时任务关闭' : '今日计划 ' + done + ' / ' + timers.length}
        </span>
        <span className="ed-run-info">
          {!paused && next
            ? '下次 ' + time(next.at) + ' · ' + next.label
            : recent
              ? '最近执行 ' + time(recent.at)
              : '本地演示'}
        </span>
        <More text="查看执行日志" to={base + '?tab=logs'} />
      </section>
      {strategy ? (
        <>
          <section className="panel item-pad">
            <SectionTitle title="今日母稿" detail={<span className="count">{newlyAssigned.length}</span>}>
              <More text="母稿库" to="/admin/briefs?tab=briefs" />
            </SectionTitle>
            {newlyAssigned.slice(0, 8).map((b) => {
              const job = jobs.find((j) => j.kind === 'master' && j.mid === b.id)
              const outputs = media.filter((m) => m.batch === b.id && m.status !== 'draft')
              const count = outputs.filter((m) => (m.masterVersion || 1) === (b.version || 1)).length
              return (
                <article key={b.id} className="ed-row ed-manuscript">
                  <span className="ed-symbol">
                    <BookOpenText />
                  </span>
                  <div className="ed-copy">
                    <div className="ed-row-title">
                      <button onClick={() => showBrief(b.id)}>{b.topic}</button>
                    </div>
                    <div className="ed-meta">
                      {b.origin} · {time(b.created)} ·{' '}
                      {b.readyAt
                        ? 'V' + (b.version || 1) + ' · ' + wordCount(b.text || '') + ' 字'
                        : job
                          ? statusOf(db, job)
                          : '等待制作'}
                      {b.readyAt && (
                        <span className="ed-mark">
                          {count
                            ? '已安排 ' + count + ' 份'
                            : outputs.length
                              ? '新版待分发 · 历史 ' + outputs.length + ' 份'
                              : '待分发'}
                        </span>
                      )}
                    </div>
                    {b.text && <p className="ed-excerpt">{excerpt(b.text, 72)}</p>}
                  </div>
                  <div className="actions">
                    <button className="btn small" onClick={() => showBrief(b.id)}>
                      {b.readyAt ? '查看母稿' : '查看进度'}
                    </button>
                    {b.readyAt && (
                      <button
                        className={'btn small' + (!count ? ' primary' : '')}
                        onClick={() => openPanel({ kind: 'order', briefId: b.id })}
                      >
                        分发制作
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
            {!newlyAssigned.length && (
              <Empty title="今天还没有安排母稿">
                <button className="btn" onClick={() => nav('/admin/ideas?tab=ideas')}>
                  从选题池选择
                </button>
              </Empty>
            )}
            {newlyAssigned.length > 8 && (
              <More to="/admin/briefs?tab=briefs&scope=today" text="全部今日母稿" />
            )}
          </section>
          <p className="hint">
            自动计划
            {policy.enabled
              ? '每天 ' +
                policy.clock +
                ' 优选 ' +
                policy.top +
                ' 个选题，每套制作 ' +
                policy.channels.length +
                ' 份内容。'
              : '已关闭。'}
            手动发起的母稿由策划部另行分发。
          </p>
        </>
      ) : (
        <div className="ed-duo">
          <section className="panel item-pad">
            <SectionTitle title="今日热点" detail={<span className="count">{news.length}</span>}>
              <More text="热点池" to="/admin/ideas?tab=hot" />
            </SectionTitle>
            {news.slice(0, 5).map((h, k) => (
              <div className="ed-pick" key={h.id}>
                <button className="ed-pick-main" onClick={() => showHot(h.id)}>
                  <span className="ed-rank">{String(k + 1).padStart(2, '0')}</span>
                  <span>
                    <strong>{h.title}</strong>
                    <small>
                      {h.kind} · {time(h.created)} · {ideas.filter((i) => i.hotIds?.includes(h.id)).length}{' '}
                      个选题
                    </small>
                  </span>
                </button>
                <button className="text-btn" onClick={() => showHot(h.id, true)}>
                  生成选题
                </button>
              </div>
            ))}
            {!news.length && (
              <Empty title="今日还没有新热点">
                <Gather />
              </Empty>
            )}
          </section>
          <section className="panel item-pad">
            <SectionTitle title="推荐选题">
              <More text="选题池" to="/admin/ideas?tab=ideas" />
            </SectionTitle>
            {top.slice(0, 5).map((i) => {
              const b = latestBrief(db, i.id)
              return (
                <div className="ed-pick" key={i.id}>
                  <button className="ed-pick-main" onClick={() => showIdea(i.id)}>
                    <span className="ed-score high">{i.score}</span>
                    <span>
                      <strong>{i.title}</strong>
                      <small>
                        {i.origin} · {picked.has(i.id) ? '今日入选' : '达到推荐分'}
                      </small>
                    </span>
                  </button>
                  {b && (b.readyAt || pending.has(b.id)) ? (
                    <Pill value={b.readyAt ? '已生成' : '策划中'} tone={b.readyAt ? 'ok' : 'blue'} />
                  ) : (
                    <button className="text-btn" onClick={() => master(i.id)}>
                      生成母稿
                    </button>
                  )}
                </div>
              )
            })}
            {!top.length && <Empty title="暂无达到推荐分的选题" />}
          </section>
        </div>
      )}
      {!strategy && (
        <p className="hint">
          本地演示 · 热点来自情报 Agent 整理的参考资料、案例和客户常问。推荐按现有评分排序。
        </p>
      )}
    </div>
  )
}

export function HotPool() {
  const { hotspots, ideas } = useData()
  const { get, set } = useFilters()
  const q = get('q').trim().toLowerCase()
  const rows = hotspots
    .filter(
      (h) =>
        (!q || (h.title + h.original + h.sourceName).toLowerCase().includes(q)) &&
        (!get('origin') || h.kind === get('origin')) &&
        (!get('range') || isToday(h.created)),
    )
    .sort((a, b) => b.created - a.created)
  const { slice, pager } = usePage(rows, 10)
  return (
    <section className="panel item-pad">
      <div className="s-tools">
        <SearchBox value={get('q')} onChange={(v) => set('q', v)} placeholder="搜索热点或原文" />
        <Select
          label="热点来源"
          value={get('origin')}
          onChange={(v) => set('origin', v)}
          options={[['', '全部来源'], '客户常问', '历史案例', '外部参考']}
        />
        <Select
          label="采集时间"
          value={get('range')}
          onChange={(v) => set('range', v)}
          options={[
            ['', '全部时间'],
            ['today', '今日新增'],
          ]}
        />
        <div className="s-grow" />
        <Gather />
      </div>
      {slice.map((h) => {
        const related = ideas.filter((i) => i.hotIds?.includes(h.id))
        return (
          <article className="ed-row" key={h.id}>
            <span className="ed-symbol heat">
              <Flame />
            </span>
            <div className="ed-copy">
              <div className="ed-row-title">
                <button onClick={() => showHot(h.id)}>{h.title}</button>
                <span className="ed-mark">{h.kind}</span>
              </div>
              <p className="ed-original">{excerpt(h.original, 120)}</p>
              <p className="ed-review">
                <b>业务关联</b>
                {hotReview(h)}
              </p>
              <div className="ed-meta">
                <span>
                  {stamp(h.created)} {h.recovered ? '历史关联' : '整理'}
                </span>
                <button className="text-btn" onClick={() => showHot(h.id)}>
                  原始内容 · {related.length} 个关联选题
                  <ChevronRight />
                </button>
              </div>
            </div>
            <button className="btn small primary" onClick={() => showHot(h.id, true)}>
              生成选题
            </button>
          </article>
        )
      })}
      {!slice.length && (
        <Empty title={hotspots.length ? '没有匹配的热点' : '整理本地资料后，热点会出现在这里'} />
      )}
      {pager}
      <p className="hint ed-foot">
        共 {rows.length} 条 · 本地演示，仅整理已保存的资料。外部参考需核实后使用。
      </p>
    </section>
  )
}
export function OriginalHot({ hot: h }: { hot: Hotspot }) {
  return (
    <section className="ed-source">
      <div className="ed-meta">
        <span className="ed-mark">{h.kind}</span>
        {h.sourceName} · {stamp(h.sourceTime)}
      </div>
      <p>{h.original || '来源未记录文字'}</p>
      {h.url && /^https?:\/\//i.test(h.url) && (
        <a className="text-btn" target="_blank" rel="noopener noreferrer" href={h.url}>
          打开原始链接
        </a>
      )}
      <small>
        {h.recovered ? '根据历史选题的资料引用恢复，展示当前可查原文。' : '采集于 ' + stamp(h.created)} ·{' '}
        {h.verified ? '来源已核实' : '外部参考待核实'}
      </small>
    </section>
  )
}
export function HotPanel({ id, create = false }: { id: string; create?: boolean }) {
  const { sector, ideas, hotspots, events } = useData()
  const h = hotspots.find((x) => x.id === id)
  const [editing, edit] = useState(create)
  const [ids, select] = useState([id])
  const [points, write] = useState('')
  const [busy, lock] = useState(false)
  const exists = (s: string) => ideas.find((i) => normalized(i.title) === normalized(s))
  const suggestions = h ? hotSuggestions(h) : []
  const [title, rename] = useState(suggestions.find((t) => !exists(t)) || '')
  if (!h)
    return (
      <Modal title="热点详情">
        <Empty title="找不到当前热点" />
      </Modal>
    )
  const matches = ideas.filter((i) => i.hotIds?.includes(id))
  const duplicate = exists(title)
  const log = events.find((e) => e.hotIds?.includes(id) && e.what !== '根据热点生成选题')
  async function save() {
    if (busy) return
    lock(true)
    let newId = ''
    if (
      await mutate((d) => {
        newId = deriveIdea(d, sector, ids, title, points.split(/\r?\n/)).id
      }, '已存入选题池，可继续生成母稿')
    )
      showIdea(newId)
    lock(false)
  }
  return (
    <Modal
      side
      title={editing ? '生成选题' : '热点详情'}
      footer={
        <>
          <button className="btn" onClick={editing ? () => edit(false) : close}>
            {editing ? '返回热点' : '关闭'}
          </button>
          {editing ? (
            <button
              className="btn primary"
              disabled={busy || !!duplicate || !normalized(title)}
              onClick={save}
            >
              <Lightbulb />
              生成并存入选题池
            </button>
          ) : (
            <button className="btn primary" onClick={() => edit(true)}>
              生成选题
              <ArrowRight />
            </button>
          )}
        </>
      }
    >
      <div className="stack">
        <h2>{h.title}</h2>
        {!editing ? (
          <>
            <OriginalHot hot={h} />
            <div className="ed-evaluation">
              <strong>情报 Agent · 业务关联</strong>
              <p>{hotReview(h)}</p>
            </div>
            {log && (
              <div className="ed-inline hint">
                <ScrollText />
                {stamp(log.at)} · {log.what}
              </div>
            )}
            <div>
              <h3 className="form-heading">衍生选题 · {matches.length}</h3>
              {matches.map((i) => (
                <button key={i.id} className="item-row" onClick={() => showIdea(i.id)}>
                  <Lightbulb />
                  <span>{i.title}</span>
                  <small>{i.score == null ? '未评分' : i.score + ' 分'}</small>
                  <ChevronRight />
                </button>
              ))}
              {!matches.length && <p className="hint">可以从不同角度生成多个选题。</p>}
            </div>
          </>
        ) : (
          <>
            <p className="ed-original">{h.original}</p>
            <div>
              <h3 className="form-heading">建议切入角度</h3>
              {suggestions.map((t) => (
                <button
                  key={t}
                  className="ed-suggestion"
                  aria-pressed={title === t}
                  onClick={() => rename(t)}
                >
                  <Sparkles />
                  <span>{t}</span>
                  {exists(t) && <small>已入池</small>}
                </button>
              ))}
            </div>
            <label className="field">
              选题标题
              <input
                maxLength={80}
                value={title}
                onChange={(e) => rename(e.target.value)}
                placeholder="可以改写建议，或填写新的角度"
              />
            </label>
            {duplicate && (
              <button className="inline-action" onClick={() => showIdea(duplicate.id)}>
                已有同名选题，查看详情
                <ChevronRight />
              </button>
            )}
            <details className="ed-details">
              <summary>关联更多热点（已选 {ids.length} 条）</summary>
              {hotspots.map((x) => (
                <label key={x.id} className="checkline">
                  <input
                    type="checkbox"
                    disabled={x.id === id}
                    checked={ids.includes(x.id)}
                    onChange={(e) =>
                      select(e.target.checked ? [...ids, x.id] : ids.filter((k) => k !== x.id))
                    }
                  />
                  {x.title}
                </label>
              ))}
            </details>
            <label className="field">
              补充要点（选填）
              <textarea
                rows={3}
                value={points}
                onChange={(e) => write(e.target.value)}
                maxLength={260}
                placeholder="最多三条，每行一个要点"
              />
            </label>
            <p className="hint">新选题将进入下一轮评分。未评分时也可以立即送交营销策划部。</p>
          </>
        )}
      </div>
    </Modal>
  )
}

function TraceDetails({ row: e }: { row: RecordLog }) {
  const { hotspots, sources, ideas, briefs } = useData()
  const input = sources.filter((s) => e.sourceIds?.includes(s.id))
  const captured = hotspots.filter((h) => e.hotIds?.includes(h.id))
  const output = ideas.filter((i) => e.ideaIds?.includes(i.id))
  const results = briefs.filter((b) => e.briefIds?.includes(b.id))
  return (
    <div className="ed-trace">
      {!!input.length && (
        <div>
          <h4>本次输入 · {input.length} 条</h4>
          {input.map((s) => {
            const h = captured.find((h) => h.sourceId === s.id)
            return (
              <details key={s.id} className="ed-details">
                <summary>{h?.sourceName || s.name}</summary>
                {h ? (
                  <OriginalHot hot={h} />
                ) : (
                  <>
                    <p>{s.note}</p>
                    <small>关联资料当前内容 · {stamp(s.time)}</small>
                  </>
                )}
              </details>
            )
          })}
        </div>
      )}
      {!!captured.length && (
        <div>
          <h4>关联热点 · {captured.length} 条</h4>
          {captured.map((h) => (
            <button className="item-row" key={h.id} onClick={() => showHot(h.id)}>
              <Flame />
              <span>{h.title}</span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {!!output.length && (
        <div>
          <h4>选题记录 · {output.length} 个</h4>
          {output.map((i) => {
            const state = e.scores?.find((s) => s.id === i.id)
            return (
              <button className="item-row" key={i.id} onClick={() => showIdea(i.id)}>
                <Lightbulb />
                <span>
                  {i.title}
                  {state && (
                    <small>
                      {state.score} 分 · {state.reasons.join(' · ')}
                    </small>
                  )}
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </div>
      )}
      {results.map((b) => (
        <button className="item-row" key={b.id} onClick={() => showBrief(b.id)}>
          <BookOpenText />
          <span>{b.topic}</span>
          <ChevronRight />
        </button>
      ))}
      {!input.length && !captured.length && !output.length && !results.length && (
        <small>本次记录没有关联明细</small>
      )}
    </div>
  )
}
export function ExecutionLog({ strategy }: { strategy: boolean }) {
  const { events, db, sector, jobs, briefs } = useData()
  const { get, set } = useFilters()
  const bot = strategy ? strategyBot : marketBot
  const q = get('q').trim().toLowerCase()
  const masterRuns = jobs.filter((j) => strategy && j.kind === 'master')
  const list: {
    id: string
    at: number
    title: string
    desc: string
    row?: RecordLog
    job?: string
    briefId?: string
  }[] = events
    .filter((e) => e.bot === bot || (strategy && e.briefIds?.length && e.bot == null))
    .map((e) => ({
      id: e.id,
      at: e.at,
      title: e.what,
      desc: e.detail || '',
      row: e,
    }))
  for (const j of masterRuns) {
    const b = briefs.find((b) => b.id === j.mid)
    list.push({
      id: j.id,
      at: j.finished || j.updated,
      title: statusOf(db, j) + ' · ' + (b?.topic || '母稿'),
      desc:
        '计划 ' +
        stamp(j.schedule?.start || j.created) +
        ' · ' +
        (j.finished ? '已完成' : j.error || j.sequence[j.cursor]?.action || '已结束'),
      job: j.id,
      briefId: b?.id,
    })
  }
  const rows = list
    .filter(
      (l) => (get('date') === 'all' || isToday(l.at)) && (!q || (l.title + l.desc).toLowerCase().includes(q)),
    )
    .sort((a, b) => b.at - a.at)
  const { slice, pager } = usePage(rows)
  const todo = scheduleFor(db, sector, Date.now()).filter((t) => t.bot === bot && t.enabled && !t.event)
  return (
    <section className="panel item-pad">
      <div className="s-tools">
        <SearchBox value={get('q')} onChange={(v) => set('q', v)} placeholder="搜索任务或执行结果" />
        <Select
          label="日志范围"
          value={get('date')}
          onChange={(v) => set('date', v)}
          options={[
            ['', '今天'],
            ['all', '全部日期'],
          ]}
        />
        <div className="s-grow" />
        {!strategy && <Gather />}
      </div>
      <div className="ed-log-caption">
        <ListChecks />
        {strategy ? '营销策划' : '市场情报'} Agent · {rows.length} 条记录<span>本地执行</span>
      </div>
      {!get('date') && !!todo.length && (
        <div className="ed-next">
          {todo.map((t) => (
            <span key={t.key}>
              {time(t.at)} {t.label} · 待执行
            </span>
          ))}
        </div>
      )}
      {slice.map((l, k) =>
        l.row ? (
          <details key={l.id} className="ed-event" open={k === 0 && !strategy}>
            <summary>
              <time>{stamp(l.at)}</time>
              <div>
                <b>{l.title}</b>
                <p>{l.desc}</p>
                <small>
                  {l.row.scheduledAt ? '计划 ' + time(l.row.scheduledAt) : l.row.by}
                  {l.row.sourceIds?.length ? ' · ' + l.row.sourceIds.length + ' 条来源' : ''}
                </small>
              </div>
              <ChevronRight />
            </summary>
            <TraceDetails row={l.row} />
          </details>
        ) : (
          <div key={l.id} className="ed-event">
            <div className="ed-job">
              <time>{stamp(l.at)}</time>
              <div>
                <b>{l.title}</b>
                <p>{l.desc}</p>
              </div>
              <div className="actions">
                <button className="text-btn" onClick={() => goJob(l.job!)}>
                  <Workflow />
                  执行详情
                </button>
                {l.briefId && (
                  <button className="text-btn" onClick={() => showBrief(l.briefId!)}>
                    母稿
                    <ChevronRight />
                  </button>
                )}
              </div>
            </div>
          </div>
        ),
      )}
      {!rows.length && <Empty title="当前范围暂无执行记录" />}
      {pager}
    </section>
  )
}
