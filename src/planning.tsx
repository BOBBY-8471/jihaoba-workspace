import { useMemo, useState } from 'react'
import { DepartmentOverview, HotPool, ExecutionLog, IdeaEntry, IdeaOrigins } from './intelligence.tsx'
import { MasterOrder } from './master-order.tsx'
import { excerpt, wordCount, ideaReview } from './editorial.ts'
import { productionData } from './metrics.ts'
import { openItem } from './links.ts'
import { Thumbnail } from './posters.tsx'
import { useNavigate, Navigate } from 'react-router-dom'
import {
  ArrowRight,
  BookOpenText,
  Boxes,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  Film,
  FileText,
  Flame,
  Image,
  Lightbulb,
  ListChecks,
  PenLine,
  Plus,
  Radio,
  Settings2,
  Sparkles,
  Users,
  ScrollText,
  LayoutDashboard,
} from 'lucide-react'
import {
  platformBots,
  platformProfiles,
  day,
  isLive,
  isVideo,
  localInput,
  lookup,
  needsClip,
  sectors,
  stamp,
  time,
  videoModes,
} from './model.ts'
import type { Brief, Idea, Media, Priority, VideoMode } from './model.ts'
import { close, mutate, notify, openPanel, useData, type Overlay } from './store.ts'
import {
  Empty,
  MediaLine,
  Modal,
  More,
  PageTitle,
  PlatformTag,
  PlatformIcon,
  Tabs,
  SearchBox,
  Select,
  useFilters,
  usePage,
} from './ui.tsx'
import { ChannelPicker, goJob, NavStrip, Numbers, NumField, PrioritySelect } from './scheduler.tsx'
import {
  addIdea,
  importIdeas,
  importPreview,
  channelOf,
  dailySelection,
  defaults,
  editScore,
  heartbeat,
  hours,
  ideaTopic,
  lanes,
  latestBrief,
  planContent,
  todayBatches,
} from './planner.ts'
import { isActive, progressOf, statusOf } from './production.ts'

const see = (id: string) => openPanel({ kind: 'brief', id })
const ideaInfo = (id?: string) => openPanel({ kind: 'idea', id })
function produce(i: Idea, channel?: string, solo = false) {
  openPanel({ kind: 'order', ideaId: i.id, channel, solo })
}
const batchOf = (b: Brief) => openPanel({ kind: 'order', briefId: b.id })
function BulkIdeas({ onClose }: { onClose: () => void }) {
  const { db, sector, policy } = useData()
  const [raw, write] = useState(''),
    [busy, lock] = useState(false)
  const { list, duplicates, mistakes } = useMemo(() => importPreview(db, sector, raw), [db, sector, raw])
  const eligible = list.filter((i) => i.score != null && i.score >= policy.minScore).length
  const save = async () => {
    if (busy) return
    lock(true)
    let n = 0
    if (
      await mutate((d) => {
        n = importIdeas(d, sector, raw)
      })
    ) {
      notify('已新增 ' + n + ' 个选题')
      onClose()
    }
    lock(false)
  }
  return (
    <Modal
      title="批量导入选题"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button className="btn primary" disabled={busy || !list.length || !!mistakes.length} onClick={save}>
            导入 {list.length} 个选题
          </button>
        </>
      }
    >
      <div className="stack">
        <p className="subtle">
          每行一个选题，也可以直接从表格粘贴以下各列。只有标题必填，评分留空的选题供员工自选。
        </p>
        <div className="note">选题标题　评分（0–100）　要点 1　要点 2　要点 3</div>
        <label className="field">
          粘贴选题
          <textarea
            aria-label="粘贴选题"
            rows={8}
            autoFocus
            value={raw}
            onChange={(e) => write(e.target.value)}
            placeholder="每行一个新标题，单元格之间用 Tab 分隔"
          />
        </label>
        <p className="hint">
          {sectors[sector]} · 标题最多 80 字，每个要点最多 85 字。每批最多 500
          个新选题，已有同名选题将保留原文和评分。
        </p>
        {mistakes.length > 0 && (
          <div className="note warn">{mistakes.slice(0, 4).join('、')}。请检查列数、分数和字数。</div>
        )}
        <div className="between">
          <strong>可新增 {list.length} 个</strong>
          <span className="hint">
            达到门槛 {eligible} 个 · 已跳过重复 {duplicates} 个
          </span>
        </div>
        {list.slice(0, 4).map((r) => (
          <div className="between" key={r.title}>
            <span>{r.title}</span>
            <small>{r.score == null ? '未评分' : r.score + ' 分'}</small>
          </div>
        ))}
      </div>
    </Modal>
  )
}
const scoreNumber = (i: Idea) =>
  i.score == null ? (
    <span className="hint">未评分</span>
  ) : (
    <span className={'score ' + (i.score >= 90 ? 'high' : '')}>
      <Flame />
      {i.score}
      <small>分</small>
    </span>
  )
