import { useEffect, useId, useRef } from 'react'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { ChevronDown, Copy, FolderSearch, LoaderCircle, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useDev } from './state.tsx'
import { agents } from './catalog.ts'
import type { Agent } from './catalog.ts'
import type { Status } from './engine.ts'
import market from '../art/bot5.webp'
import planning from '../art/bot2.webp'

export const integer = (n: number) => n.toLocaleString('en-US')
export const amount = (n: number, places = 4) =>
  '¥' + (n > 0 && n < 10 ** -places ? n.toFixed(6) : n.toFixed(places))
export const seconds = (n: number) => (n / 1000).toFixed(2) + 's'
const pad = (n: number) => String(n).padStart(2, '0')
export const monthDay = (d: Date) => pad(d.getMonth() + 1) + '/' + pad(d.getDate())
export function stamp(t: number, date = true) {
  const d = new Date(t)
  return (
    (date ? monthDay(d) + ' ' : '') +
    pad(d.getHours()) +
    ':' +
    pad(d.getMinutes()) +
    ':' +
    pad(d.getSeconds())
  )
}
export const debugUrl = (agent: Agent) => '/dev/debug?agent=' + encodeURIComponent(agent)
export const logUrl = (agent: Agent) => '/dev/logs?agent=' + encodeURIComponent(agent)
export const runUrl = (id: string) => '/dev/logs/' + encodeURIComponent(id)
export function Face({ agent }: { agent: Agent }) {
  return (
    <span className={'dv-face dv-f' + agents.indexOf(agent)} aria-hidden="true">
      {agent === '市场情报' || agent === '营销策划' ? (
        <img src={agent === '市场情报' ? market : planning} alt="" />
      ) : agent === '抖音' ? (
        <svg viewBox="0 0 32 32">
          {['#12f4e8', '#fc285b', '#fff'].map((color, i) => (
            <path
              key={color}
              fill={color}
              transform={'translate(' + [-1.3, 1.2, 0][i] + ' ' + [-1, 1.1, 0][i] + ')'}
              d="M16 5h4c.2 3.5 2.7 6.1 6 6.1V15a11 11 0 0 1-6-2v8a7 7 0 1 1-7.5-7v4A3 3 0 1 0 16 21Z"
            />
          ))}
        </svg>
      ) : agent === '视频号' ? (
        <svg viewBox="0 0 32 32">
          <path
            d="M9 11a6 6 0 0 0 0 12c5 0 9-14 14-14a6 6 0 0 1 0 12c-5 0-9-10-14-10Z"
            fill="none"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 34 34">
          <text
            x="17"
            y={agent === '小红书' ? 21 : 22}
            fontSize={agent === '小红书' ? 10.7 : 14}
            fill={agent === '小红书' ? 'white' : '#181817'}
            fontWeight="900"
            textAnchor="middle"
            letterSpacing="-.55"
          >
            {agent}
          </text>
        </svg>
      )}
    </span>
  )
}
export function Heading({
  title,
  children,
  extra,
}: {
  title: string
  children?: ReactNode
  extra?: ReactNode
}) {
  return (
    <div className="dv-heading">
      <div className="dv-line">
        <h1>{title}</h1>
        {extra}
      </div>
      <div className="dv-actions">{children}</div>
    </div>
  )
}
export function Select({ icon, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { icon?: ReactNode }) {
  return (
    <span className={'dv-select' + (icon ? ' dv-with-icon' : '')}>
      {icon}
      <select {...rest} />
      <ChevronDown aria-hidden="true" />
    </span>
  )
}
export function StatusTag({ status }: { status: Status }) {
  return (
    <span className="dv-status" data-status={status}>
      {status === '运行中' ? <LoaderCircle className="dv-spin" /> : <i />}
      {status}
    </span>
  )
}
export function Samples() {
  const { data, update } = useDev()
  return (
    <label className="dv-samples">
      <input
        type="checkbox"
        checked={data.showExamples}
        onChange={(e) => update({ showExamples: e.target.checked })}
      />
      包含示例数据
    </label>
  )
}
export function Dialog({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      className={'dv-dialog' + (wide ? ' dv-wide' : '')}
      aria-labelledby={id}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="dv-icon" onClick={close} aria-label="关闭">
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Empty({
  title = '暂无执行记录',
  text = '开始一次调试，执行记录会出现在这里。',
  children,
}: {
  title?: string
  text?: string
  children?: ReactNode
}) {
  return (
    <div className="dv-empty">
      <FolderSearch />
      <strong>{title}</strong>
      <p>{text}</p>
      {children ?? (
        <Link className="dv-link" to="/dev/debug">
          前往调试台
        </Link>
      )}
    </div>
  )
}
export function CopyValue({ value, label = '复制' }: { value: string; label?: string }) {
  const { message } = useDev()
  return (
    <button
      className="dv-text"
      type="button"
      aria-label={label}
      title={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          message('已复制到剪贴板')
        } catch {
          message('无法访问剪贴板，请选中文本复制。')
        }
      }}
    >
      <Copy />
      {label}
    </button>
  )
}
export function downloadJSON(value: unknown, id: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = id + '.json'
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
