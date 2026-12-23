import { day, isLive, needsClip, isVideo, isChannel } from './model.ts'
import type { DB, Sector, Media } from './model.ts'
import { isActive } from './production.ts'
import { scheduleFor, todayBatches } from './planner.ts'

export const isAuto = (origin?: string) => origin === '每日计划' || origin === '库存补充'
export function productionData(db: DB, sector: Sector, now = Date.now(), scope = 'daily') {
  const start = day(now),
    end = day(now, 1)
  const jobs = db.jobs.filter((j) => j.sector === sector && j.kind === 'create' && !j.schedule?.cancelled)
  const ids = new Set(
    jobs.filter((j) => j.created >= start && j.created < end && isAuto(j.schedule?.origin)).map((j) => j.mid),
  )
  const media = db.media.filter(
    (m) =>
      m.sector === sector &&
      !isLive(m) &&
      (scope === 'all' ||
        (scope === 'today' && m.created >= start && m.created < end) ||
        (scope === 'daily' && (ids.has(m.id) || !!(m.original && ids.has(m.original))))),
  )
  const groups = new Set(media.map((m) => m.batch))
  const batches =
    scope === 'daily'
      ? todayBatches(db, sector, now)
      : db.briefs.filter((b) => b.sector === sector && groups.has(b.id))
  const versions = media.filter((m) => !m.original && m.status !== 'draft')
  const tasks = new Map(db.tasks.filter((t) => t.sector === sector).map((t) => [t.mid, t]))
  const off = new Set(db.sources.filter((s) => s.sector === sector && s.offShelf).map((s) => s.id))
  const ready = (m: Media) => {
    const t = tasks.get(m.id)
    return (
      !!t && (!m.sourceIds.some((s) => off.has(s)) || !!t.published) && !needsClip(m) && m.status !== 'revise'
    )
  }
  const events = scheduleFor(db, sector, now).filter(
    (t) => ['sync', 'hot', 'rival', 'voice', 'score'].includes(t.key) && (t.enabled || !!t.event),
  )
  const active = new Map(db.jobs.filter((j) => j.sector === sector && isActive(j)).map((j) => [j.mid, j]))
  const count = (list: Media[]) => ({ n: list.length, done: list.filter(ready).length })
  const split = (list: Media[]) => ({
    image: count(list.filter((m) => !isVideo(m))),
    video: count(list.filter(isVideo)),
    ...count(list),
  })
  const lines = versions.filter((m) => isChannel(m.platform))
  const available = media.filter(
    (m) => tasks.get(m.id)?.status === 'open' && ready(m) && !tasks.get(m.id)?.issue,
  )
  return {
    media,
    lines,
    batches,
    versions,
    tasks,
    ready,
    events,
    active,
    available,
    split,
    totals: split(versions),
  }
}
