import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronLeft, ChevronRight, ImagePlus, Download, Maximize2, X } from 'lucide-react'
import type { Cover, Media } from './model.ts'
import { getFile, notify, download, putFile, mutate } from './store.ts'

const bots = import.meta.glob('./art/bot*.webp', { eager: true, import: 'default' }) as Record<string, string>
const photos = import.meta.glob('./art/product*.webp', { eager: true, import: 'default' }) as Record<
  string,
  string
>
export function botImage(n: number) {
  return bots['./art/bot' + n + '.webp']
}
const product = (n: number) => photos['./art/product' + n + '.webp']
export const colors = [
  ['#516EFF', '#122CB0', '#ffffff', '#FFD84B', '靛蓝'],
  ['#292734', '#090916', '#FFE3A4', '#FFFFFF', '黑金'],
  ['#FFE769', '#FFB82A', '#171C2E', '#603D07', '日光'],
  ['#F26066', '#BC123B', '#FFFDF8', '#FFEDA4', '玫瑰'],
  ['#0A6960', '#07362F', '#E6FFF4', '#F3D69C', '松石'],
  ['#D8DAFF', '#A99AF7', '#23166A', '#4633A4', '淡紫'],
  ['#FF9C49', '#E84E1B', '#171320', '#FFF9DE', '橙红'],
  ['#5489CC', '#12395F', '#FFFFFF', '#CBFCFF', '远山'],
]
const font = 'Inter,JihaoSC,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif'
let typeReady: Promise<unknown> | undefined
async function readImage(src: string) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}
const thumbMemory = new Map<string, Promise<string>>()
const imageCache = new Map<number, Promise<HTMLImageElement>>()
function object(n: number) {
  if (!imageCache.has(n)) imageCache.set(n, readImage(product(n)))
  return imageCache.get(n)!
}
function write(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  limit: number,
  sz: number,
  weight = 800,
  spacing = 0,
) {
  ctx.font = weight + ' ' + sz + 'px ' + font
  ctx.letterSpacing = spacing + 'px'
  const factor = Math.min(1, limit / ctx.measureText(text).width)
  ctx.font = weight + ' ' + sz * factor + 'px ' + font
  ctx.fillText(text, x, y)
  ctx.letterSpacing = '0px'
}
function wrap(ctx: CanvasRenderingContext2D, text: string, y: number, w: number) {
  let lines: string[] = [],
    distance = 95
  const parts = text
    .trim()
    .split(/\s*\n+\s*/)
    .filter(Boolean)
  for (let sz = 63; sz >= 24; sz -= 3) {
    ctx.font = '700 ' + sz + 'px ' + font
    lines = []
    for (const para of parts) {
      let row = ''
      for (const ch of para) {
        if (ctx.measureText(row + ch).width > w) {
          lines.push(row)
          row = ''
        }
        row += ch
      }
      if (row) lines.push(row)
    }
    distance = Math.round(1.48 * sz)
    if (lines.length * distance <= 745) break
  }
  if (lines.length * distance > 745) {
    wrap(ctx, parts.join(' '), y, w)
    return
  }
  for (const line of lines) {
    ctx.fillText(line, 85, y)
    y += distance
  }
}
export async function poster(c: Cover, slide?: string, size = 1080) {
  typeReady ??= Promise.allSettled([
    document.fonts.load('900 64px JihaoSC', '吉号吧'),
    document.fonts.load('900 64px Inter', '8888'),
  ])
  await typeReady
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = Math.round(size * 1.25)
  const ctx = canvas.getContext('2d')!
  ctx.scale(size / 1080, size / 1080)
  if (c.image && !slide) {
    const url = URL.createObjectURL(await getFile(c.image))
    try {
      const img = await readImage(url)
      const scale = Math.min(1080 / img.width, 1350 / img.height)
      const w = img.width * scale,
        h = img.height * scale
      ctx.fillStyle = colors[c.theme][0]
      ctx.fillRect(0, 0, 1080, 1350)
      ctx.drawImage(img, (1080 - w) / 2, (1350 - h) / 2, w, h)
      return canvas
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const [a, b, ink, accent] = colors[c.theme] || colors[0],
    g = ctx.createLinearGradient(210, 0, 790, 1350)
  g.addColorStop(0, a)
  g.addColorStop(1, b)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 1080, 1350)
  ctx.save()
  ctx.translate(640, 1010)
  ctx.rotate(-0.29)
  for (let j = 0; j < 7; j++) {
    ctx.beginPath()
    ctx.ellipse(0, 0, 930 - j * 69, 460 - j * 32, 0, 0, 2 * Math.PI)
    ctx.strokeStyle = ink + '24'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.restore()
  const bloom = ctx.createRadialGradient(190, 1120, 0, 190, 1120, 610)
  bloom.addColorStop(0, accent + '39')
  bloom.addColorStop(1, accent + '00')
  ctx.fillStyle = bloom
  ctx.fillRect(0, 0, 1080, 1350)
  ctx.fillStyle = ink
  write(ctx, '#  吉号吧', 70, 103, 340, 41, 700, 2)
  ctx.textAlign = 'right'
  write(ctx, c.caption || '选号手记', 1004, 102, 500, 33, 500, 3)
  ctx.textAlign = 'left'
  ctx.fillRect(72, 142, 932, 2)
  if (!slide) {
    ctx.fillStyle = ink
    write(ctx, c.line1, 61, 338, 963, 159, 900, -4)
    ctx.fillStyle = accent
    write(ctx, c.line2, 61, 505, 954, 141, 900, -3)
    const img = await object(c.art)
    const scale = Math.min(990 / img.width, 688 / img.height)
    const w = img.width * scale,
      h = img.height * scale
    ctx.save()
    ctx.translate(535, 914)
    ctx.shadowColor = '#03082155'
    ctx.shadowBlur = size * 0.042
    ctx.shadowOffsetY = size * 0.039
    ctx.drawImage(img, -w / 2, -h / 2, w, h)
    ctx.restore()
  } else {
    const [label, ...copy] = slide.split('  /  ')
    write(ctx, copy.length ? label : '✳', 72, 383, 915, 210)
    ctx.fillStyle = ink
    ctx.font = '700 63px ' + font
    wrap(ctx, (copy.length ? copy.join('  /  ') : label).slice(0, 96), 555, 907)
  }
  ctx.fillStyle = ink
  ctx.globalAlpha = 0.86
  write(ctx, 'JIHAOBA     /     NUMBER GUIDE', 75, 1300, 680, 27, 700, 4)
  ctx.textAlign = 'right'
  write(ctx, '组合示意', 1001, 1300, 250, 25, 500, 2)
  return canvas
}
async function thumb(c: Cover, slide?: string) {
  const k = JSON.stringify([c, slide])
  if (!thumbMemory.has(k)) {
    if (thumbMemory.size > 110) thumbMemory.delete(thumbMemory.keys().next().value as string)
    thumbMemory.set(
      k,
      poster(c, slide, 400).then((p) => p.toDataURL('image/webp', 0.92)),
    )
  }
  return thumbMemory.get(k)!
}
export function Thumbnail({
  cover,
  slide,
  className = '',
}: {
  cover: Cover
  slide?: string
  className?: string
}) {
  const [url, set] = useState('')
  const fingerprint = JSON.stringify(cover)
  useEffect(() => {
    let ok = true
    thumb(cover, slide)
      .then((u) => {
        if (ok) set(u)
      })
      .catch(() => {
        if (ok) set('')
      })
    return () => {
      ok = false
    }
  }, [fingerprint, slide])
  return (
    <span className={'cover ' + className} style={{ backgroundColor: colors[cover.theme]?.[0] }}>
      {url && <img src={url} alt={slide || cover.line1 + ' ' + cover.line2} />}
    </span>
  )
}
async function full(m: Media, slide?: string) {
  const canvas = await poster(m.cover, slide)
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error('图片导出失败'))), 'image/png'),
  )
}
export async function downloadImage(m: Media, slide?: string) {
  try {
    if (m.cover.image && !slide) {
      const f = await getFile(m.cover.image)
      download(f, m.title + '.' + (f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg'))
    } else download(await full(m, slide), m.title + (slide ? '-' + slide.slice(0, 2) : '-封面') + '.png')
    notify('已导出图片')
  } catch {
    notify('图片生成失败，请重试', true)
  }
}
export async function downloadSet(m: Media) {
  try {
    const { zipSync, strToU8 } = await import('fflate')
    const files: Record<string, Uint8Array> = { '发布文案.txt': strToU8(m.title + '\n\n' + m.body) }
    if (m.video) {
      files['脚本与分镜.txt'] = strToU8(m.body)
      files['发布文案.txt'] = strToU8(m.video.caption)
      if (m.video.file) {
        const clip = await getFile(m.video.file)
        files[
          '成片.' + (clip.type === 'video/quicktime' ? 'mov' : clip.type === 'video/webm' ? 'webm' : 'mp4')
        ] = new Uint8Array(await clip.arrayBuffer())
      } else if (m.video.sample)
        files['样片导出说明.txt'] = strToU8(
          '素材包包含封面、脚本和发布文案。请在工作台视频预览区单独导出 12 秒无声模板样片。',
        )
    }
    if (m.cover.image) {
      const f = await getFile(m.cover.image)
      files['01-原图.' + (f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg')] =
        new Uint8Array(await f.arrayBuffer())
    } else files['01-封面.png'] = new Uint8Array(await (await full(m)).arrayBuffer())
    if (m.format === '图文笔记' || m.format === '商品图文') {
      for (const [i, line] of m.slides.entries())
        files[String(i + 2).padStart(2, '0') + '-配图.png'] = new Uint8Array(
          await (await full(m, line)).arrayBuffer(),
        )
    }
    download(
      new Blob([new Uint8Array(zipSync(files, { level: 1 }))], { type: 'application/zip' }),
      m.title + '-素材包.zip',
    )
    notify('已导出素材包')
  } catch {
    notify('素材包生成失败，请重新尝试', true)
  }
}
export function FullPicture({
  m,
  slides,
  index,
  move,
  dismiss,
  allowDownload,
}: {
  m: Media
  slides: string[]
  index: number
  move: (i: number) => void
  dismiss: () => void
  allowDownload: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [src, show] = useState('')
  useEffect(() => {
    const node = dialog.current!
    const overflow = document.body.style.overflow
    node.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      node.close()
      document.body.style.overflow = overflow
    }
  }, [])
  const slide = slides[index]
  useEffect(() => {
    let active = true,
      url = ''
    show('')
    const render = async () => {
      const image = m.cover.image && !slide ? await getFile(m.cover.image) : await full(m, slide)
      if (!active) return
      url = URL.createObjectURL(image)
      show(url)
    }
    render().catch(() => {
      if (active) {
        dismiss()
        notify('暂时无法加载原图', true)
      }
    })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [slide, m.cover])
  const next = (step: number) => move((index + step + slides.length) % slides.length)
  return createPortal(
    <dialog
      className="large-picture"
      ref={dialog}
      aria-label="素材大图"
      onCancel={(e) => {
        e.preventDefault()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          next(-1)
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault()
          next(1)
        }
      }}
    >
      <div className="large-stage">
        <div className="large-head">
          <span>
            {index ? '配图 ' + index : '封面'}　{index + 1} / {slides.length}
          </span>
          <button className="iconbtn" aria-label="关闭大图" onClick={dismiss}>
            <X />
          </button>
        </div>
        <div
          className="large-photo"
          onClick={(e) => {
            if (e.target === e.currentTarget) dismiss()
          }}
        >
          {src ? <img src={src} alt={slide || m.title} /> : <div className="loadbar" />}
        </div>
        <div className="large-foot">
          {slides.length > 1 && (
            <button className="btn" aria-label="大图上一张" onClick={() => next(-1)}>
              <ChevronLeft />
              上一张
            </button>
          )}
          {allowDownload && (
            <button className="btn primary" onClick={() => downloadImage(m, slide)}>
              <Download />
              下载
            </button>
          )}
          {slides.length > 1 && (
            <button className="btn" aria-label="大图下一张" onClick={() => next(1)}>
              下一张
              <ChevronRight />
            </button>
          )}
        </div>
      </div>
    </dialog>,
    document.body,
  )
}
export function Preview({ m, allowDownload = false }: { m: Media; allowDownload?: boolean }) {
  const [idx, setIdx] = useState(0)
  const [enlarged, enlarge] = useState(false)
  const slides = ['', ...(['图文笔记', '商品图文'].includes(m.format) ? m.slides : [])]
  const i = Math.min(slides.length - 1, idx)
  return (
    <div className="poster-preview">
      <button
        type="button"
        className="expand-poster"
        onClick={() => enlarge(true)}
        aria-label="查看大图"
        title="查看大图"
      >
        <Thumbnail cover={m.cover} slide={slides[i]} />
        <span className="expand-symbol">
          <Maximize2 />
        </span>
      </button>
      {enlarged && (
        <FullPicture
          m={m}
          slides={slides}
          index={i}
          move={setIdx}
          dismiss={() => enlarge(false)}
          allowDownload={allowDownload}
        />
      )}
      {slides.length > 1 && (
        <div className="poster-controls">
          <button
            className="iconbtn"
            aria-label="上一张"
            onClick={() => setIdx((i - 1 + slides.length) % slides.length)}
          >
            <ChevronLeft />
          </button>
          <span>
            {i + 1} / {slides.length}
          </span>
          <button className="iconbtn" aria-label="下一张" onClick={() => setIdx((i + 1) % slides.length)}>
            <ChevronRight />
          </button>
        </div>
      )}
      {allowDownload && (
        <button className="inline-action" onClick={() => downloadImage(m, slides[i])}>
          <Download />
          下载{slides[i] ? '配图' : '封面'}
        </button>
      )}
    </div>
  )
}
export function CoverEdit({ m, update }: { m: Media; update: (c: Cover) => void }) {
  const c = m.cover
  function change(p: Partial<Cover>) {
    update({ ...c, ...p })
  }
  return (
    <div className="stack">
      <label className="field">
        封面主标题
        <input
          value={c.line1}
          maxLength={10}
          onChange={(e) => change({ line1: e.target.value, image: undefined })}
        />
      </label>
      <label className="field">
        封面副标题
        <input
          value={c.line2}
          maxLength={11}
          onChange={(e) => change({ line2: e.target.value, image: undefined })}
        />
      </label>
      <div className="field">
        封面配色
        <div className="swatches">
          {colors.map(([a, b, , , n], i) => (
            <button
              key={n}
              title={n}
              aria-label={n}
              aria-pressed={c.theme === i && !c.image}
              style={{ background: 'linear-gradient(130deg,' + a + ',' + b + ')' }}
              onClick={() => change({ theme: i, image: undefined })}
            />
          ))}
        </div>
      </div>
      <div className="field">
        产品配图
        <div className="product-pick">
          {Array.from({ length: m.sector === 'mobile' ? 8 : 6 }, (_, i) =>
            m.sector === 'mobile' ? i : i + 8,
          ).map((n) => (
            <button
              key={n}
              onClick={() => change({ art: n, image: undefined })}
              aria-pressed={c.art === n && !c.image}
              aria-label={'插图 ' + (n + 1)}
            >
              <img src={product(n)} alt="" />
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className="btn file-label">
          <ImagePlus />
          {c.image ? '替换原图' : '上传整张封面'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (!file) return
              if (
                file.size > 8 * 1024 * 1024 ||
                !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
              )
                return notify('请选择 8 MB 以内的 JPG、PNG 或 WebP 图片', true)
              try {
                const bm = await createImageBitmap(file)
                bm.close()
              } catch {
                return notify('图片无法读取', true)
              }
              const a = putFile(file)
              if (await mutate(() => {}, '已导入图片', a.files)) change({ image: a.id })
            }}
          />
        </label>{' '}
        {c.image && (
          <button className="text-btn" onClick={() => change({ image: undefined })}>
            恢复模板
          </button>
        )}
      </div>
      <span className="hint">上传完整封面后将按原图导出。切换配色或配图可恢复模板。</span>
    </div>
  )
}
