import type { Media } from './model.ts'
import { sections } from './script.ts'

export function CopyView({ m }: { m: Media }) {
  const parts = sections(m)
  if (!parts.length) return <div className="formatted">{m.body}</div>
  return (
    <div className="formatted script-copy">
      {parts.map(({ label, text }, i) => {
        const tags = label.split(/\s*·\s*/)
        const time = tags.find((v) => /\d+\s*(秒|分钟)/.test(v))
        return (
          <section key={i} className="script-part">
            <div>
              <span className="script-number">{String(i + 1).padStart(2, '0')}</span>
              <strong>
                {tags.filter((t) => t !== time && !/^镜头\s*\d+$/.test(t)).join(' · ') || label}
              </strong>
              {time && <span className="script-time">{time}</span>}
            </div>
            <p>{text}</p>
          </section>
        )
      })}
    </div>
  )
}