export function Pool({ work = false, strategy = false }: { work?: boolean; strategy?: boolean }) {
  const [bulk, showBulk] = useState(false)
  const { get } = useFilters(),
    { policy, person } = useData(),
    view = get('tab', work ? 'ideas' : strategy ? 'overview' : 'intel'),
    nav = useNavigate()
  if (!work && !strategy && ['briefs', 'picks'].includes(view))
    return <Navigate replace to={'/admin/briefs?tab=' + view} />
  if (work && (person.role === '销售顾问' || !policy.employee))
    return (
      <Empty title="当前身份未开启自主创作">
        <button className="btn" onClick={() => nav('/work/today')}>
          我的工作
        </button>
      </Empty>
    )
  return (
    <div className="s-main">
      <PageTitle
        title={work ? '自主创作' : strategy ? '营销策划部' : '市场情报部'}
        meta={work ? '复用母稿或提交新题材' : undefined}
      >
        {strategy && (
          <button className="btn" onClick={() => nav('/admin/create')}>
            <PenLine />
            手动制作
          </button>
        )}
        {!work && !strategy && (
          <button className="btn" onClick={() => showBulk(true)}>
            批量导入
          </button>
        )}
        {strategy ? (
          <>
            <button className="btn" onClick={() => nav('/admin/ideas?tab=ideas')}>
              <Lightbulb />
              选题池
            </button>
            <button className="btn primary" onClick={() => openPanel({ kind: 'order', solo: true })}>
              <Plus />
              新建母稿
            </button>
          </>
        ) : (
          <button className="btn primary" onClick={() => ideaInfo()}>
            <Plus />
            添加选题
          </button>
        )}
      </PageTitle>
      <NavStrip
        value={strategy && view === 'today' ? 'briefs' : view}
        select={(v) =>
          nav((work ? '/work/ideas' : strategy ? '/admin/briefs' : '/admin/ideas') + '?tab=' + v, {
            replace: true,
          })
        }
        tabs={
          work
            ? [
                ['ideas', '选题池', Lightbulb],
                ['briefs', '母稿库', BookOpenText],
                ['mine', '我的创作', FileText],
              ]
            : strategy
              ? [
                  ['overview', '今日总览', LayoutDashboard],
                  ['briefs', '母稿库', BookOpenText],
                  ['logs', '执行日志', ScrollText],
                  ['picks', '效果推荐', Sparkles],
                ]
              : [
                  ['intel', '今日总览', LayoutDashboard],
                  ['hot', '热点池', Flame],
                  ['ideas', '选题池', Lightbulb],
                  ['logs', '执行日志', ScrollText],
                ]
        }
      />
      {!work && bulk && <BulkIdeas onClose={() => showBulk(false)} />}
      {!work && view === 'logs' ? (
        <ExecutionLog strategy={strategy} />
      ) : !work && !strategy && view === 'hot' ? (
        <HotPool />
      ) : !work && ((!strategy && view === 'intel') || (strategy && view === 'overview')) ? (
        <DepartmentOverview strategy={strategy} />
      ) : view === 'ideas' && !strategy ? (
        <Ideas work={work} />
      ) : (
        <Masters work={work} view={view} />
      )}
    </div>
  )
}
function Ideas({ work }: { work: boolean }) {
  const { ideas, db, policy, sector, person, jobs } = useData(),
    { get, set } = useFilters()
  const q = get('q').toLowerCase(),
    state = get('filter')
  const selected = todayBatches(db, sector),
    planned = new Set(selected.map((b) => b.ideaId))
  const latest = new Map(ideas.map((i) => [i.id, latestBrief(db, i.id)]))
  const next = new Set(
    dailySelection(db, sector)
      .slice(0, policy.top)
      .map((i) => i.id),
  )
  const list = [...ideas].sort(
    (a, b) =>
      Number(a.archived || false) - Number(b.archived || false) ||
      (b.score ?? -1) - (a.score ?? -1) ||
      b.created - a.created,
  )
  const rows = list.filter(
    (i) =>
      Boolean(i.archived) === (state === 'stored') &&
      (!q || (i.title + i.origin).toLowerCase().includes(q)) &&
      (state === 'unrated'
        ? i.score == null
        : state === 'pending'
          ? !latest.get(i.id)?.readyAt &&
            !jobs.some((j) => j.kind === 'master' && j.mid === latest.get(i.id)?.id && isActive(j))
          : state === 'new'
            ? i.created >= day()
            : state === 'today'
              ? planned.has(i.id)
              : state === 'next'
                ? next.has(i.id)
                : state === 'mine'
                  ? i.author === person.name
                  : true),
  )
  const { slice, pager } = usePage(rows, 12)
  const host = work && person.role === '合作主播'
  return (
    <section className="panel item-pad">
      <div className="s-tools">
        <SearchBox value={get('q')} onChange={(v) => set('q', v)} placeholder="搜索选题或来源" />
        <Select
          label="选题筛选"
          value={state}
          options={[
            ['', '全部选题'],
            ...(!work ? [['pending', '待生成母稿'] as [string, string]] : []),
            ['unrated', '未评分'],
            ['today', '今日入选'],
            ['new', '今日新增'],
            ['next', '下一批候选'],
            ...(work
              ? [['mine', '我提交的'] as [string, string]]
              : [['stored', '已归档'] as [string, string]]),
          ]}
          onChange={(v) => set('filter', v)}
        />
        <div className="s-grow" />
        <span className="hint">
          共 {rows.length} 个 · 未评分也可{work ? '自主创作' : '生成母稿'}
        </span>
        {!work && <More text="调度规则" to="/admin/schedule?view=rules" />}
      </div>
      {slice.map((i, idx) => {
        const b = latest.get(i.id)
        if (!work) {
          const current = b && jobs.find((j) => j.kind === 'master' && j.mid === b.id && isActive(j))
          return (
            <IdeaEntry
              key={i.id}
              idea={i}
              rank={list.indexOf(i) + 1}
              badge={
                i.archived ? '已归档' : planned.has(i.id) ? '今日入选' : next.has(i.id) ? '下一批候选' : ''
              }
              status={b?.readyAt ? '已生成' : current ? statusOf(db, current) : ''}
            />
          )
        }
        return (
          <div key={i.id} className="idea-row">
            <button className="idea-name" onClick={() => ideaInfo(i.id)}>
              <span className="index">{String(list.indexOf(i) + 1 || idx + 1).padStart(2, '0')}</span>
              <div>
                <strong>{i.title}</strong>
                <small>
                  {i.origin} · {i.author || stamp(i.created)}{' '}
                  {i.archived
                    ? '· 已归档'
                    : planned.has(i.id)
                      ? ' · 今日入选'
                      : next.has(i.id)
                        ? ' · 下一批候选'
                        : ''}
                </small>
              </div>
            </button>
            <button onClick={() => ideaInfo(i.id)}>{scoreNumber(i)}</button>
            {b ? (
              <button className="text-btn" onClick={() => see(b.id)}>
                {b.readyAt ? '查看母稿' : '母稿进度'}
              </button>
            ) : (
              <button
                className="text-btn"
                disabled={!!i.archived}
                onClick={() => produce(i, undefined, true)}
              >
                生成母稿
              </button>
            )}
            <div className="actions">
              {!host && (
                <>
                  <button
                    className="btn small"
                    disabled={!!i.archived}
                    onClick={() => produce(i, '图文·小红书')}
                  >
                    <Image />
                    图文
                  </button>
                  <button
                    className="btn small"
                    disabled={!!i.archived}
                    onClick={() => produce(i, '视频·抖音')}
                  >
                    <Film />
                    视频
                  </button>
                </>
              )}
              <button
                className="btn small"
                disabled={!!i.archived}
                onClick={() => produce(i, '直播·抖音直播')}
              >
                <Radio />
                直播
              </button>
            </div>
          </div>
        )
      })}
      {!slice.length && <Empty title="没有匹配的选题" />}
      {pager}
    </section>
  )
}
function Masters({ work, view }: { work: boolean; view: string }) {
  const nav = useNavigate()
  const { briefs, person, media, taskMap, jobs, byId, db, sector } = useData(),
    { get, set } = useFilters()
  const q = get('q').toLowerCase()
  const rows = useMemo(() => {
    const todays = new Set(todayBatches(db, sector).map((b) => b.id))
    const mine = new Set(
      jobs
        .filter((j) =>
          j.schedule?.member
            ? j.schedule.member === person.id
            : j.schedule?.origin === '自主创作' && j.schedule.author === person.name,
        )
        .map((j) => (j.kind === 'master' ? j.mid : byId.get(j.mid)?.batch)),
    )
    const groups = new Map<string, Media[]>()
    for (const m of media) groups.set(m.batch, [...(groups.get(m.batch) || []), m])
    const all = briefs
      .map((b) => {
        const versions = groups.get(b.id) || [],
          feedback = versions.map((m) => taskMap.get(m.id)?.feedback).filter(Boolean)
        const total = feedback.reduce((s, f) => s + (f?.valid || 0), 0)
        return { b, versions, total, filled: feedback.length }
      })
      .filter(
        (r) =>
          (!q || (r.b.topic + r.b.points.join('') + (r.b.text || '')).toLowerCase().includes(q)) &&
          (view === 'today' || get('scope') === 'today'
            ? todays.has(r.b.id) || (r.b.created >= day() && !!r.b.origin)
            : get('scope') === 'complete'
              ? !!r.b.readyAt && r.b.readyAt >= day() && !!r.b.origin
              : get('scope') === 'waiting'
                ? !!r.b.readyAt &&
                  !!r.b.origin &&
                  !r.versions.some(
                    (m) => m.status !== 'draft' && (m.masterVersion || 1) === (r.b.version || 1),
                  )
                : get('scope') === 'pending'
                  ? !r.b.readyAt && jobs.some((j) => j.kind === 'master' && j.mid === r.b.id && isActive(j))
                  : view === 'mine'
                    ? mine.has(r.b.id)
                    : view === 'picks'
                      ? r.total > 0 && r.versions.length < 8
                      : true),
      )
    const seen = new Set<string>()
    return all
      .sort((a, b) =>
        view === 'picks'
          ? b.total - a.total
          : Number(!!b.b.ideaId) - Number(!!a.b.ideaId) || b.b.created - a.b.created,
      )
      .filter((r) => {
        if (get('history') === 'all') return true
        if (seen.has(r.b.topic)) return false
        seen.add(r.b.topic)
        return true
      })
  }, [briefs, view, person, media, taskMap, jobs, byId, q, get])
  const { slice, pager } = usePage(rows)
  return (
    <section className="panel item-pad">
      <div className="s-tools">
        <SearchBox value={get('q')} onChange={(v) => set('q', v)} placeholder="按主题或内容搜索" />
        {!work && view !== 'picks' && (
          <Select
            label="母稿状态"
            value={view === 'today' ? 'today' : get('scope')}
            onChange={(v) =>
              nav('/admin/briefs?tab=briefs&scope=' + v + (q ? '&q=' + encodeURIComponent(q) : ''), {
                replace: true,
              })
            }
            options={[
              ['', '全部母稿'],
              ['today', '今日母稿'],
              ['complete', '今日完成'],
              ['pending', '待完成'],
              ['waiting', '待分发'],
            ]}
          />
        )}
        <Select
          label="母稿版本"
          value={get('history')}
          onChange={(v) => set('history', v)}
          options={[
            ['', '同题合并'],
            ['all', '全部记录'],
          ]}
        />
        <span className="hint">
          {view === 'picks' ? '按已回填的有效咨询推荐跨渠道复用' : '共 ' + rows.length + ' 份母稿'}
        </span>
      </div>
      {slice.map(({ b, versions, total, filled }) => (
        <div className="brief-row ed-brief-row" key={b.id}>
          <button className="idea-name" onClick={() => see(b.id)}>
            <span className="s-kind copy">
              <BookOpenText />
            </span>
            <div>
              <strong>{b.topic}</strong>
              <small>
                {b.origin || '历史内容'} · {stamp(b.created)} ·{' '}
                {b.readyAt ? 'V' + (b.version || 1) + ' · ' + wordCount(b.text || '') + ' 字' : '等待制作'}
              </small>
              {b.readyAt && <p className="ed-excerpt">{excerpt(b.text || '', 88)}</p>}
            </div>
          </button>
          <div className="b-counts">
            {[Image, Film, Radio].map((I, n) => (
              <span key={n}>
                <I />
                {versions.filter((m) => (n === 0 ? !m.video && !m.live : n === 1 ? m.video : m.live)).length}
              </span>
            ))}
          </div>
          {!work && <span className="hint">{filled ? '有效咨询 ' + total + ' 条' : '尚无反馈'}</span>}
          <div className="actions">
            <button className="btn small" onClick={() => see(b.id)}>
              查看母稿
            </button>
            <button className="btn small primary" disabled={!work && !b.readyAt} onClick={() => batchOf(b)}>
              {work ? '继续创作' : '分发制作'}
            </button>
          </div>
        </div>
      ))}
      {!slice.length && (
        <Empty title={view === 'mine' ? '还没有提交创作' : '暂无匹配的母稿'}>
          <button
            className="btn"
            onClick={() => (work ? set('tab', 'ideas') : nav('/admin/ideas?tab=ideas'))}
          >
            前往选题池
          </button>
        </Empty>
      )}
      {pager}
    </section>
  )
}
export function IdeaPanel({ id, work }: { id?: string; work: boolean }) {
  const { ideas, db, sources, sector, person } = useData(),
    i = ideas.find((x) => x.id === id)
  const [title, name] = useState(i?.title || ''),
    [score, set] = useState(i?.score == null ? '' : String(i.score))
  const [refs, pick] = useState<string[]>(i?.refs || [])
  const [points, setPoints] = useState('')
  const b = i && latestBrief(db, i.id)
  const hasPlan =
    b && (b.readyAt || db.jobs.some((j) => j.kind === 'master' && j.mid === b.id && isActive(j)))
  const save = async (open: boolean) => {
    let key = id
    if (
      await mutate((d) => {
        if (id) {
          if (!work && score !== (i?.score == null ? '' : String(i.score)))
            editScore(d, id, score.trim() === '' ? undefined : Number(score))
        } else {
          key = addIdea(d, sector, title, {
            refs,
            points: points.split(/\r?\n/),
            author: work ? person.name : '运营负责人',
            origin: work ? '员工选题' : '人工添加',
            score: work || !score.trim() ? undefined : +score,
          }).id
        }
      }, '已保存选题')
    ) {
      if (open) openPanel({ kind: 'order', ideaId: key, solo: !work })
      else close()
    }
  }
  return (
    <Modal
      side
      title={i ? '选题详情' : '添加选题'}
      footer={
        <>
          {i && !work && (
            <button
              className="btn"
              onClick={async () => {
                if (
                  await mutate(
                    (d) => {
                      lookup(d.plan!.ideas, i.id).archived = !i.archived
                    },
                    i.archived ? '选题已恢复' : '选题已归档',
                  )
                )
                  close()
              }}
            >
              {i.archived ? '恢复' : '归档'}
            </button>
          )}
          {(!i || !work) && (
            <button className="btn" onClick={() => save(false)}>
              {i ? '保存评分' : '存入选题池'}
            </button>
          )}
          {!i?.archived && (work || !hasPlan) && (
            <button className="btn primary" onClick={() => save(true)}>
              {work ? (i ? '安排创作' : '保存并创作') : i ? '生成母稿' : '保存并生成母稿'}
              <ArrowRight />
            </button>
          )}
        </>
      }
    >
      <div className="stack">
        {i ? (
          <>
            <h2>{i.title}</h2>
            <div className="between">
              {scoreNumber(i)}
              <span className="hint">
                {i.origin} · {stamp(i.created)}
              </span>
            </div>
            <div className="ed-evaluation">
              <strong>情报 Agent 评价</strong>
              <p>{ideaReview(i)}</p>
              <small>
                {i.reasons.join(' · ') ||
                  (i.score == null ? '未评分，不参与自动选题，可手动送入策划。' : '人工录入评分')}
              </small>
            </div>
            {!work && <IdeaOrigins idea={i} />}
            <h3>参考要点</h3>
            <div className="formatted">{ideaTopic(db, i).points.join('\n\n')}</div>
            {b && (
              <>
                <h3>流转记录</h3>
                <button className="item-row" onClick={() => see(b.id)}>
                  <BookOpenText />
                  <span>
                    {stamp(b.created)} · 营销策划部 ·{' '}
                    {b.readyAt ? '母稿 V' + (b.version || 1) : '查看制作进度'}
                  </span>
                  <ChevronRight />
                </button>
              </>
            )}
          </>
        ) : (
          <label className="field">
            选题标题
            <input
              autoFocus
              maxLength={80}
              value={title}
              placeholder="例如，号码的月租和最低消费如何比较？"
              onChange={(e) => name(e.target.value)}
            />
          </label>
        )}
        {!i && (
          <label className="field">
            内容要点（选填）
            <textarea
              rows={4}
              maxLength={260}
              value={points}
              placeholder="每行一个要点，最多 3 条，每条不超过 85 字"
              onChange={(e) => setPoints(e.target.value)}
            />
            <small>
              {work ? '图文、视频和直播会共用这些要点。' : '这些内容会作为营销策划部撰写母稿的参考。'}
            </small>
          </label>
        )}
        {!work && (
          <label className="field">
            选题评分
            <input
              type="number"
              min="0"
              max="100"
              placeholder="留空则不参与自动计划"
              value={score}
              onChange={(e) => set(e.target.value)}
            />
          </label>
        )}
        <div>
          <h3 className="form-heading">参考资料</h3>
          {sources
            .filter((s) => !s.offShelf && (!work || s.verified) && (!i || refs.includes(s.id)))
            .map((s) => (
              <label key={s.id} className="checkline s-reference">
                <input
                  type="checkbox"
                  disabled={!!i}
                  checked={refs.includes(s.id)}
                  onChange={(e) => pick(e.target.checked ? [...refs, s.id] : refs.filter((k) => k !== s.id))}
                />
                {s.name}
              </label>
            ))}
          {!refs.length && <p className="hint">未关联资料，发布前请核对业务信息。</p>}
        </div>
      </div>
    </Modal>
  )
}
type OrderPanelProps = Extract<Overlay, { kind: 'order' }> & { work: boolean }
export function OrderPanel(props: OrderPanelProps) {
  if (!props.work && props.solo) return <MasterOrder ideaId={props.ideaId} />
  return <DistributionPanel {...props} />
}
function DistributionPanel({ work, briefId, ideaId, channel, solo }: OrderPanelProps) {
  const { ideas, sector, briefs, db, policy, person, media, accounts } = useData()
  const nav = useNavigate(),
    host = work && person.role === '合作主播'
  const existing = briefs.find((x) => x.id === briefId)
  const pool = ideas.filter((i) => !i.archived).sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const [id, choose] = useState(
    ideaId || existing?.ideaId || dailySelection(db, sector)[0]?.id || pool[0]?.id || '',
  )
  const [now] = useState(Date.now()),
    [start, when] = useState(localInput(now)),
    [due, until] = useState(localInput(now + policy.hours * hours))
  const [priority, rank] = useState<Priority>(2)
  const [channels, pick] = useState<string[]>(
    solo ? [] : host ? ['直播·抖音直播'] : channel ? [channel] : work ? ['图文·小红书'] : policy.channels,
  )
  const [mode, setMode] = useState<VideoMode>(policy.mode)
  const [expectedVersion] = useState(existing?.version || (existing ? 1 : undefined))
  const [newVersion, another] = useState(false),
    [busy, lock] = useState(false)
  const idea = pool.find((i) => i.id === id)
  const b = existing || latestBrief(db, id)
  const rooms = accounts.filter((a) => a.platform === '抖音直播' && a.active)
  const [liveAt, setLive] = useState(localInput(now + 3 * hours)),
    [room, setRoom] = useState(rooms[0]?.id || ''),
    [duration, length] = useState(90),
    [product, productName] = useState('')
  const live = channels.some((c) => c.startsWith('直播')),
    video = channels.some((c) => c.startsWith('视频'))
  const list = b
    ? media.filter(
        (m) =>
          m.batch === b.id &&
          (m.masterVersion || 1) === (b.version || 1) &&
          m.status !== 'draft' &&
          !isLive(m) &&
          channels.includes(channelOf(m)),
      )
    : []
  const overlaps = new Set(list.map(channelOf))
  const total = channels.length - (newVersion ? 0 : overlaps.size)
  async function save() {
    if (busy) return
    if (!existing && !idea) return notify('请先选择选题', true)
    if (work && !policy.employee) return notify('暂未开放自主创作', true)
    lock(true)
    let dest = ''
    const ok = await mutate(
      (d) => {
        const result = planContent(d, sector, {
          ideaId: existing ? undefined : id,
          briefId,
          expectedVersion,
          member: work ? person.id : undefined,
          channels,
          mode,
          priority,
          start: +new Date(start),
          due: +new Date(due),
          newVersion,
          liveAt: +new Date(liveAt),
          room,
          duration,
          product,
        })
        dest = result.brief.id
        heartbeat(d)
      },
      total ? '已加入排期 · ' + total + ' 份渠道内容' : '已加入母稿排期',
    )
    lock(false)
    if (ok) {
      close()
      if (!work) nav('/admin/briefs/' + encodeURIComponent(dest) + '?tab=distribution')
      else nav('/work/ideas?tab=mine')
    }
  }
  return (
    <Modal
      title={work ? '自主创作' : existing ? '分发制作' : solo ? '新建母稿' : '新建任务'}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button
            className="btn primary"
            disabled={busy || (!total && !!b?.readyAt) || (!total && channels.length > 0)}
            onClick={save}
          >
            <CalendarClock />
            {channels.length ? '加入排期 · ' + total + ' 份' : '仅生成母稿'}
          </button>
        </>
      }
    >
      <div className="stack">
        {existing ? (
          <div>
            <h3>{existing.topic}</h3>
            <span className="hint">复用母稿 V{existing.version || 1}</span>
          </div>
        ) : (
          <label className="field">
            选择选题
            <Select
              label="选择选题"
              options={pool.map((i) => [
                i.id,
                (i.score == null ? '未评分' : i.score + '分') + ' · ' + i.title,
              ])}
              value={id}
              onChange={choose}
            />
          </label>
        )}
        {!existing && (
          <div className="between">
            <span className="hint">{b?.readyAt ? '已有母稿，将直接复用' : '将先制作一份共享母稿'}</span>
            <button className="text-btn" onClick={() => ideaInfo()}>
              <Plus />
              新选题
            </button>
          </div>
        )}
        <div className="between">
          <h3>内容与平台</h3>
          {!host && (
            <div className="actions">
              <button className="text-btn" onClick={() => pick([...defaults])}>
                标准 8 份
              </button>
              <button className="text-btn" onClick={() => pick([])}>
                仅母稿
              </button>
            </div>
          )}
        </div>
        <ChannelPicker value={channels} onChange={pick} live onlyLive={host} />
        {!host && <p className="hint">每个平台先适配母稿，再分别制作图文和视频。直播按场次单独安排。</p>}
        {!!overlaps.size && (
          <div className="s-duplicates">
            <p>已安排 {Array.from(overlaps).join('、')}，默认跳过。</p>
            <label className="checkline">
              <input type="checkbox" checked={newVersion} onChange={(e) => another(e.target.checked)} />
              为重复渠道另做一版
            </label>
          </div>
        )}
        {video && (
          <label className="field">
            视频方式
            <Select
              label="视频方式"
              options={videoModes.map((m) => [
                m,
                m === '全 AI 视频'
                  ? '本地模板样片 · 模拟 AI 制作'
                  : m === '真人实拍'
                    ? '真人实拍 · 先领脚本'
                    : '数字人口播 · 待上传成片',
              ])}
              value={mode}
              onChange={(v) => setMode(v as VideoMode)}
            />
          </label>
        )}
        {live && (
          <>
            <div className="form-grid">
              <label className="field">
                开播时间
                <input type="datetime-local" value={liveAt} onChange={(e) => setLive(e.target.value)} />
              </label>
              <NumField label="场次时长" unit="分钟" n={duration} min={5} max={720} change={length} />
            </div>
            <label className="field">
              直播账号
              <Select
                label="直播账号"
                value={room}
                onChange={setRoom}
                options={rooms.map((a) => [a.id, a.name])}
              />
            </label>
            <label className="field">
              主推商品
              <input
                placeholder="选填，留空使用业务线讲解提纲"
                value={product}
                maxLength={100}
                onChange={(e) => productName(e.target.value)}
              />
            </label>
          </>
        )}
        <div className="form-grid">
          <label className="field">
            计划开始
            <input type="datetime-local" value={start} onChange={(e) => when(e.target.value)} />
          </label>
          <label className="field">
            计划截止
            <input type="datetime-local" value={due} onChange={(e) => until(e.target.value)} />
          </label>
        </div>
        {!work && <PrioritySelect value={priority} change={rank} />}
        <p className="hint">本地模板制作，仅创建内部任务。发布前需人工核对内容和平台可用形式。</p>
      </div>
    </Modal>
  )
}
export function Matrix() {
  const { db, sector, jobs, taskMap, policy, people, blocked } = useData(),
    { get, set } = useFilters(),
    nav = useNavigate()
  const filter = get('filter'),
    source = get('source', 'daily'),
    p = get('platform'),
    kind = get('kind'),
    view = get('view', 'matrix')
  const scope = productionData(db, sector, Date.now(), source)
  const groups = new Map<string, Media[]>()
  const batch = get('batch')
  for (const m of scope.media) {
    if (
      (batch && m.batch !== batch) ||
      (p && p !== m.platform) ||
      (kind && (kind === 'video') !== isVideo(m))
    )
      continue
    groups.set(m.batch, [...(groups.get(m.batch) || []), m])
  }
  const rows = scope.batches
    .filter((b) => groups.has(b.id))
    .sort((a, b) => b.created - a.created || a.topic.localeCompare(b.topic))
  const active = new Map(jobs.filter(isActive).map((j) => [j.mid, j]))
  const now = Date.now()
  const state = (m: Media) => {
    const t = taskMap.get(m.id),
      job = active.get(m.id)
    if (
      (blocked.has(m.id) && !t?.published) ||
      job?.error ||
      t?.issue ||
      t?.warned ||
      (job && job.schedule!.due < now)
    )
      return '异常'
    if (t?.status === 'published') return '已发布'
    if (t?.status === 'reworking') return '返工中'
    if (job)
      return ['等待依赖', '运行中', '排队中'].includes(statusOf(db, job)) ? '生产中' : statusOf(db, job)
    if (t?.status === 'posting') return '待发布'
    if (t?.status === 'reviewing') return '待核对'
    if (m.status === 'draft') return '草稿'
    if (needsClip(m)) return '待拍摄'
    return '待领取'
  }
  const matches = (m: Media) => {
    const t = taskMap.get(m.id)
    if (filter === '在手') return !!t?.owner && !t.published
    if (filter === '已领取') return !!t?.owner
    return !filter || state(m) === filter
  }
  const filtered = rows.filter((b) => groups.get(b.id)?.some(matches))
  const { slice, pager } = usePage(filtered, 20)
  const all = rows.flatMap((b) => groups.get(b.id) || [])
  const versions = all.filter((m) => !m.original && m.status !== 'draft'),
    ready = versions.filter(scope.ready)
  const taken = all.filter((m) => taskMap.get(m.id)?.owner),
    published = taken.filter((m) => taskMap.get(m.id)?.published)
  const extra = scope.media.some((m) => m.platform === '朋友圈')
  const lanesShown = [...lanes, ...(extra ? ['朋友圈' as const] : [])].filter((c) => !p || c === p)
  const cols = lanesShown
    .flatMap((c) => ['图文·' + c, ...(c === '朋友圈' ? [] : ['视频·' + c])])
    .filter((c) => !kind || c.startsWith(kind === 'image' ? '图文' : '视频'))
  const cards = all
    .filter(matches)
    .sort((a, b) => Number(state(b) === '待领取') - Number(state(a) === '待领取') || b.created - a.created)
  const cardPage = usePage(cards, 12)
  const channel = lanes.find((c) => c === p)
  const open = (m: Media) => {
    const j = active.get(m.id),
      t = taskMap.get(m.id)
    if (t) openItem(m.id)
    else if (j) goJob(j.id)
    else openPanel({ kind: 'media', id: m.id })
  }
  return (
    <div className="s-main">
      <PageTitle
        title="成品中心"
        meta={
          <span>
            {sectors[sector]} ·{' '}
            {source === 'daily' ? '今日自动计划' : source === 'today' ? '今日全部新增' : '全部批次'}
          </span>
        }
      >
        <button className="btn" onClick={() => nav('/admin/schedule?view=rules')}>
          <Settings2 />
          产能设置
        </button>
        <button className="btn primary" onClick={() => openPanel({ kind: 'order' })}>
          <Plus />
          新建任务
        </button>
      </PageTitle>
      <div className="s-stack">
        <div className="platform-tabs">
          {['', ...lanes, ...(extra ? ['朋友圈'] : [])].map((name) => (
            <button
              key={name}
              aria-pressed={p === name}
              onClick={() => {
                if (name === '朋友圈' && kind === 'video')
                  nav('/admin/matrix?source=' + source + '&platform=朋友圈&view=' + view)
                else set('platform', name)
              }}
            >
              {name ? <PlatformIcon p={name as Media['platform']} /> : <Boxes />}
              {name || '全部平台'}
            </button>
          ))}
        </div>
        {channel && (
          <section className="panel channel-summary">
            <span className="j-row">
              <PlatformIcon p={channel} />
              <b>{channel}运营</b>
            </span>
            <span>{platformProfiles[channel].focus}</span>
            <button
              className="text-btn"
              onClick={() => openPanel({ kind: 'agent', bot: platformBots[channel] })}
            >
              岗位设置
              <ChevronRight />
            </button>
          </section>
        )}
        {batch && (
          <div className="note between">
            <span>当前母稿　{rows[0]?.topic || '暂无匹配版本'}</span>
            <button className="text-btn" onClick={() => set('batch', '')}>
              查看全部母稿
            </button>
          </div>
        )}
        <Numbers
          items={[
            {
              label: '计划制作',
              num: versions.length,
              unit: '份',
              icon: Boxes,
              tone: 'blue',
              note: rows.length + ' 套 · 不含加发与直播',
              go: () => set('filter', ''),
            },
            {
              label: '成品就绪',
              num: ready.length,
              unit: '/ ' + versions.length,
              icon: CircleCheck,
              tone: 'green',
              note:
                '图文 ' + ready.filter((m) => !isVideo(m)).length + ' · 视频 ' + ready.filter(isVideo).length,
            },
            {
              label: '待领取',
              num: all.filter((m) => state(m) === '待领取').length,
              unit: '项',
              icon: Users,
              tone: 'orange',
              note: '已领取待办 ' + (taken.length - published.length) + ' 份 · 含拍摄与加发',
              go: () => set('filter', '待领取'),
            },
            {
              label: '已发布',
              num: published.length,
              unit: '次',
              icon: ListChecks,
              tone: 'purple',
              note: '本批已登记的账号发布次数',
              go: () => set('filter', '已发布'),
            },
          ]}
        />
        <section className="panel item-pad">
          <div className="s-tools">
            <Tabs
              value={kind}
              compact
              onChange={(v) => set('kind', v)}
              values={
                p === '朋友圈'
                  ? [
                      ['', '全部内容'],
                      ['image', '图文'],
                    ]
                  : [
                      ['', '全部内容'],
                      ['image', '图文'],
                      ['video', '视频'],
                    ]
              }
            />
            <div className="s-grow" />
            <Select
              value={source}
              label="批次范围"
              options={[
                ['daily', '今日自动计划'],
                ['today', '今日全部新增'],
                ['all', '全部批次'],
              ]}
              onChange={(v) => set('source', v)}
            />
            <Select
              value={filter}
              label="版本状态"
              options={[
                ['', '全部状态'],
                '异常',
                '生产中',
                '已排期',
                '待领取',
                ['在手', '已领取待办'],
                '待核对',
                '待拍摄',
                '待发布',
                '已发布',
                '返工中',
                '草稿',
                '已暂停',
                '预算不足',
                '待启动',
              ]}
              onChange={(v) => set('filter', v)}
            />
            <Tabs
              value={view}
              compact
              onChange={(v) => set('view', v)}
              values={[
                ['matrix', '矩阵视图'],
                ['cards', '成品视图'],
              ]}
            />
          </div>
          {view === 'cards' ? (
            <>
              <div className="finish-cards">
                {cardPage.slice.map((m) => {
                  const t = taskMap.get(m.id)
                  return (
                    <button className="finish-card" key={m.id} onClick={() => open(m)}>
                      <span className="finish-art">
                        <Thumbnail cover={m.cover} />
                        <span>
                          {isVideo(m) ? <Film /> : <Image />}
                          {m.video && !t
                            ? '视频制作'
                            : needsClip(m)
                              ? '待拍脚本'
                              : m.video?.sample
                                ? '模板样片'
                                : m.video
                                  ? '成片'
                                  : '图文'}
                        </span>
                      </span>
                      <b>{m.title}</b>
                      <div className="between">
                        <PlatformTag p={m.platform} />
                        <span className={'matrix-cell ' + state(m)}>{state(m)}</span>
                      </div>
                      <small>
                        {t?.accountName || '等待入库'}
                        {t?.owner ? ' · ' + (people.find((v) => v.id === t.owner)?.name || '已领取') : ''}
                      </small>
                    </button>
                  )
                })}
              </div>
              {!cards.length && <Empty title="暂无匹配的成品" sub="可以切换平台、内容类型或批次范围。" />}
              {cardPage.pager}
            </>
          ) : (
            <>
              <div className="matrix-scroll">
                <table className="matrix" style={{ minWidth: Math.max(420, 210 + cols.length * 99) }}>
                  <thead>
                    <tr>
                      <th rowSpan={2}>母稿主题 / 已就绪</th>
                      {lanesShown.map((c) => {
                        const count = cols.filter((k) => k.endsWith('·' + c)).length
                        return count ? (
                          <th key={c} colSpan={count} className="platform-group">
                            <PlatformTag p={c} />
                          </th>
                        ) : null
                      })}
                    </tr>
                    <tr>
                      {cols.map((c) => (
                        <th key={c} className={c.startsWith('视频') ? 'vid-group' : 'img-group'}>
                          {c.startsWith('视频') ? <Film /> : <Image />}
                          {c.split('·')[0]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((b) => {
                      const list = groups.get(b.id) || []
                      return (
                        <tr key={b.id}>
                          <td>
                            <button onClick={() => see(b.id)}>
                              <b title={b.topic}>{b.topic}</b>
                              <small>
                                {ready.filter((v) => v.batch === b.id).length}/
                                {versions.filter((v) => v.batch === b.id).length} 份就绪
                              </small>
                            </button>
                          </td>
                          {cols.map((c) => {
                            const items = list.filter((m) => channelOf(m) === c),
                              m =
                                (filter ? items.find(matches) : undefined) ||
                                items.find((m) => state(m) === '异常') ||
                                items[0]
                            if (!m)
                              return (
                                <td key={c} className="hint">
                                  —
                                </td>
                              )
                            const t = taskMap.get(m.id),
                              s = state(m),
                              j = active.get(m.id)
                            const stale = t?.status === 'open' && now - t.created >= policy.holdHours * hours
                            const stalled = j?.schedule?.running && now - j.updated >= 30 * 60000
                            const age =
                              t?.claimed && !t.published && now - t.claimed >= 3600000
                                ? ' · ' + Math.floor((now - t.claimed) / 3600000) + 'h'
                                : ''
                            return (
                              <td key={c}>
                                <button
                                  aria-label={b.topic + ' ' + c + ' ' + s}
                                  title={
                                    stale
                                      ? '上架超过 ' + policy.holdHours + ' 小时未领取'
                                      : stalled
                                        ? '超过 30 分钟无进展'
                                        : s
                                  }
                                  className={
                                    'matrix-cell ' +
                                    s +
                                    (stale || stalled ? ' slow' : '') +
                                    (filter && items.some((v) => state(v) === filter) ? ' found' : '')
                                  }
                                  onClick={() => open(m)}
                                >
                                  {s}
                                  {items.length === 1 && (
                                    <small>
                                      {j
                                        ? progressOf(j).percent + '%'
                                        : t?.owner
                                          ? (people.find((p) => p.id === t.owner)?.name || '已领取') + age
                                          : t
                                            ? time(t.created)
                                            : ''}
                                    </small>
                                  )}
                                </button>
                                {items.length > 1 && (
                                  <button
                                    className="matrix-extra"
                                    onClick={() => openPanel({ kind: 'matrix', ids: items.map((m) => m.id) })}
                                  >
                                    共 {items.length} 份
                                  </button>
                                )}
                              </td>
                            )
                          })}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              {!slice.length && (
                <Empty title="此范围还没有对应任务">
                  <button className="btn" onClick={() => nav('/admin/matrix?source=all')}>
                    全部批次
                  </button>
                </Empty>
              )}
              {pager}
            </>
          )}
          <p className="hint">点击成品在新标签页查看或领取，点击制作中任务查看进度。待拍脚本不计入就绪数。</p>
        </section>
        <div className="between">
          <More to="/admin/operations" text="查看员工发布进度" />
          <More to="/admin/assets" text="按日期查找历史素材" />
        </div>
      </div>
    </div>
  )
}
export function Versions({ ids }: { ids: string[] }) {
  const { byId, taskMap, jobs } = useData()
  return (
    <Modal title="渠道版本与账号">
      {ids.map((id) => {
        const m = byId.get(id),
          t = taskMap.get(id),
          job = jobs.find((j) => j.mid === id && isActive(j))
        if (!m) return null
        return (
          <MediaLine
            key={id}
            m={m}
            info={t?.accountName || 'V' + m.version}
            action={t?.published ? '已发布' : '查看'}
            onClick={() => (t ? openItem(m.id) : job ? goJob(job.id) : openPanel({ kind: 'media', id }))}
          />
        )
      })}
    </Modal>
  )
}
