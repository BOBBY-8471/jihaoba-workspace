import { useState } from 'react'
import { Download, Maximize2, Play, CheckCircle2 } from 'lucide-react'
import { hasClip, countSlides, needsClip } from './model.ts'
import type { Media } from './model.ts'
import { Thumbnail, FullPicture, downloadSet, downloadImage } from './posters.tsx'
import { CopyButton } from './ui.tsx'
import { ClipPlayer } from './clips.tsx'
import { CopyView } from './copyview.tsx'
export function Showcase({ m, allow, onRead }: { m: Media; allow: boolean; onRead: () => void }) {
  const [index, pick] = useState(-1),
    [busy, wait] = useState(false)
  const slides = ['', ...m.slides].slice(0, countSlides(m))
  const caption = m.video?.caption || m.body
  const parts = caption.trim().split('\n')
  const tags = parts.at(-1)?.trim().startsWith('#') ? parts.pop()!.trim() : ''
  const copy = (parts[0] === m.title ? parts.slice(1) : parts).join('\n').trim()
  const video = !!m.video
  const bundle = (
    <button
      className="btn small"
      disabled={busy}
      onClick={async () => {
        wait(true)
        try {
          await downloadSet(m)
        } finally {
          wait(false)
        }
      }}
    >
      <Download />
      {busy ? '正在打包…' : '下载素材包'}
    </button>
  )
  return (
    <div className={'product-display ' + (video ? 'player-layout' : '')}>
      {!video && slides.length > 0 && (
        <div>
          <div className="between product-section">
            <h2>
              图片素材 <small>{slides.length} / 10 张</small>
            </h2>
            {allow && bundle}
          </div>
          <div className="product-images">
            {slides.map((slide, n) => (
              <div className="product-shot" key={n}>
                <button className="product-zoom" onClick={() => pick(n)} aria-label={'查看大图 ' + (n + 1)}>
                  <Thumbnail cover={m.cover} slide={slide} />
                  <span>
                    <Maximize2 />
                  </span>
                </button>
                <div className="between">
                  <span>{n ? '配图 ' + n : '封面'}</span>
                  {allow && (
                    <button
                      className="iconbtn"
                      aria-label={'下载图片 ' + (n + 1)}
                      onClick={() => downloadImage(m, slide)}
                    >
                      <Download />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {index >= 0 && (
            <FullPicture
              m={m}
              slides={slides}
              index={Math.min(index, slides.length - 1)}
              move={pick}
              dismiss={() => pick(-1)}
              allowDownload={allow}
            />
          )}
        </div>
      )}
      {video &&
        (hasClip(m) ? (
          <div className="product-player">
            <ClipPlayer m={m} allow={allow} />
          </div>
        ) : (
          <div className="product-script">
            <div className="between">
              <h2>拍摄脚本</h2>
              <span className="tag review">待拍摄</span>
            </div>
            <CopyView m={m} />
          </div>
        ))}
      <div className="product-copy">
        <div className="between product-section">
          <h2>发布内容</h2>
          {allow && (
            <div className="actions">
              {(video || !slides.length) && bundle}
              <CopyButton text={m.video?.caption || [m.title, m.body].join('\n\n')}>合并复制</CopyButton>
            </div>
          )}
        </div>
        {[
          ['标题', m.title],
          ['正文', copy],
          ['话题', tags],
        ].map(([label, value]) =>
          value ? (
            <div className="product-text" key={label}>
              <div className="between">
                <strong>{label}</strong>
                {allow && <CopyButton text={value}>复制{label}</CopyButton>}
              </div>
              <p className={label === '话题' ? 'product-tags' : ''}>{value}</p>
            </div>
          ) : null,
        )}
        {video && !needsClip(m) && (
          <details className="source-expand">
            <summary>脚本与分镜</summary>
            <CopyView m={m} />
          </details>
        )}
        {video && allow && (
          <button className="text-btn" onClick={onRead}>
            <Play />
            大字提词
          </button>
        )}
        {m.adaptation && (
          <div className="adapted">
            <CheckCircle2 />
            {m.platform}适配 · {video ? m.adaptation.video : m.adaptation.image}
          </div>
        )}
      </div>
    </div>
  )
}
