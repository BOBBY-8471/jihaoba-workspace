import { create } from 'zustand'
import { useMemo } from 'react'
import type { DB, Sector, Member, Stage, Platform, Media } from './model.ts'
import { seed, upgrade } from './seed.ts'
import { claim, approve, complete } from './flow.ts'
import { openItem } from './links.ts'
import { heartbeat, needsHeartbeat } from './planner.ts'
import { uid, date } from './model.ts'
import { MAX_BACKUP_SIZE, references, verifyPictures, verifySnapshot } from './backup.ts'
export type Overlay =
  | { kind: 'media'; id: string; preview?: boolean }
  | { kind: 'task'; id: string; action?: 'post' | 'feedback' }
  | { kind: 'source'; id?: string; originTask?: string }
  | { kind: 'member' | 'account'; id?: string }
  | { kind: 'agent'; bot: number }
  | { kind: 'job'; id: string }
  | { kind: 'order'; ideaId?: string; briefId?: string; channel?: string; solo?: boolean }
  | { kind: 'idea'; id?: string }
  | { kind: 'hot'; id: string; create?: boolean }
  | { kind: 'brief'; id: string }
  | { kind: 'matrix'; ids: string[] }
  | { kind: 'session'; id?: string; topic?: number; batch?: string }
  | { kind: 'help' | 'notifications' | 'profile' | 'search' | 'settings' | 'report' | 'roles' }
  | { kind: 'reader'; media: Media }
