import { useEffect, useRef, useState } from 'react'
import { Download, Pause, Play, RotateCcw } from 'lucide-react'
import type { Media } from './model.ts'
import { getFile, notify, download } from './store.ts'
import { poster } from './posters.tsx'

export async function clipInfo(file: File) {
  if (file.size > 80 * 1024 ** 2 || !['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type))
    throw Error('请选择 80 MB 以内的 MP4、WebM 或 MOV 视频')
  const url = URL.createObjectURL(file),
    v = document.createElement('video')
  try {
    return await new Promise<number>((resolve, reject) => {
      const fail = () => {
        clearTimeout(timer)
        reject(Error('无法读取视频，请使用本浏览器可以播放的成片'))
      }
      const timer = window.setTimeout(fail, 10000)
      v.preload = 'metadata'
      v.muted = true
      v.onloadedmetadata = () => {
        if (!Number.isFinite(v.duration)) {
          v.currentTime = 1e8
          return
        }
        if (!v.videoWidth || v.duration <= 0) return fail()
        clearTimeout(timer)
        resolve(v.duration)
      }
      v.ondurationchange = () => {
        if (Number.isFinite(v.duration) && v.duration > 0 && v.videoWidth) {
          clearTimeout(timer)
          resolve(v.duration)
        }
      }
      v.onerror = fail
      v.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}
export function ClipPlayer({ m, allow }: { m: Media; allow: boolean }) {
  const [url, assign] = useState('')
  const id = m.video?.file
  useEffect(() => {
    if (!id) return
    let running = true,
      link = ''
    getFile(id)
      .then((f) => {
        if (!running) return
        link = URL.createObjectURL(f)
        assign(link)
      })
      .catch(() => notify('未能读取成片', true))
    return () => {
      running = false
      if (link) URL.revokeObjectURL(link)
    }
  }, [id])
  if (!id) return <TemplateClip m={m} allow={allow} />
  return (
    <div className="movie-player">
      <video controls playsInline src={url || undefined} aria-label="视频成片" />
      {allow && (
        <button
          className="text-btn"
          onClick={async () => download(await getFile(id), m.video?.filename || m.title + '.mp4')}
        >
          <Download />
          保存成片
        </button>
      )}
    </div>
  )
}
// The offline sample is an actual locally rendered silent slide reel, never a cloud model response.
function TemplateClip({ m, allow }: { m: Media; allow: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null),
    frames = useRef<HTMLCanvasElement[]>([])
  const [ready, loaded] = useState(false),
    [playing, toggle] = useState(false),
    [pos, seek] = useState(0)
  const [saving, busy] = useState(false),
    capture = useRef<MediaRecorder | null>(null)
  const stamp = JSON.stringify([m.cover, m.slides])
  useEffect(() => {
    let ok = true
    Promise.all([undefined, ...m.slides.slice(0, 3)].map((v) => poster(m.cover, v, 640)))
      .then((images) => {
        if (!ok) return
        frames.current = images
        loaded(true)
        paint(0)
      })
      .catch(() => notify('样片画面未能加载', true))
    return () => {
      ok = false
      if (capture.current?.state === 'recording') {
        capture.current.onstop = null
        capture.current.stop()
        capture.current.stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [stamp])
  function paint(t: number) {
    if (!canvas.current || !frames.current.length) return
    const c = canvas.current,
      ctx = c.getContext('2d')!
    const n = Math.min(3, Math.floor(t / 3)),
      f = frames.current[n] || frames.current[0]
    ctx.fillStyle = '#101521'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.drawImage(f, 0, 144, c.width, 800)
    ctx.fillStyle = '#fff'
    ctx.font = '600 25px "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    ctx.fillText(m.sector === 'mobile' ? '吉号吧  /  手机靓号' : '吉号吧  /  车牌选号', 38, 92)
    ctx.textAlign = 'right'
    ctx.fillText('0' + (n + 1) + '  /  04', 600, 92)
    ctx.textAlign = 'left'
    ctx.font = '22px "Microsoft YaHei", sans-serif'
    ctx.fillText('模板样片 · 仅供预览', 38, 1030)
    ctx.fillStyle = '#444a55'
    ctx.fillRect(38, 1072, 564, 6)
    ctx.fillStyle = '#aaafff'
    ctx.fillRect(38, 1072, (564 * t) / 12, 6)
  }
  const offset = useRef(0)
  useEffect(() => {
    if (!playing) return
    const start = performance.now() - offset.current * 1000
    const timer = setInterval(() => {
      const t = Math.min(12, (performance.now() - start) / 1000)
      paint(t)
      seek(t)
      offset.current = t
      if (t >= 12) {
        toggle(false)
        if (capture.current?.state === 'recording') capture.current.stop()
      }
    }, 50)
    return () => clearInterval(timer)
  }, [playing])
  function play() {
    if (pos >= 12) offset.current = 0
    toggle(!playing)
  }
  async function record() {
    if (!canvas.current || saving) return
    if (typeof MediaRecorder === 'undefined' || !canvas.current.captureStream)
      return notify('请在新版 Chrome 或 Edge 中导出', true)
    try {
      const stream = canvas.current.captureStream(20)
      const r = new MediaRecorder(stream, { mimeType: 'video/webm', videoBitsPerSecond: 1800000 })
      capture.current = r
      const parts: Blob[] = []
      r.ondataavailable = (e) => {
        if (e.data.size) parts.push(e.data)
      }
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop())
        capture.current = null
        busy(false)
        if (parts.length) {
          download(new Blob(parts, { type: 'video/webm' }), m.title + '-模板样片.webm')
          notify('已导出无声模板样片')
        }
      }
      r.start()
      busy(true)
      offset.current = 0
      paint(0)
      seek(0)
      toggle(true)
    } catch {
      busy(false)
      notify('当前浏览器不支持录制 WebM 样片', true)
    }
  }
  return (
    <div className="movie-player">
      <canvas ref={canvas} width="640" height="1138" aria-label="12 秒模板样片" />
      <div className="actions">
        <button
          className="iconbtn"
          aria-label={playing ? '暂停样片' : '播放样片'}
          disabled={!ready || saving}
          onClick={play}
        >
          {playing ? <Pause /> : pos >= 12 ? <RotateCcw /> : <Play />}
        </button>
        <span>{Math.floor(pos)} / 12 秒 · 无声</span>
      </div>
      {allow && (
        <button className="text-btn" disabled={playing || saving || !ready} onClick={record}>
          <Download />
          {saving ? '正在导出…' : '保存样片'}
        </button>
      )}
    </div>
  )
}
