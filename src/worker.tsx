import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  CalendarClock,
  ChevronRight,
  ChevronLeft,
  Play,
  Plus,
  Radio,
  Sparkles,
} from 'lucide-react'
import {
  canTake,
  day,
  imagePlatforms,
  isLive,
  isVideo,
  kindOf,
  needsClip,
  sectors,
  stamp,
  time,
  videoPlatforms,
} from './model.ts'
import type { Media, Task } from './model.ts'
import { useData, openPanel } from './store.ts'
import { Thumbnail } from './posters.tsx'
import { Sales } from './lists.tsx'
import {
  Empty,
  More,
  PageTitle,
  PlatformIcon,
  PlatformTag,
  SearchBox,
  SectionTitle,
  Select,
  Tabs,
  TaskTile,
  useFilters,
  usePage,
} from './ui.tsx'
import { goJob, NavStrip, Pill } from './scheduler.tsx'
import { isActive, statusOf } from './production.ts'
import { openItem, itemURL } from './links.ts'
import { claim } from './flow.ts'
import { mutate } from './store.ts'
import entryLive from './art/entry-live.webp'

const detail = (id: string) => openPanel({ kind: 'task', id })
type Page = 'today' | 'tasks' | 'image' | 'video' | 'history'
export function Worker({ page }: { page: Page }) {
  const { person } = useData()
  if (person.role === '销售顾问') return <Sales page={page} />
  if (page === 'history') return <MyHistory />
  if (person.role === '合作主播') return <Live work />
  if (page === 'image' || page === 'video' || page === 'tasks')
    return <Shelf kind={page === 'video' ? 'video' : 'image'} />
  return <Today />
}
function Today() {
  const { sector, person, tasks, byId, policy, blocked } = useData()
  const nav = useNavigate(),
    { set, get } = useFilters()
  const mine = tasks.filter((t) => t.owner === person.id && !isLive(byId.get(t.mid)!))
  const progress = mine.filter((t) => t.published && t.published >= day()).length
  const current = mine.filter((t) => !t.published).sort((a, b) => a.due - b.due)
  const active = current.filter((t) => !get('stage') || t.status === get('stage'))
  const { slice, pager } = usePage(active, 6)
  const feedback = mine.filter((t) => t.published && !t.feedback)
  const [kind, choose] = useState('image')
  const available = tasks.filter(
    (t) => t.status === 'open' && !blocked.has(t.mid) && canTake(byId.get(t.mid)!, person) && !t.issue,
  )
  const n = (v: string) =>
    available.filter((t) => kindOf(byId.get(t.mid)!) === v && byId.get(t.mid)!.platform !== '朋友圈').length
  return (
    <div className="s-main">
      <PageTitle title={person.name + '，你好'} meta={sectors[sector]}>
        {policy.employee && (
          <button className="btn primary" onClick={() => nav('/work/ideas')}>
            <Sparkles />
            自主创作
          </button>
        )}
      </PageTitle>
      <div className="s-stack">
        <section className="panel task-quota">
          <div>
            <span>今日已发布</span>
            <div>
              <b>{progress}</b> / {policy.quota} 条{' '}
              {progress >= policy.quota && <Pill value="已达标" tone="ok" />}
            </div>
            <div className="s-bar big">
              <i style={{ width: Math.min(100, (100 * progress) / policy.quota) + '%' }} />
            </div>
          </div>
          <div className="quota-links">
            {['reviewing', 'posting', 'shooting'].map((s, i) => (
              <button
                key={s}
                onClick={() => {
                  set('stage', get('stage') === s ? '' : s)
                  document.getElementById('my-next')?.scrollIntoView({ block: 'center' })
                }}
              >
                <b>{current.filter((t) => t.status === s).length}</b>
                <span>{['待核对', '待发布', '待拍摄'][i]}</span>
              </button>
            ))}
            <button onClick={() => nav('/work/history?filter=pending')}>
              <b>{feedback.length}</b>
              <span>待反馈</span>
            </button>
          </div>
        </section>
        <section className={'shelf-picker ' + kind}>
          <div className="between">
            <h2>领取素材</h2>
            <Tabs
              compact
              value={kind}
              onChange={choose}
              values={[
                ['image', '图文 · ' + n('image')],
                ['video', '视频 · ' + n('video')],
              ]}
            />
          </div>
          <div className="portal-row">
            {(kind === 'image' ? imagePlatforms.slice(0, 4) : videoPlatforms).map((p) => {
              const count = available.filter(
                (t) => byId.get(t.mid)?.platform === p && kindOf(byId.get(t.mid)!) === kind,
              ).length
              return (
                <button
                  key={p}
                  className={'panel portal portal-' + p}
                  onClick={() => nav('/work/' + kind + '?platform=' + p)}
                >
                  <PlatformTag p={p} />
                  <div>
                    <b>{count}</b> 份可领
                  </div>
                  <small>
                    进入领取 <ArrowRight />
                  </small>
                </button>
              )
            })}
          </div>
          <div className="s-show-all">
            <More
              text={
                kind === 'image'
                  ? '全部图文与朋友圈（另有 ' +
                    available.filter((t) => byId.get(t.mid)?.platform === '朋友圈').length +
                    ' 份）'
                  : '查看全部视频与待拍脚本'
              }
              to={'/work/' + kind}
            />
          </div>
        </section>
        <section id="my-next">
          <SectionTitle title="我的待办" detail={<span className="count">{active.length}</span>}>
            {get('stage') ? (
              <button className="text-btn" onClick={() => set('stage', '')}>
                全部待办
              </button>
            ) : (
              <More to="/work/history" text="我的记录" />
            )}
          </SectionTitle>
          <div className="job-cards">
            {slice.map((t) => (
              <TaskTile key={t.id} m={byId.get(t.mid)!} t={t} />
            ))}
          </div>
          {!active.length && <Empty title="暂无对应待办" />}
          {pager}
        </section>
      </div>
    </div>
  )
}
function Shelf({ kind }: { kind: 'image' | 'video' }) {
  const { byId, tasks, person, policy, blocked } = useData(),
    nav = useNavigate()
  const held = tasks.filter((t) => t.owner === person.id && !t.published && !isLive(byId.get(t.mid)!)).length
  const { get, set, reset } = useFilters()
  const p = get('platform'),
    tab = get('tab', 'open'),
    type = get('type'),
    video = kind === 'video'
  const select = (t: Task) => {
    const m = byId.get(t.mid)!
    return (
      kindOf(m) === kind &&
      canTake(m, person) &&
      (tab === 'open'
        ? t.status === 'open' && !t.issue && !blocked.has(t.mid)
        : !t.published && t.owner === person.id)
    )
  }
  const list = tasks.filter(select)
  const choices = video ? videoPlatforms : imagePlatforms
  const matches = list
    .filter((t) => {
      const m = byId.get(t.mid)!
      return (
        (!p || p === m.platform) &&
        (!video || !type || needsClip(m) === (type === 'shoot')) &&
        (m.title + m.body).includes(get('q').trim())
      )
    })
    .sort((a, b) => b.created - a.created)
  const { slice, pager } = usePage(matches)
  return (
    <div className="s-main">
      <PageTitle title={video ? '视频素材' : '图文素材'} meta={'共 ' + matches.length + ' 份'}>
        {policy.employee && (
          <button className="btn primary" onClick={() => nav('/work/ideas')}>
            <Plus />
            自主创作
          </button>
        )}
      </PageTitle>
      <NavStrip
        tabs={[
          ['open', '可领取'],
          ['mine', '我已领取'],
        ]}
        value={tab}
        select={(v) => set('tab', v)}
      />
      {held >= policy.maxHeld && tab === 'open' && (
        <div className="note warn">
          <span>已领取 {held} 份，达到在手上限。请先完成或放回已有素材。</span>
          <button className="text-btn" onClick={() => nav('/work/today')}>
            查看待办
          </button>
        </div>
      )}
      <div className="s-tools shelf-filter">
        <div className="chip-wrap">
          <button className="pick-chip" aria-pressed={!p} onClick={() => set('platform', '')}>
            全部平台
          </button>
          {choices.map((k) => (
            <button
              className="pick-chip"
              key={k}
              aria-pressed={k === p}
              onClick={() => set('platform', p === k ? '' : k)}
            >
              <PlatformIcon p={k} />
              {k}　{list.filter((t) => byId.get(t.mid)?.platform === k).length}
            </button>
          ))}
        </div>
        <div className="s-grow" />
        {video && (
          <Select
            label="视频类型"
            options={[
              ['', '全部视频'],
              ['cut', '成片与样片'],
              ['shoot', '脚本待拍'],
            ]}
            value={type}
            onChange={(v) => set('type', v)}
          />
        )}
        <SearchBox value={get('q')} onChange={(q) => set('q', q)} placeholder="搜索标题或正文" />
      </div>
      <div className="job-cards shelf-cards">
        {slice.map((t) => (
          <ShelfCard key={t.id} m={byId.get(t.mid)!} t={t} />
        ))}
      </div>
      {!slice.length && (
        <Empty title="暂时没有符合条件的素材">
          <button className="btn" onClick={reset}>
            查看全部
          </button>
        </Empty>
      )}
      {pager}
    </div>
  )
}
function ShelfCard({ m, t }: { m: Media; t: Task }) {
  const { person } = useData(),
    [idx, set] = useState(0),
    [busy, lock] = useState(false)
  const slides = ['', ...(['图文笔记', '商品图文'].includes(m.format) ? m.slides : [])]
  const video = isVideo(m),
    shoot = needsClip(m)
  async function take() {
    const tab = window.open('', '_blank')
    if (tab) tab.opener = null
    lock(true)
    if (await mutate((d) => claim(d, t.id, person.id), '已领取，进入我的工作')) {
      const url = itemURL(m.id, true)
      if (tab && !tab.closed) tab.location.replace(url)
      else location.assign(url)
    } else tab?.close()
    lock(false)
  }
  return (
    <article className="panel shelf-card">
      <div className={'shelf-art ' + (video ? 'movie' : '')}>
        <button onClick={() => openItem(m.id, true)} aria-label={'预览 ' + m.title}>
          <Thumbnail cover={m.cover} slide={slides[idx]} />
          {video && !shoot && (
            <i>
              <Play />
            </i>
          )}
        </button>
        <span>
          {video
            ? shoot
              ? '脚本待拍'
              : m.video?.sample
                ? '模板样片 · 12 秒'
                : '成片 · ' + Math.round(m.video!.duration!) + ' 秒'
            : idx + 1 + ' / ' + slides.length}
        </span>
        {slides.length > 1 && (
          <>
            <button aria-label="上一张" onClick={() => set((idx + slides.length - 1) % slides.length)}>
              <ChevronLeft />
            </button>
            <button aria-label="下一张" onClick={() => set((idx + 1) % slides.length)}>
              <ChevronRight />
            </button>
          </>
        )}
      </div>
      <div className="shelf-copy">
        <div className="between">
          <PlatformTag p={m.platform} />
          <small>{t.accountName}</small>
        </div>
        <h3>{m.title}</h3>
        <div className="actions">
          <button className="btn small" onClick={() => openItem(m.id, true)}>
            预览
          </button>
          <button
            className="btn small primary"
            disabled={busy}
            onClick={t.owner ? () => openItem(m.id, true) : take}
          >
            {t.owner ? '继续处理' : shoot ? '领取拍摄' : '领取'}
          </button>
        </div>
      </div>
    </article>
  )
}
function MyHistory() {
  const { byId, tasks, person } = useData(),
    { get, set } = useFilters()
  const list = tasks
    .filter((t) => t.published && t.owner === person.id && (!get('filter') || !t.feedback))
    .sort((a, b) => b.published! - a.published!)
  const { slice, pager } = usePage(list, 9)
  return (
    <div className="s-main">
      <PageTitle title="我的记录" meta={'已登记 ' + list.length + ' 项'} />
      <NavStrip
        tabs={[
          ['', '全部记录'],
          ['pending', '待反馈'],
        ]}
        value={get('filter')}
        select={(v) => set('filter', v)}
      />
      <div className="job-cards">
        {slice.map((t) => (
          <TaskTile key={t.id} t={t} m={byId.get(t.mid)!} />
        ))}
      </div>
      {!list.length && <Empty title="还没有对应记录" />}
      {pager}
    </div>
  )
}
export function Live({ work = false }: { work?: boolean }) {
  const { media, person, taskMap, jobs, policy, db, blocked } = useData(),
    { get, set } = useFilters()
  const list = media
    .filter((m) => m.live && m.status !== 'draft')
    .filter((m) => {
      const t = taskMap.get(m.id)
      return (
        !work ||
        (person.role === '合作主播' && t && ((!t.owner && !blocked.has(t.mid)) || t.owner === person.id))
      )
    })
  const group = get('group', 'next')
  const rows = list
    .filter((m) => {
      const t = taskMap.get(m.id)
      return group === 'next'
        ? !t?.published
        : group === 'mine'
          ? t?.owner === person.id && !t.published
          : group === 'pending'
            ? t?.published && !t.feedback
            : t?.published
    })
    .sort((a, b) =>
      ['next', 'mine'].includes(group) ? a.live!.start - b.live!.start : b.live!.start - a.live!.start,
    )
  const { slice, pager } = usePage(rows, 8)
  return (
    <div className="s-main">
      <PageTitle title={work ? '主播工作台' : '直播中心'} meta={work ? person.name : '按场次准备和复盘'}>
        {(!work || policy.employee) && (
          <button
            className="btn primary"
            onClick={() => openPanel({ kind: 'order', channel: '直播·抖音直播' })}
          >
            <Plus />
            安排直播
          </button>
        )}
      </PageTitle>
      <NavStrip
        value={group}
        select={(v) => set('group', v)}
        tabs={
          work
            ? [
                ['next', '直播计划', CalendarClock],
                ['mine', '我已领取', Radio],
                ['pending', '待复盘'],
                ['past', '历史场次'],
              ]
            : [
                ['next', '直播计划', CalendarClock],
                ['pending', '待复盘'],
                ['past', '历史场次'],
              ]
        }
      />
      <div className="s-stack">
        {slice.map((m) => {
          const t = taskMap.get(m.id),
            v = m.live!,
            job = jobs.find((j) => j.mid === m.id && isActive(j))
          return (
            <article className="panel live-card" key={m.id}>
              <div className="live-cover">
                <img src={entryLive} alt="" />
                <strong>{time(v.start)}</strong>
                <small>
                  {stamp(v.start).split(' ')[0]} · {Math.round((v.end - v.start) / 60000)} 分钟
                </small>
              </div>
              <div className="live-body">
                <div className="actions">
                  <PlatformTag p={m.platform} />
                  <Pill
                    value={
                      blocked.has(m.id) && !t?.published && !t?.started
                        ? '商品已下架'
                        : job
                          ? statusOf(db, job)
                          : t?.published
                            ? '已完成'
                            : t?.started
                              ? '直播中'
                              : t?.owner
                                ? '已认领'
                                : '待领取'
                    }
                  />
                </div>
                <h2>{m.title}</h2>
                <span>{v.product}</span>
                <small>
                  {t?.accountName || '资料制作中'} ·{' '}
                  {t?.owner ? db.members.find((p) => p.id === t.owner)?.name : '尚未认领'}
                  {t?.feedback ? ' · 有效咨询 ' + t.feedback.valid + ' 条' : ''}
                </small>
              </div>
              <button
                className="btn"
                onClick={() =>
                  job ? goJob(job.id) : t ? detail(t.id) : openPanel({ kind: 'media', id: m.id })
                }
              >
                {job
                  ? '查看进度'
                  : t?.published
                    ? '查看复盘'
                    : work
                      ? t?.owner
                        ? '进入场次'
                        : '预览并认领'
                      : '查看场次'}
                <ChevronRight />
              </button>
            </article>
          )
        })}
        {!rows.length && <Empty title="暂无对应场次" />}
        {pager}
      </div>
    </div>
  )
}