export type Filters = { stage?: Stage; platform?: Platform }
type AppState = {
  db: DB | null
  error: string
  sector: Sector
  actor: string
  theme: 'light' | 'dark'
  panel: Overlay | null
  toast: { text: string; error: boolean } | null
  compact: boolean
  open: (panel: Overlay | null) => void
  swap: (sector: Sector) => void
  choose: (id: string) => void
  toggleTheme: () => void
  collapse: () => void
}
export const pref = {
  get: (key: string) => {
    try {
      return localStorage.getItem('jhb.' + key)
    } catch {
      return null
    }
  },
  set: (key: string, val: string) => {
    try {
      localStorage.setItem('jhb.' + key, val)
    } catch {
      /* Session remains usable if browser preferences are restricted. */
    }
  },
}
export const useApp = create<AppState>((set, get) => ({
  db: null,
  error: '',
  actor: pref.get('identity') || 'lin',
  sector: pref.get('sector') === 'plate' ? 'plate' : 'mobile',
  theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  panel: null,
  toast: null,
  compact: pref.get('compact') === 'y',
  open: (panel) => set({ panel }),
  swap: (sector) => {
    pref.set('sector', sector)
    set({ sector, panel: null })
  },
  choose: (actor) => {
    pref.set('identity', actor)
    set({ actor, panel: null })
  },
  toggleTheme: () => {
    const theme = get().theme === 'dark' ? 'light' : 'dark'
    document.documentElement.dataset.theme = theme
    pref.set('appearance', theme)
    set({ theme })
  },
  collapse: () => {
    const compact = !get().compact
    pref.set('compact', compact ? 'y' : 'n')
    set({ compact })
  },
}))
export const openPanel = (p: Overlay | null) => {
  const state = useApp.getState()
  if (p?.kind === 'task' && !p.action && state.db) {
    const task = state.db.tasks.find((t) => t.id === p.id)
    const m = task && state.db.media.find((m) => m.id === task.mid)
    if (m && !m.live) {
      const path = location.protocol === 'file:' ? location.hash.slice(1) : location.pathname
      return openItem(m.id, path.startsWith('/work/'))
    }
  }
  state.open(p)
}
export const close = () => openPanel(null)
let toastTimer = 0
export function notify(text: string, error = false) {
  window.clearTimeout(toastTimer)
  useApp.setState({ toast: { text, error } })
  toastTimer = window.setTimeout(() => useApp.setState({ toast: null }), error ? 5300 : 3000)
}
export function useData() {
  const db = useApp((s) => s.db)!,
    sector = useApp((s) => s.sector),
    actor = useApp((s) => s.actor)
  return useMemo(() => {
    const people = db.members.filter((p) => p.active && p.sectors.includes(sector))
    const person: Member = people.find((p) => p.id === actor) ?? people[0]
    const media = db.media.filter((m) => m.sector === sector).sort((a, b) => b.updated - a.updated)
    const byId = new Map(media.map((m) => [m.id, m]))
    const tasks = db.tasks.filter((t) => t.sector === sector)
    const unavailable = new Set(db.sources.filter((s) => s.offShelf && s.sector === sector).map((s) => s.id))
    const blocked = new Set(
      media.filter((m) => m.sourceIds.some((id) => unavailable.has(id))).map((m) => m.id),
    )
    return {
      db,
      sector,
      people,
      person,
      media,
      byId,
      tasks,
      blocked,
      taskMap: new Map(tasks.map((t) => [t.mid, t])),
      jobs: db.jobs.filter((j) => j.sector === sector).sort((a, b) => b.created - a.created),
      briefs: db.briefs.filter((b) => b.sector === sector),
      hotspots: (db.plan!.hotspots || []).filter((h) => h.sector === sector),
      ideas: db.plan!.ideas.filter((i) => i.sector === sector),
      policy: db.plan!.rules[sector],
      events: db.plan!.logs.filter((e) => e.sector === sector),
      sources: db.sources.filter((s) => s.sector === sector),
      accounts: db.accounts.filter((a) => a.sector === sector),
      runs: db.runs.filter((a) => a.sector === sector).sort((a, b) => b.time - a.time),
    }
  }, [db, sector, actor])
}
export const hosted = !!document.querySelector('meta[name="jhb-mode"][content="scheduler"]')
const auth = { 'X-Jhb-Local': 'workspace' }
let remotePolling = false
function applyRemote(data: DB) {
  if (data.rev >= fromTime) {
    fromTime = data.rev
    useApp.setState({ db: data, error: '' })
  }
}
async function pull() {
  const res = await fetch('/api/workspace', {
    headers: { ...auth, 'If-None-Match': '"' + fromTime + '"' },
    cache: 'no-store',
  })
  if (res.status === 304) {
    if (useApp.getState().error) useApp.setState({ error: '' })
    return
  }
  if (!res.ok) throw Error('本机调度服务暂不可用')
  applyRemote(await res.json())
}
async function send(
  recipe?: (db: DB) => void,
  uploads = new Map<string, Blob>(),
  replace?: DB,
  wipe = false,
) {
  if (!recipe && !replace) {
    await pull()
    return useApp.getState().db!
  }
  const expectedEdit = useApp.getState().db?.editRev ?? 0
  for (let i = 0; i < 5; i++) {
    const current = useApp.getState().db!
    const next = structuredClone(replace || current)
    recipe?.(next)
    const body = new FormData()
    body.append('workspace', new Blob([JSON.stringify(next)], { type: 'application/json' }), 'workspace.json')
    for (const [id, f] of uploads) body.append(id, f, id)
    const r = await fetch('/api/workspace', {
      method: 'POST',
      body,
      headers: { ...auth, 'X-Jhb-Rev': String(current.rev), 'X-Jhb-Replace': wipe ? 'yes' : 'no' },
    })
    if (r.status === 409) {
      await pull()
      if (wipe && (useApp.getState().db?.editRev ?? 0) !== expectedEdit)
        throw Error('有其他人正在修改工作区，请重新确认替换')
      continue
    }
    if (!r.ok) throw Error((await r.text()) || '本机写入失败')
    const result = await r.json()
    next.rev = result.rev
    next.editRev = result.editRev
    applyRemote(next)
    changes?.postMessage(next.rev)
    return next
  }
  throw Error('工作区正在更新，请重试')
}
let connection: Promise<IDBDatabase> | undefined
function connect() {
  if (!connection)
    connection = new Promise((resolve, reject) => {
      const req = indexedDB.open(
        import.meta.env.MODE === 'review' && location.protocol === 'file:'
          ? 'jihaoba-platform-preview'
          : 'jihaoba-workspace-v1',
        1,
      )
      req.onupgradeneeded = () => {
        req.result.createObjectStore('state')
        req.result.createObjectStore('files')
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
  return connection
}
const changes =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel(import.meta.env.MODE === 'review' ? 'jhb-platform-preview' : 'jhb-records')
    : null
let fromTime = 0
// A new preview opens mid-shift so the visitor can inspect deliverables immediately.
// The first-run preview fixture never touches a saved workspace or the local scheduler.
function firstWorkspace() {
  if (import.meta.env.MODE !== 'review') return seed()
  const start = Date.now() - 82000,
    d = seed(start)
  for (let i = 1; i <= 82; i++) heartbeat(d, start + i * 1000)
  for (const sector of ['mobile', 'plate'] as const) {
    const ids = new Set(
      d.jobs
        .filter(
          (j) =>
            j.sector === sector && j.kind === 'create' && j.finished && j.schedule?.origin === '每日计划',
        )
        .map((j) => j.mid),
    )
    const finished = d.tasks.filter((t) => ids.has(t.mid) && t.status === 'open')
    for (const [i, t] of finished
      .filter((_, idx) => idx % 4 === 1)
      .slice(0, 4)
      .entries()) {
      const m = d.media.find((m) => m.id === t.mid)!
      claim(d, t.id, 'zhou')
      if (i < 3) {
        approve(d, t.id, 'zhou', m.updated, true)
        complete(d, t.id, 'zhou', Date.now(), 'https://example.com/jihaoba/demo/' + t.id.slice(0, 8))
      }
    }
  }
  return d
}
// The read and write share one transaction. A competing claim sees the latest state.
async function transact(
  recipe?: (db: DB) => void,
  uploads: Map<string, Blob> = new Map(),
  replace?: DB,
  wipe = false,
  clockOnly = false,
) {
  if (hosted) return send(recipe, uploads, replace, wipe)
  const expectedEdit = useApp.getState().db?.editRev ?? 0
  const conn = await connect()
  let committed = false
  const res = await new Promise<DB>((resolve, reject) => {
    const tx = conn.transaction(['state', 'files'], 'readwrite')
    const store = tx.objectStore('state')
    const req = store.get('workspace')
    let state: DB
    tx.oncomplete = () => resolve(state)
    tx.onabort = () => reject(tx.error || Error('本地写入被中止，请检查浏览器存储空间'))
    req.onsuccess = () => {
      try {
        const old = req.result as DB | undefined
        const upgraded = old && (!old.plan?.hotspots || !old.platformWorkflow)
        state = replace || (old ? upgrade(old) : firstWorkspace())
        if (wipe && (old?.editRev ?? 0) !== expectedEdit) throw Error('工作区已变更，请重新确认替换')
        if (wipe) tx.objectStore('files').clear()
        for (const [id, blob] of uploads) tx.objectStore('files').put(blob, id)
        recipe?.(state)
        const changed = clockOnly && heartbeat(state, Date.now())
        if (!old || old.schema !== 2 || upgraded || recipe || replace || changed) {
          committed = true
          if (recipe || replace) state.editRev = (old?.editRev ?? 0) + 1
          state.rev = (old?.rev || 0) + 1
          store.put(state, 'workspace')
        }
      } catch (err) {
        reject(err)
        tx.abort()
      }
    }
  })
  if (res.rev > fromTime || !useApp.getState().db || useApp.getState().error) {
    fromTime = res.rev
    useApp.setState({ db: res, error: '' })
  }
  if (committed) changes?.postMessage(res.rev)
  return res
}
export async function init() {
  try {
    await transact()
  } catch (err) {
    useApp.setState({ error: '无法读取本机工作区。请允许浏览器保存站点数据，再重试。' + String(err) })
  }
}
if (changes)
  changes.onmessage = (e) => {
    if (e.data > fromTime) void init()
  }
export async function mutate(recipe: (db: DB) => void, msg?: string, uploads?: Map<string, Blob>) {
  try {
    await transact(recipe, uploads)
    if (msg) notify(msg)
    return true
  } catch (err) {
    notify(err instanceof Error ? err.message : '保存未完成，请重试', true)
    return false
  }
}
export async function getFile(id: string): Promise<Blob> {
  if (hosted) {
    const r = await fetch('/api/files/' + encodeURIComponent(id), { headers: auth })
    if (!r.ok) throw Error('找不到附件，请重新上传')
    return r.blob()
  }
  const conn = await connect()
  return new Promise((resolve, reject) => {
    const req = conn.transaction('files').objectStore('files').get(id)
    req.onsuccess = () => (req.result ? resolve(req.result) : reject(Error('找不到附件，请重新上传')))
    req.onerror = () => reject(req.error)
  })
}
export function download(blob: Blob, name: string) {
  const u = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = u
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(u), 15000)
}
export function putFile(file: Blob) {
  const id = uid()
  return { id, files: new Map([[id, file]]) }
}
export async function copy(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    notify('已复制到剪贴板')
  } catch {
    const a = document.createElement('textarea')
    a.value = value
    a.style.position = 'fixed'
    a.style.opacity = '0'
    ;(document.querySelector('[role="dialog"]') ?? document.body).append(a)
    a.select()
    const ok = document.execCommand('copy')
    a.remove()
    notify(ok ? '已复制到剪贴板' : '请选中文本后复制', !ok)
  }
}
function resetStudio() {
  for (const s of ['mobile', 'plate']) pref.set('studio.' + s, '')
}
export async function reset() {
  await transact(undefined, new Map(), seed(), true)
  resetStudio()
  useApp.getState().choose('lin')
  useApp.getState().swap('mobile')
  notify('已恢复示例工作区')
}
export async function backup() {
  const { zipSync, strToU8 } = await import('fflate')
  const db = useApp.getState().db!
  verifySnapshot(db)
  const files: Record<string, Uint8Array> = {},
    mime: Record<string, string> = {}
  let size = 0
  for (const id of references(db)) {
    const file = await getFile(id)
    size += file.size
    if (size > MAX_BACKUP_SIZE) throw Error('备份内容超过 250 MB，请先另存并精简大附件')
    files[id] = new Uint8Array(await file.arrayBuffer())
    mime[id] = file.type
  }
  files['data.json'] = strToU8(JSON.stringify({ db, mime }))
  if (size + files['data.json'].length > MAX_BACKUP_SIZE)
    throw Error('备份内容超过 250 MB，请先另存并精简大附件')
  const bytes = zipSync(files, { level: 4 })
  download(
    new Blob([new Uint8Array(bytes)], { type: 'application/zip' }),
    '吉号吧工作区-' + date(Date.now(), true) + '.zip',
  )
}
export async function restore(file: File) {
  if (file.size > MAX_BACKUP_SIZE + 5 * 1024 ** 2) throw Error('仅支持解压后 250 MB 以内的本地备份')
  const { unzipSync, strFromU8 } = await import('fflate')
  let size = 0,
    files: Record<string, Uint8Array>,
    db: DB,
    mime: Record<string, string>
  try {
    const names = new Set<string>()
    files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (entry) => {
        size += entry.originalSize
        if (
          size > MAX_BACKUP_SIZE ||
          names.has(entry.name) ||
          names.size >= 10000 ||
          !(entry.name === 'data.json' || /^[a-f0-9-]{36}$/i.test(entry.name))
        )
          throw Error('文件列表无效')
        names.add(entry.name)
        return true
      },
    })
    const obj = JSON.parse(strFromU8(files['data.json']))
    db = upgrade(obj.db)
    mime = obj.mime
    verifySnapshot(db)
  } catch {
    throw Error('请使用完整的工作区备份 ZIP，解压后不超过 250 MB。当前数据已保留。')
  }
  const uploads = new Map<string, Blob>()
  for (const id of references(db)) {
    if (!Object.hasOwn(files, id) || files[id].length > 80 * 1024 ** 2 || typeof mime?.[id] !== 'string')
      throw Error('备份附件缺失或损坏')
    uploads.set(id, new Blob([new Uint8Array(files[id])], { type: mime[id] || 'application/octet-stream' }))
  }
  await verifyPictures(db, uploads)
  await transact(undefined, uploads, db, true)
  resetStudio()
  close()
  notify('已恢复备份')
}

let ticking = false
export async function tick() {
  const db = useApp.getState().db
  if (!db || ticking || document.hidden) return
  if (hosted) {
    if (remotePolling) return
    remotePolling = true
    try {
      await pull()
    } catch {
      useApp.setState({ error: '与本机服务断开，正在重新连接…' })
    } finally {
      remotePolling = false
    }
    return
  }
  if (!needsHeartbeat(db, Date.now())) return
  ticking = true
  try {
    await transact(undefined, undefined, undefined, false, true)
  } catch (e) {
    notify(e instanceof Error ? e.message : '无法推进本地任务，请重新加载', true)
  } finally {
    ticking = false
  }
}
