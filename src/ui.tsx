import { useEffect, useRef, useState, type ReactNode, type ComponentType } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ChevronRight,
  Search,
  ChevronLeft,
  X,
  Inbox,
  Check,
  Copy,
  ArrowUpRight,
  CalendarDays,
  CalendarClock,
  ChevronDown,
  Smartphone,
  CarFront,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import { platformForBot, day, platforms, steps, stamp, agents, isLive, sectors } from './model.ts'
import type { Media, Member, Task, Platform, Stage, Entry } from './model.ts'
import { close, useApp, openPanel, copy } from './store.ts'
import { openItem } from './links.ts'
import { botImage, Thumbnail } from './posters.tsx'
import personImg from './art/person.webp'
import linImg from './art/staff0.webp'
import zhouImg from './art/staff1.webp'
import xiaImg from './art/staff2.webp'
import chenImg from './art/staff3.webp'
import logo from './logo.svg?inline'
export type Icon = ComponentType<{ size?: number; className?: string; strokeWidth?: number }>
export function Brand() {
  return (
    <div className="brand">
      <img src={logo} alt="" />
      吉号吧<span>AI</span>
    </div>
  )
}
const portraits: Record<string, string> = { lin: linImg, zhou: zhouImg, xia: xiaImg, sales0: chenImg }
export function Profile({ member, admin = false }: { member?: Member; admin?: boolean }) {
  const src = admin ? personImg : member && portraits[member.id]
  return src ? (
    <span className={'avatar ' + (admin ? 'admin' : '')}>
      <img src={src} alt="" />
    </span>
  ) : (
    <span className={'avatar initials ' + (member?.role === '合作主播' ? 'pink' : 'blue')}>
      {member?.name.slice(-2)}
    </span>
  )
}
export function BotFace({ n }: { n: number }) {
  const p = platformForBot(n)
  if (p)
    return (
      <span className="botface channel-face">
        <PlatformIcon p={p} />
      </span>
    )
  return (
    <span className={'botface ' + agents[n].color}>
      <img src={botImage(n)} alt="" />
    </span>
  )
}
export function PlatformIcon({ p }: { p: Platform }) {
  return (
    <span className={'platform i' + platforms.indexOf(p)} aria-hidden="true">
      {p === '朋友圈' ? (
        <svg viewBox="0 0 34 34">
          <circle cx="17" cy="17" r="12" fill="#13af73" />
          <path stroke="white" strokeWidth="3" d="M6 17h22M17 6v22M9 9l16 16M9 25L25 9" />
        </svg>
      ) : p === '小红书' ? (
        <svg viewBox="0 0 34 34">
          <text
            x="17"
            y="21"
            fill="white"
            fontWeight="950"
            fontSize="10.6"
            textAnchor="middle"
            letterSpacing="-.5"
          >
            小红书
          </text>
        </svg>
      ) : p === '闲鱼' ? (
        <svg viewBox="0 0 34 34">
          <text
            x="17"
            y="22"
            fill="#151515"
            fontWeight="950"
            fontSize="14"
            textAnchor="middle"
            transform="rotate(-8 17 17)"
          >
            闲鱼
          </text>
        </svg>
      ) : p === '视频号' ? (
        <svg viewBox="0 0 32 32">
          <path
            d="M9 11a6 6 0 0 0 0 12c5 0 9-14 14-14a6 6 0 0 1 0 12c-5 0-9-10-14-10Z"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 32 32">
          {['#12f4e8', '#fc285b', 'white'].map((color, i) => (
            <path
              key={color}
              transform={'translate(' + [-1.3, 1.2, 0][i] + ' ' + [-1, 1.1, 0][i] + ')'}
              fill={color}
              d="M16 5h4c.2 3.5 2.7 6.1 6 6.1V15a11 11 0 0 1-6-2v8a7 7 0 1 1-7.5-7v4A3 3 0 1 0 16 21Z"
            />
          ))}
        </svg>
      )}
    </span>
  )
}
export function PlatformTag({ p }: { p: Platform }) {
  return (
    <span className="platform-tag">
      <PlatformIcon p={p} />
      {p}
    </span>
  )
}
export function StateTag({ state, live = false }: { state: Stage; live?: boolean }) {
  return <span className={'tag ' + state}>{live && state === 'published' ? '已使用' : steps[state]}</span>
}
export function SectionTitle({
  title,
  children,
  detail,
}: {
  title: ReactNode
  children?: ReactNode
  detail?: ReactNode
}) {
  return (
    <div className="section-title">
      <div className="title-group">
        <h2>{title}</h2>
        {detail}
      </div>
      {children}
    </div>
  )
}
export function PageTitle({
  title,
  meta,
  children,
}: {
  title: string
  meta?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="page-heading">
      <div className="head-title">
        <h1>{title}</h1>
        {meta && <div className="heading-info">{meta}</div>}
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}
export function More({
  to,
  text = '查看全部',
  onClick,
}: {
  to?: string
  text?: string
  onClick?: () => void
}) {
  const nav = useNavigate()
  return (
    <button className="more" onClick={onClick || (() => to && nav(to))}>
      {text}
      <ChevronRight />
    </button>
  )
}
export function Dates({ text }: { text: string }) {
  return (
    <span className="date">
      <CalendarDays />
      {text}
    </span>
  )
}
export function Empty({
  title = '暂无相关记录',
  sub,
  children,
}: {
  title?: string
  sub?: string
  children?: ReactNode
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Inbox />
      </div>
      <strong>{title}</strong>
      {sub && <span>{sub}</span>}
      {children}
    </div>
  )
}
export function MediaMeta({ m, time }: { m: Media; time?: string }) {
  return (
    <div className="meta">
      <PlatformTag p={m.platform} />
      <i />
      {m.video?.sample ? '模板样片' : m.video?.file ? '视频成片' : m.format}
      {time && (
        <>
          <i />
          <span>{time}</span>
        </>
      )}
    </div>
  )
}
export function MediaLine({
  m,
  action = '查看',
  onClick,
  info,
  children,
}: {
  m: Media
  action?: string
  info?: ReactNode
  onClick?: () => void
  children?: ReactNode
}) {
  const open = onClick || (() => openPanel({ kind: 'media', id: m.id }))
  return (
    <div className="media-line">
      <button className="media-title" onClick={open} title={m.title}>
        <Thumbnail cover={m.cover} />
        <div className="media-caption">
          <strong>{m.title}</strong>
          <MediaMeta m={m} />
        </div>
      </button>
      {info && <div className="media-info">{info}</div>}
      {children || (
        <button className="btn small" onClick={open}>
          {action}
        </button>
      )}
    </div>
  )
}
export function Deadline({ task, live }: { task: Task; live?: boolean }) {
  const done = task.status === 'published',
    at = task.published || task.due
  return (
    <span className={'deadline ' + (!done && at < Date.now() ? 'overdue' : '')}>
      <CalendarClock />
      {!done && at < Date.now() ? '已逾期 · ' : ''}
      {stamp(at)}
      {done ? (live ? ' 使用' : ' 发布') : ' 截止'}
    </span>
  )
}
export function TaskTile({ m, t }: { m: Media; t: Task }) {
  const live = isLive(m)
  function view() {
    if (!live) return openItem(m.id, true)
    openPanel({ kind: 'task', id: t.id })
  }
  return (
    <section className="panel task-card">
      <button className="task-open" onClick={view}>
        <Thumbnail cover={m.cover} />
        <div className="task-title">
          <div className="between">
            <PlatformTag p={m.platform} />
            {t.issue ? (
              <span className="tag revise">待处理异常</span>
            ) : (
              <StateTag state={t.status} live={live} />
            )}
          </div>
          <h3>{m.title}</h3>
          <span className="subtle">
            {t.accountName} · {m.format}
          </span>
        </div>
      </button>
      <div className="between task-action">
        {t.status === 'published' ? (
          t.feedback ? (
            <span className="subtle">
              咨询 {t.feedback.total} 条 · 有效 {t.feedback.valid} 条
            </span>
          ) : (
            <span className="tag review">待反馈</span>
          )
        ) : (
          <Deadline task={t} />
        )}
        <button
          className={'btn small ' + (t.status === 'published' && t.feedback ? '' : 'primary')}
          onClick={view}
        >
          {t.status === 'open'
            ? '预览并领取'
            : t.status === 'published'
              ? t.feedback
                ? '查看详情'
                : '回填反馈'
              : '继续处理'}
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
export function SearchBox({
  value,
  onChange,
  placeholder = '搜索内容',
  autoFocus = false,
}: {
  value: string
  onChange: (q: string) => void
  placeholder?: string
  autoFocus?: boolean
}) {
  return (
    <label className="find">
      <Search />
      <input
        aria-label={placeholder}
        autoFocus={autoFocus}
        type="search"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  )
}
export function Select({
  value,
  onChange,
  options,
  label,
  disabled,
}: {
  value: string
  onChange: (q: string) => void
  options: (string | [string, string])[]
  label: string
  disabled?: boolean
}) {
  return (
    <span className="select">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {options.map((o) =>
          typeof o === 'string' ? (
            <option key={o} value={o}>
              {o}
            </option>
          ) : (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ),
        )}
      </select>
      <ChevronDown />
    </span>
  )
}
export function ChannelSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select label="筛选平台" value={value} onChange={onChange} options={[['', '全部平台'], ...platforms]} />
  )
}
export function Tabs({
  values,
  value,
  onChange,
  compact = false,
}: {
  values: [string, ReactNode][]
  value: string
  onChange: (key: string) => void
  compact?: boolean
}) {
  return (
    <div className={'tabs ' + (compact ? 'compact' : '')}>
      {values.map(([key, label]) => (
        <button key={key} aria-pressed={value === key} onClick={() => onChange(key)}>
          {label}
        </button>
      ))}
    </div>
  )
}
export function useFilters() {
  const [params, set] = useSearchParams()
  return {
    get: (key: string, fallback = '') => params.get(key) || fallback,
    set: (key: string, v: string) =>
      set(
        (p) => {
          if (key !== 'pg') p.delete('pg')
          if (v) p.set(key, v)
          else p.delete(key)
          return p
        },
        { replace: true },
      ),
    reset: () => set({}, { replace: true }),
  }
}
export function usePage<T>(rows: T[], per = 12) {
  const { get, set } = useFilters()
  const pages = Math.ceil(rows.length / per),
    page = Math.min(pages || 1, Math.max(1, parseInt(get('pg')) || 1))
  function change(p: number) {
    set('pg', String(p))
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  return {
    slice: rows.slice((page - 1) * per, page * per),
    pager:
      pages > 1 ? (
        <div className="pager">
          <span>共 {rows.length} 条</span>
          <button
            className="iconbtn"
            aria-label="上一页"
            disabled={page === 1}
            onClick={() => change(page - 1)}
          >
            <ChevronLeft />
          </button>
          <span>
            {page} / {pages}
          </span>
          <button
            className="iconbtn"
            aria-label="下一页"
            disabled={page === pages}
            onClick={() => change(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      ) : null,
  }
}
export function Timeline({ entries }: { entries: Entry[] }) {
  return (
    <ol className="history">
      {entries
        .slice()
        .sort((a, b) => b.at - a.at)
        .map((l, i) => (
          <li key={i}>
            <div className="between">
              <strong>{l.what}</strong>
              <time>{stamp(l.at)}</time>
            </div>
            <span className="subtle">
              {l.by}
              {l.detail ? ' · ' + l.detail : ''}
            </span>
          </li>
        ))}
    </ol>
  )
}
export function CopyButton({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <button className="btn" onClick={() => void copy(text)}>
      <Copy />
      {children || '复制正文'}
    </button>
  )
}
export function LinkOut({ url, children }: { url: string; children: ReactNode }) {
  return /^https?:\/\//i.test(url) ? (
    <a href={url} target="_blank" rel="noreferrer" className="inline-action">
      {children}
      <ArrowUpRight />
    </a>
  ) : (
    <span className="subtle">{children}</span>
  )
}
export function Modal({
  title,
  children,
  footer,
  large = false,
  small = false,
  onClose = close,
  side = false,
}: {
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  large?: boolean
  side?: boolean
  small?: boolean
  onClose?: () => void
}) {
  const ref = useRef<HTMLElement>(null),
    fn = useRef(onClose)
  fn.current = onClose
  useEffect(() => {
    const prev = document.activeElement as HTMLElement
    const root = ref.current!
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const first =
      root.querySelector<HTMLElement>('input[autofocus]') ?? root.querySelector<HTMLElement>('button')
    if (!root.contains(prev)) first?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        fn.current()
      }
      if (e.key === 'Tab') {
        const items = [
          ...root.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea,a[href]',
          ),
        ].filter((el) => el.offsetWidth)
        if (e.shiftKey && items[0] === document.activeElement) {
          e.preventDefault()
          items.at(-1)?.focus()
        } else if (!e.shiftKey && items.at(-1) === document.activeElement) {
          e.preventDefault()
          items[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = old
      prev?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <div
      className={'backdrop ' + (side ? 'as-side' : '')}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <section
        className={'dialog ' + (large ? 'large ' : small ? 'small ' : '') + (side ? 'drawer' : '')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={ref}
      >
        <div className="dialog-head">
          <h2 id="dialog-title">{title}</h2>
          <button className="iconbtn" aria-label="关闭" onClick={onClose}>
            <X />
          </button>
        </div>
        <div className="dialog-body">{children}</div>
        {footer && <div className="dialog-footer">{footer}</div>}
      </section>
    </div>
  )
}
export function SectorSelect() {
  const sector = useApp((s) => s.sector),
    swap = useApp((s) => s.swap)
  const [up, setUp] = useState(false)
  const nav = useNavigate(),
    loc = useLocation()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const click = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setUp(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUp(false)
    }
    window.addEventListener('pointerdown', click)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pointerdown', click)
      window.removeEventListener('keydown', key)
    }
  }, [])
  return (
    <div className="sector" ref={ref}>
      <button
        aria-label={'切换业务，当前' + sectors[sector]}
        aria-expanded={up}
        className="sector-btn"
        onClick={() => setUp(!up)}
      >
        {sector === 'mobile' ? <Smartphone /> : <CarFront />}
        <span>{sectors[sector]}</span>
        <ChevronDown />
      </button>
      {up && (
        <div className="mini-pop">
          {(['mobile', 'plate'] as const).map((k) => (
            <button
              key={k}
              onClick={() => {
                setUp(false)
                if (k !== sector) {
                  swap(k)
                  nav(loc.pathname)
                  window.dispatchEvent(new CustomEvent('jhb-sector'))
                }
              }}
            >
              {k === 'mobile' ? <Smartphone /> : <CarFront />}
              {sectors[k]}
              {k === sector && <Check />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
export function Toast() {
  const x = useApp((s) => s.toast)
  return (
    x && (
      <div className={'toast ' + (x.error ? 'error' : '')} role={x.error ? 'alert' : 'status'}>
        {x.error ? <AlertCircle /> : <CheckCircle2 />}
        {x.text}
      </div>
    )
  )
}
export function thisWeek(n: number) {
  return n >= day(Date.now(), -6)
}
