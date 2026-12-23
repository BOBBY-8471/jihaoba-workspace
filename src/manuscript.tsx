import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  Check,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  GitFork,
  Heading2,
  History,
  Image,
  Lightbulb,
  PenLine,
  Quote,
  RefreshCw,
  ScrollText,
  Sparkles,
  Table2,
} from 'lucide-react'
import { assessment, ideaReview, reviseArticle, revisionOf, wordCount, writeArticle } from './editorial.ts'
import { channels, isLive, lookup, sectors, stamp, strategyBot, type Brief, type Source } from './model.ts'
import { channelOf, ideaTopic, logEvent } from './planner.ts'
import { isActive, jobTitle, progressOf, statusOf } from './production.ts'
import { download, getFile, mutate, notify, openPanel, useData } from './store.ts'
import { CopyButton, Empty, MediaLine, PlatformIcon, Select, useFilters } from './ui.tsx'
import { goJob, NavStrip, Pill } from './scheduler.tsx'
import { OriginalHot } from './intelligence.tsx'
import { openItem } from './links.ts'

const imageLine = /^!\[([^\]]*)\]\(source:([a-zA-Z0-9_-]+)\)$/
function ReferenceImage({ src, alt }: { src: Source; alt: string }) {
  const [url, display] = useState('')
  useEffect(() => {
    let cancelled = false
    let object = ''
    getFile(src.file!)
      .then((blob) => {
        if (cancelled || !/^image\/(png|webp|jpeg)$/.test(blob.type)) return
        object = URL.createObjectURL(blob)
        display(object)
      })
      .catch(() => display(''))
    return () => {
      cancelled = true
      if (object) URL.revokeObjectURL(object)
    }
  }, [src.file])
  return (
    <figure>
      {url ? <img alt={alt} src={url} /> : <small>未加载图片 · {src.name}</small>}
      <figcaption>{alt}</figcaption>
    </figure>
  )
}
// Render only a small, explicit subset of Markdown. No arbitrary HTML or external image loads.
function Article({ text, refs }: { text: string; refs: Source[] }) {
  const rows = text.split(/\r?\n/),
    blocks: ReactNode[] = []
  for (let i = 0; i < rows.length; i++) {
    const l = rows[i].trim()
    if (!l) continue
    const pic = l.match(imageLine)
    if (pic) {
      const src = refs.find((s) => s.id === pic[2] && s.file)
      blocks.push(
        src ? (
          <ReferenceImage key={i} src={src} alt={pic[1]} />
        ) : (
          <small key={i}>图片引用不可用 · {pic[1]}</small>
        ),
      )
    } else if (l.startsWith('|') && l.endsWith('|')) {
      const table: string[][] = []
      while (rows[i] && /^\|.*\|$/.test(rows[i].trim())) {
        const cells = rows[i++]
          .trim()
          .slice(1, -1)
          .split('|')
          .map((v) => v.trim())
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) table.push(cells)
      }
      i--
      if (table.length)
        blocks.push(
          <div key={i} className="ed-table">
            <table>
              <thead>
                <tr>
                  {table[0].map((c, k) => (
                    <th key={k}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.slice(1).map((r, k) => (
                  <tr key={k}>
                    {r.map((c, t) => (
                      <td key={t}>{c}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
    } else if (/^###\s/.test(l)) blocks.push(<h3 key={i}>{l.slice(4)}</h3>)
    else if (/^#{1,2}\s/.test(l)) blocks.push(<h2 key={i}>{l.replace(/^#+\s/, '')}</h2>)
    else if (l.startsWith('>')) blocks.push(<blockquote key={i}>{l.slice(1).trim()}</blockquote>)
    else blocks.push(<p key={i}>{l}</p>)
  }
  return <article className="ed-prose">{blocks}</article>
}
async function exportBody(b: Brief, text: string, refs: Source[], version: number) {
  let body = '# ' + b.topic + '\n\n' + text
  for (const s of refs) {
    const placeholder = '(source:' + s.id + ')'
    if (!s.file || !body.includes(placeholder)) continue
    try {
      const file = await getFile(s.file)
      if (!/^image\/(png|webp|jpeg)$/.test(file.type)) continue
      const data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(r.error)
        r.readAsDataURL(file)
      })
      body = body.replaceAll(placeholder, '(' + data + ')')
    } catch {
      notify('部分引用图片不可用，已保留文字标记', true)
    }
  }
  download(new Blob([body], { type: 'text/markdown;charset=utf-8' }), b.topic + '-母稿-V' + version + '.md')
}
function SourceMaterial({ b, work, refs }: { b: Brief; work: boolean; refs: Source[] }) {
  const { ideas, hotspots, db } = useData()
  const i = ideas.find((i) => i.id === b.ideaId)
  const material = i ? ideaTopic(db, i).points : b.revisions?.at(-1)?.points || b.points
  const linked = hotspots.filter((h) => !work && i?.hotIds?.includes(h.id))
  const rest = refs.filter((s) => !linked.some((h) => h.sourceId === s.id))
  return (
    <div className="ed-reading">
      <div className="ed-section-label">
        <Lightbulb />
        原始选题
      </div>
      <h2>{i?.title || b.topic}</h2>
      <div className="ed-meta">
        {i
          ? i.origin + ' · ' + stamp(i.created) + ' · ' + (i.score == null ? '未评分' : i.score + ' 分')
          : '历史内容 · ' + stamp(b.created)}
      </div>
      {i && (
        <>
          <div className="ed-evaluation">
            <strong>情报 Agent 评价</strong>
            <p>{ideaReview(i)}</p>
            <small>{i.reasons.join(' · ')}</small>
          </div>
          {!work && (
            <button className="text-btn" onClick={() => openPanel({ kind: 'idea', id: i.id })}>
              选题详情
              <ChevronRight />
            </button>
          )}
        </>
      )}
      {!!material.length && (
        <div className="ed-source">
          <strong>{i?.points?.length ? '提交时的要点' : '原始选题内容'}</strong>
          <p>{material.join('\n')}</p>
        </div>
      )}
      {b.request && (
        <div className="ed-source">
          <strong>补充要求</strong>
          <p>{b.request}</p>
        </div>
      )}
      {!!linked.length && (
        <>
          <div className="ed-section-label">
            <ScrollText />
            关联热点与原文
          </div>
          {linked.map((h) => (
            <div key={h.id}>
              <button className="ed-inline text-btn" onClick={() => openPanel({ kind: 'hot', id: h.id })}>
                {h.title}
                <ChevronRight />
              </button>
              <OriginalHot hot={h} />
            </div>
          ))}
        </>
      )}
      {!linked.length && !work && <p className="hint">这条选题没有关联的热点记录。</p>}
      {!!rest.length && (
        <div className="ed-section-label">
          <ClipboardList />
          参考资料
        </div>
      )}
      {rest.map((s) => (
        <section key={s.id} className="ed-source">
          <div className="ed-meta">
            {s.kind} · {stamp(s.time)} · {s.offShelf ? '已下架' : s.verified ? '已核实' : '待核实'}
          </div>
          <h3>{s.name}</h3>
          <p>{s.note}</p>
          {!work && (
            <button className="text-btn" onClick={() => openPanel({ kind: 'source', id: s.id })}>
              打开资料
              <ChevronRight />
            </button>
          )}
        </section>
      ))}
    </div>
  )
}
function Distribution({ b, work }: { b: Brief; work: boolean }) {
  const { media, person, jobs, taskMap } = useData()
  const list = media.filter(
    (m) =>
      m.batch === b.id &&
      (!work || (person.role !== '销售顾问' && isLive(m) === (person.role === '合作主播'))),
  )
  const latest = b.version || 1
  const older = list.filter((m) => (m.masterVersion || 1) < latest && m.status !== 'draft').length
  const [filter, set] = useState('')
  const output = list.filter((m) => !filter || String(m.masterVersion || 1) === filter)
  function detail(m: (typeof list)[number]) {
    const t = taskMap.get(m.id),
      j = jobs.find((j) => j.mid === m.id && isActive(j))
    if (t && !isLive(m)) openItem(m.id, work)
    else if (j) goJob(j.id)
    else openPanel(t ? { kind: 'task', id: t.id } : { kind: 'media', id: m.id })
  }
  return (
    <div className="ed-reading ed-wide">
      {!work && (
        <>
          <div className="between">
            <h2>平台分发 · V{latest}</h2>
            <button className="btn primary small" onClick={() => openPanel({ kind: 'order', briefId: b.id })}>
              <GitFork />
              分发制作
            </button>
          </div>
          <p className="hint">
            每个平台先适配母稿，图文和视频分别制作。点选空位可单独安排。
            {older > 0 ? '已有 ' + older + ' 份沿用历史母稿，可在下方查看。' : ''}
          </p>
          <div className="ed-platforms">
            {channels.map((p) => (
              <section key={p}>
                <div>
                  <PlatformIcon p={p} />
                  {p}
                </div>
                {['图文', '视频'].map((type) => {
                  const key = type + '·' + p
                  const m = list.find(
                    (m) => channelOf(m) === key && (m.masterVersion || 1) === latest && m.status !== 'draft',
                  )
                  return (
                    <button
                      key={type}
                      className={m ? (taskMap.has(m.id) ? 'has' : 'busy') : ''}
                      onClick={() =>
                        m ? detail(m) : openPanel({ kind: 'order', briefId: b.id, channel: key })
                      }
                    >
                      {type}
                      <span>{m ? (taskMap.has(m.id) ? '已入库' : '制作中') : '＋'}</span>
                    </button>
                  )
                })}
              </section>
            ))}
          </div>
        </>
      )}
      <div className="between">
        <h2>渠道内容 · {output.length} 份</h2>
        <Select
          label="按母稿版本查看"
          options={[
            ['', '全部版本'],
            ...[...new Set([latest, ...list.map((m) => m.masterVersion || 1)])].map(
              (n) => [String(n), '母稿 V' + n] as [string, string],
            ),
          ]}
          value={filter}
          onChange={set}
        />
      </div>
      {output.map((m) => {
        const t = taskMap.get(m.id)
        return (
          <div key={m.id} className="ed-output">
            <span className="ed-mark">源自 V{m.masterVersion || 1}</span>
            {work && (!t || (t.owner && t.owner !== person.id)) ? (
              <span className="hint">
                {channelOf(m)} · {t ? '已入库' : '制作中'}
              </span>
            ) : (
              <MediaLine m={m} action="详情" onClick={() => detail(m)} />
            )}
          </div>
        )
      })}
      {!output.length && <Empty title="该版本还没有渠道内容" />}
    </div>
  )
}

function RevisionList({ b, refs }: { b: Brief; refs: Source[] }) {
  const { media } = useData()
  const all = [revisionOf(b), ...(b.revisions || [])]
  return (
    <div className="ed-reading">
      <h2>版本记录</h2>
      <p className="hint">已排期和已生成的内容保留当时使用的正文。新分发使用最新版本。</p>
      {all.map((r, k) => (
        <details key={r.version} className="ed-revision">
          <summary>
            <strong>
              V{r.version}
              {!k && ' · 当前版本'}
            </strong>
            <span>
              {stamp(r.at)} · {r.by}
            </span>
            <span>
              {wordCount(r.text)} 字 ·{' '}
              {media.filter((m) => m.batch === b.id && (m.masterVersion || 1) === r.version).length}{' '}
              份渠道内容
            </span>
            <ChevronRight />
          </summary>
          {r.note && <div className="ed-source">补充要求 · {r.note}</div>}
          <Article text={r.text} refs={refs} />
          <div className="actions">
            <CopyButton text={b.topic + '\n\n' + r.text}>复制本版</CopyButton>
            <button className="btn" onClick={() => exportBody(b, r.text, refs, r.version)}>
              <Download />
              导出本版
            </button>
          </div>
        </details>
      ))}
    </div>
  )
}
type Draft = { text: string; version: number; regenerated: boolean; request: string }
function Editor({
  b,
  refs,
  initial,
  onClose,
}: {
  b: Brief
  refs: Source[]
  initial: Draft
  onClose: () => void
}) {
  const [text, change] = useState(initial.text)
  const [request, write] = useState(initial.request)
  const [preview, toggle] = useState(initial.regenerated)
  const [busy, lock] = useState(false)
  const [variant, choose] = useState(initial.version)
  const box = useRef<HTMLTextAreaElement>(null)
  const pictures = refs.filter((s) => s.file && /\.(png|jpe?g|webp)$/i.test(s.filename || ''))
  function insert(value: string) {
    const input = box.current
    const start = input?.selectionStart ?? text.length,
      end = input?.selectionEnd ?? start
    const add = (start ? '\n\n' : '') + value + '\n\n'
    change(text.slice(0, start) + add + text.slice(end))
    requestAnimationFrame(() => {
      input?.focus()
      input?.setSelectionRange(start + add.length, start + add.length)
    })
  }
  async function save() {
    if (busy) return
    lock(true)
    if (
      await mutate((d) => {
        const item = lookup(d.briefs, b.id)
        const by = initial.regenerated ? '营销策划 Agent' : '运营负责人'
        reviseArticle(item, initial.version, text, by, request)
        logEvent(
          d,
          b.sector,
          item.revisedAt!,
          initial.regenerated ? '重新生成母稿' : '编辑母稿',
          b.topic + ' · V' + item.version,
          { bot: strategyBot, by, briefIds: [b.id] },
        )
      }, '已保存新版本，已排期的内容保持原样')
    )
      onClose()
    lock(false)
  }
  return (
    <div className="ed-editor">
      <div className="between">
        <h2>{initial.regenerated ? '重新生成预览' : '编辑母稿'}</h2>
        <span className="hint">
          V{initial.version} → V{initial.version + 1} · {wordCount(text)} 字
        </span>
      </div>
      {initial.regenerated && (
        <div className="ed-regenerate">
          <label className="field">
            补充要求
            <input
              value={request}
              onChange={(e) => write(e.target.value)}
              maxLength={1000}
              placeholder="本地预览支持口语、清单、表格等样式"
            />
          </label>
          <button
            className="btn"
            onClick={() => {
              choose(variant + 1)
              change(writeArticle(b, variant + 1, request))
              toggle(true)
            }}
          >
            <RefreshCw />
            换一版
          </button>
        </div>
      )}
      <div className="ed-edit-tools">
        {!preview && (
          <>
            <button onClick={() => insert('## 小标题')}>
              <Heading2 />
              标题
            </button>
            <button onClick={() => insert('### 段落标题')}>子标题</button>
            <button onClick={() => insert('> 引用内容')}>
              <Quote />
              引用
            </button>
            <button
              onClick={() =>
                insert('| 比较项 | 方案一 | 方案二 |\n| --- | --- | --- |\n| 条件 | 内容 | 内容 |')
              }
            >
              <Table2 />
              表格
            </button>
            {pictures.length ? (
              <Select
                label="插入资料图片"
                value=""
                onChange={(v) => {
                  const pic = pictures.find((s) => s.id === v)
                  if (pic) insert('![' + pic.name.replace(/[\[\]\n]/g, '') + '](source:' + pic.id + ')')
                }}
                options={[['', '插入资料图'], ...pictures.map((p) => [p.id, p.name] as [string, string])]}
              />
            ) : (
              <button onClick={() => notify('请先在关联的原始资料中添加 PNG、JPG 或 WebP 图片。')}>
                <Image />
                资料图
              </button>
            )}
          </>
        )}
        <button className="text-btn" onClick={() => toggle(!preview)}>
          {preview ? '返回编辑' : '预览排版'}
        </button>
      </div>
      {preview ? (
        <div className="ed-reading">
          <Article text={text} refs={refs} />
        </div>
      ) : (
        <textarea
          ref={box}
          className="ed-area"
          value={text}
          onChange={(e) => change(e.target.value)}
          aria-label="母稿正文"
        />
      )}
      <div className="ed-editor-actions">
        <span className="hint">保留历史版本和已排期的内容</span>
        <button className="btn" onClick={onClose}>
          取消
        </button>
        <button
          className="btn primary"
          disabled={busy || !text.trim() || text.trim() === b.text?.trim()}
          onClick={save}
        >
          <Check />
          保存新版本
        </button>
      </div>
    </div>
  )
}
export function BriefPage({ work = false }: { work?: boolean }) {
  const { id } = useParams()
  const { db, briefs, person, policy, jobs, sources } = useData()
  const b = briefs.find((v) => v.id === id)
  const { get, set } = useFilters()
  const nav = useNavigate()
  const [draft, edit] = useState<Draft | null>(null)
  useEffect(() => {
    edit(null)
  }, [id])
  const back = () => nav(work ? '/work/ideas?tab=briefs' : '/admin/briefs?tab=briefs')
  const backButton = (
    <button className="text-btn ed-back" onClick={back}>
      <ArrowLeft />
      母稿库
    </button>
  )
  if (!b || (work && (!policy.employee || person.role === '销售顾问')))
    return (
      <div className="s-main">
        {backButton}
        <Empty title="当前业务线没有可查看的母稿" />
      </div>
    )
  const refs = sources.filter((s) => b.sourceIds.includes(s.id) && (!work || s.verified))
  const ready = !!b.readyAt
  const job = jobs.find((j) => j.kind === 'master' && j.mid === b.id)
  const progress = job && progressOf(job)
  const tab = get('tab', 'article')
  const body = b.text || b.points.join('\n\n')
  const version = b.version || 1
  const startEdit = (regen: boolean) => {
    edit({
      regenerated: regen,
      version,
      text: regen ? writeArticle(b, version) : body,
      request: b.request || '',
    })
  }
  return (
    <div className="s-main ed-document">
      <div className="ed-breadcrumb">
        {backButton}
        <ChevronRight />
        <span>{sectors[b.sector]}</span>
        <ChevronRight />
        <span>母稿详情</span>
        {ready && !work && <span className="hint">本地预览</span>}
      </div>
      <section className="panel ed-page">
        <header>
          <div className="ed-title">
            <h1>{b.topic}</h1>
            {!draft && ready && (
              <button className="btn primary" onClick={() => openPanel({ kind: 'order', briefId: b.id })}>
                <GitFork />
                {work ? '继续创作' : '分发制作'}
              </button>
            )}
          </div>
          <div className="ed-meta">
            <Pill
              value={ready ? '已就绪' : job ? statusOf(db, job) : '待制作'}
              tone={ready ? 'ok' : 'blue'}
            />
            {ready && (
              <>
                <b>V{version}</b>
                <span>{wordCount(body)} 字</span>
              </>
            )}
            <span>{b.origin || '历史内容'}</span>
            <span>{stamp(b.revisedAt || b.readyAt || b.created)}</span>
            {job && (
              <button className="text-btn" onClick={() => goJob(job.id)}>
                执行详情
                <ChevronRight />
              </button>
            )}
          </div>
        </header>
        {!ready ? (
          <div className="ed-in-progress">
            <span className="ed-symbol">
              <BookOpenText />
            </span>
            <h2>{job ? jobTitle(db, job) : '尚未安排母稿'}</h2>
            {job?.schedule && (
              <p className="hint">
                {stamp(job.schedule.start)} 开始 · {stamp(job.schedule.due)} 截止
              </p>
            )}
            {progress && (
              <>
                <progress max={progress.total} value={progress.done} />
                <small>
                  {progress.done} / {progress.total} 步
                </small>
              </>
            )}
            {b.request && <p className="ed-source">{b.request}</p>}
            {job && isActive(job) ? (
              <button className="btn" onClick={() => goJob(job.id)}>
                查看任务
                <ArrowRight />
              </button>
            ) : !work && b.ideaId ? (
              <button
                className="btn primary"
                onClick={() => openPanel({ kind: 'order', solo: true, ideaId: b.ideaId })}
              >
                重新排期
              </button>
            ) : (
              <button className="btn" onClick={() => openPanel({ kind: 'order', briefId: b.id })}>
                安排制作
              </button>
            )}
          </div>
        ) : draft ? (
          <Editor b={b} initial={draft} refs={refs} onClose={() => edit(null)} />
        ) : (
          <>
            <NavStrip
              value={tab}
              select={(v) => set('tab', v)}
              tabs={
                work
                  ? [
                      ['article', '母稿正文', FileText],
                      ['original', '原始题材', Lightbulb],
                      ['distribution', '我的创作', GitFork],
                    ]
                  : [
                      ['article', '母稿正文', FileText],
                      ['review', '策划评价', Sparkles],
                      ['original', '原始题材', Lightbulb],
                      ['distribution', '生产分发', GitFork],
                      ['history', '历史版本', History],
                    ]
              }
            />
            {tab === 'review' && !work ? (
              <div className="ed-reading">
                <div className="ed-section-label">
                  <Sparkles />
                  营销策划 Agent · V{version} 内容评价
                </div>
                <div className="ed-prose">
                  {assessment(b, db).map(([title, body]) => (
                    <section key={title}>
                      <h2>{title}</h2>
                      <p>{body}</p>
                    </section>
                  ))}
                </div>
              </div>
            ) : tab === 'original' ? (
              <SourceMaterial b={b} work={work} refs={refs} />
            ) : tab === 'distribution' ? (
              <Distribution b={b} work={work} />
            ) : tab === 'history' && !work ? (
              <RevisionList b={b} refs={refs} />
            ) : (
              <>
                <div className="ed-doc-tools">
                  <CopyButton text={b.topic + '\n\n' + body}>复制全文</CopyButton>
                  <button className="btn" onClick={() => exportBody(b, body, refs, version)}>
                    <Download />
                    导出
                  </button>
                  {!work && (
                    <>
                      <button className="btn" onClick={() => startEdit(false)}>
                        <PenLine />
                        编辑正文
                      </button>
                      <button className="btn" onClick={() => startEdit(true)}>
                        <RefreshCw />
                        重新生成
                      </button>
                    </>
                  )}
                </div>
                <div className="ed-reading">
                  <Article text={body} refs={refs} />
                  {!work && (
                    <div className="ed-end">
                      <span>全文 {wordCount(body)} 字</span>
                      <button
                        className="text-btn"
                        onClick={() => {
                          set('tab', 'review')
                          window.scrollTo({ top: 0 })
                        }}
                      >
                        阅读策划评价
                        <ArrowRight />
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </section>
    </div>
  )
}
