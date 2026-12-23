import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { agents, isRunnable } from './catalog.ts'
import { examples, stopRun } from './engine.ts'
import { append, defaults, dispatchJob, isActive, resumeJob } from './session.ts'
import type { Data } from './session.ts'
export { inputsFor, maxRuns, profile, revisions, versions } from './session.ts'
import type { Run } from './engine.ts'

const key = 'jihaoba.dev.v1'
function initial(): Data {
  return { ...defaults(), dark: document.documentElement.dataset.theme === 'dark' }
}

function read() {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { data: initial(), warning: '' }
    const data: Data = { ...initial(), ...JSON.parse(raw) }
    if (
      !data.models?.some((m) => m.id === data.defaultId && isRunnable(m)) ||
      !Number.isFinite(data.anchor) ||
      !Array.isArray(data.history) ||
      !data.history.every(
        (r) =>
          r.params &&
          agents.includes(r.params.agent) &&
          r.steps?.length >= 1 &&
          r.params.model &&
          r.params.prompt,
      ) ||
      !data.prompts
    )
      throw Error()
    return { data, warning: '' }
  } catch {
    return { data: initial(), warning: '无法读取调试数据。当前更改只在本页保留，请检查浏览器存储权限。' }
  }
}

function useSession() {
  const [session, setSession] = useState(read)
  const { data, warning } = session
  const [now, setTime] = useState(Date.now)
  const [notice, message] = useState('')
  const [help, showHelp] = useState(false)
  // Unsaved fields survive navigation inside /dev, without storing them on disk.
  const [drafts] = useState(() => new Map<string, { base: string; value: unknown }>())
  const samples = useMemo(() => examples(data.anchor), [data.anchor])
  const runs = useMemo(
    () => [...data.history, ...samples].sort((a, b) => b.start - a.start),
    [data.history, samples],
  )
  const visible = data.showExamples ? runs : data.history
  const running = data.history.find((r) => isActive(r, now))
  const update = useCallback((patch: Partial<Data>) => {
    setSession((prev) => ({ ...prev, data: { ...prev.data, ...patch } }))
  }, [])
  useEffect(() => {
    if (warning) return
    try {
      const json = JSON.stringify(data)
      if (localStorage.getItem(key) !== json) localStorage.setItem(key, json)
    } catch {
      setSession({
        ...session,
        warning: '浏览器存储空间不足或不可用。新记录只在本页保留，请及时导出需要的执行记录。',
      })
    }
  }, [session, data, warning])
  useEffect(() => {
    function refresh(e: StorageEvent) {
      if (e.key === key && !warning) setSession(read())
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [warning])
  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => message(''), 2800)
    return () => window.clearTimeout(t)
  }, [notice])
  useEffect(() => {
    const tick = () => setTime(Date.now())
    const timer = window.setInterval(tick, running ? 130 : data.queue.length ? 1000 : 30000)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [running, data.queue.length])
  useEffect(() => {
    if (!data.queue.length || data.queuePaused || running) return
    setSession((prev) => {
      const next = dispatchJob(prev.data, now)
      return next === prev.data ? prev : { ...prev, data: next }
    })
  }, [now, data.queue, data.queuePaused, running])
  function add(...items: Run[]) {
    setTime(Date.now())
    setSession((prev) => ({ ...prev, data: { ...prev.data, history: append(prev.data.history, ...items) } }))
  }
  function resume(id: string, single = false) {
    const time = Date.now()
    setTime(time)
    setSession((prev) => ({ ...prev, data: resumeJob(prev.data, id, time, single) }))
  }
  function stop(id: string) {
    const time = Date.now()
    setTime(time)
    setSession((prev) => ({
      ...prev,
      data: { ...prev.data, history: prev.data.history.map((r) => (r.id === id ? stopRun(r, time) : r)) },
    }))
  }
  return {
    data,
    update,
    runs,
    visible,
    now,
    add,
    stop,
    resume,
    running,
    warning,
    message,
    notice,
    help,
    showHelp,
    drafts,
  }
}
const Session = createContext<ReturnType<typeof useSession> | null>(null)
export const useDev = () => useContext(Session)!
export function Sandbox({ children }: { children: ReactNode }) {
  const session = useSession()
  return <Session.Provider value={session}>{children}</Session.Provider>
}

export function useDraft<T>(key: string, initial: T) {
  const { drafts } = useDev()
  const base = JSON.stringify(initial)
  const [value, setValue] = useState<T>(() => {
    const entry = drafts.get(key)
    return entry && entry.base === base ? (entry.value as T) : initial
  })
  useEffect(() => {
    if (JSON.stringify(value) === base) drafts.delete(key)
    else {
      drafts.set(key, { base, value })
      if (drafts.size > 100) drafts.delete(drafts.keys().next().value!)
    }
  }, [value, base, key, drafts])
  return [value, setValue] as const
}
