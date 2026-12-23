import { useEffect, useState, useRef } from 'react'
import type { ReactNode } from 'react'
import { Showcase } from './showcase.tsx'
import { itemRoute } from './links.ts'
import { useNavigate } from 'react-router-dom'
import {
  ChevronRight,
  Check,
  Download,
  FileText,
  Info,
  Play,
  Pause,
  RotateCcw,
  TriangleAlert,
  Upload,
  CopyPlus,
  MessageCircle,
  Flag,
  Ellipsis,
  Undo2,
  ClipboardCheck,
} from 'lucide-react'
import { localInput, needsClip, hasClip, stamp, isLive, canSee, canTake } from './model.ts'
import type { Media, Entry } from './model.ts'
import { useData, openPanel, close, mutate, notify, getFile, putFile, download } from './store.ts'
import {
  approve,
  amend,
  uploadCut,
  release,
  needsVerification,
  resolveIssue,
  beginLive,
  extraAccount,
  forceReturn,
  reject,
  edit,
  duplicate,
  claim,
  feedback,
  complete,
  block,
} from './flow.ts'
import { Modal, StateTag, PlatformTag, Timeline, CopyButton, Deadline, LinkOut, Select } from './ui.tsx'
import { Preview, downloadSet } from './posters.tsx'
import { EditFields } from './create.tsx'
import { CopyView } from './copyview.tsx'
import { ClipPlayer, clipInfo } from './clips.tsx'
import { goJob } from './scheduler.tsx'
import { isActive } from './production.ts'
import { spoken } from './script.ts'

export function ReadText({ m, onRead, user = false }: { m: Media; onRead: () => void; user?: boolean }) {
  const [busy, set] = useState(false)
  return (
    <div className="text-view">
      <div className="meta">
        <PlatformTag p={m.platform} />
        <i />
        {m.format}
        <i />V{m.version}
      </div>
      <h2>{m.title}</h2>
      {user && (
        <div className="actions text-tools">
          <CopyButton text={m.title}>复制标题</CopyButton>
          <CopyButton text={m.video?.caption || m.body}>{m.video ? '复制发布文案' : '复制正文'}</CopyButton>
          <CopyButton text={m.video?.caption || [m.title, m.body].join('\n\n')}>合并复制</CopyButton>
          {(m.bot === 3 || m.bot === 4) && (
            <button className="btn" onClick={onRead}>
              <Play />
              大字提词
            </button>
          )}
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              set(true)
              await downloadSet(m)
              set(false)
            }}
          >
            <Download />
            {busy ? '打包中…' : '下载素材包'}
          </button>
        </div>
      )}
      <CopyView m={m} />
    </div>
  )
}
export function Reader({ m, onClose }: { m: Media; onClose: () => void }) {
  const [run, set] = useState(false),
    [speed, pace] = useState(28),
    [size, zoom] = useState(36)
  const area = useRef<HTMLDivElement>(null)
  const speech = spoken(m)
  const [only, voice] = useState(true)
  useEffect(() => {
    let id = 0,
      start = 0
    const a = area.current!
    let y = a.scrollTop
    function tick(t: number) {
      if (!start) start = t
      y += (speed * Math.min(100, t - start)) / 1000
      a.scrollTop = y
      start = t
      if (a.scrollTop + a.clientHeight + 1 >= a.scrollHeight) set(false)
      else id = requestAnimationFrame(tick)
    }
    if (run) id = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(id)
  }, [run, speed])
  return (
    <Modal
      large
      title="大字提词"
      onClose={onClose}
      footer={
        <div className="reader-options">
          <button
            className="btn"
            onClick={() => {
              set(false)
              area.current!.scrollTop = 0
            }}
          >
            <RotateCcw />
            回到开头
          </button>
          <label>
            字号 <input type="range" min={22} max={66} value={size} onChange={(e) => zoom(+e.target.value)} />
          </label>
          <label>
            速度 <input type="range" min={8} max={90} value={speed} onChange={(e) => pace(+e.target.value)} />
          </label>
          <button
            className="btn primary"
            onClick={() => {
              if (
                !run &&
                area.current!.scrollTop + area.current!.clientHeight >= area.current!.scrollHeight - 2
              )
                area.current!.scrollTop = 0
              set(!run)
            }}
          >
            {run ? (
              <>
                <Pause />
                暂停
              </>
            ) : (
              <>
                <Play />
                开始滚动
              </>
            )}
          </button>
        </div>
      }
    >
      {speech !== m.body && (
        <div className="between reader-bar">
          <span className="hint">
            {m.format} · {only ? '仅台词' : '完整脚本'}
          </span>
          <button
            className="text-btn"
            onClick={() => {
              set(false)
              voice(!only)
              area.current!.scrollTop = 0
            }}
          >
            {only ? '显示完整脚本' : '只看台词'}
          </button>
        </div>
      )}
      <div
        className="teleprompter"
        style={{ fontSize: size }}
        ref={area}
        onPointerDown={() => set(false)}
        onWheel={() => set(false)}
      >
        {only ? speech : m.body}
      </div>
    </Modal>
  )
}
function SourceCheck({ m }: { m: Media }) {
  const { sources } = useData()
  const selected = m.sourceIds.map((id) => sources.find((s) => s.id === id)).filter((s) => !!s)
  return (
    <div className="source-check">
      <h4>参考资料</h4>
      {m.sourceNotes
        ? m.sourceNotes.map((note, i) => (
            <details className="source-expand" key={i}>
              <summary>{note.split('｜')[0]}</summary>
              <p>{note.split('｜').slice(1).join('｜')}</p>
            </details>
          ))
        : selected.map((s, i) => (
            <details key={s.id} className="source-expand" open={i === 0}>
              <summary>
                {s.name}
                <span className={s.verified ? 'good' : 'warning'}>{s.verified ? '已确认' : '仅供参考'}</span>
              </summary>
              <p>{s.note}</p>
              {s.url && <LinkOut url={s.url}>查看来源</LinkOut>}
              {s.file && (
                <button
                  className="inline-action"
                  onClick={async () => {
                    try {
                      download(await getFile(s.file!), s.filename || s.name)
                    } catch {
                      notify('附件读取失败', true)
                    }
                  }}
                >
                  下载附件
                </button>
              )}
            </details>
          ))}
      {!m.sourceIds.length && <div className="hint">未关联资料，请先核对信息。</div>}
    </div>
  )
}
function UseLog({ log }: { log: Entry[] }) {
  return (
    <details className="log-block">
      <summary>操作记录（{log.length}）</summary>
      <Timeline entries={log} />
    </details>
  )
}
function AssetView({ m, allow }: { m: Media; allow: boolean }) {
  if (m.video && hasClip(m)) return <ClipPlayer m={m} allow={allow} />
  return <Preview m={m} allowDownload={allow} />
}
export function MediaDetail({ id, work }: { id: string; work: boolean }) {
  const { byId, person, taskMap, jobs, blocked } = useData()
  const m = byId.get(id)
  const [read, reader] = useState(false),
    [draft, change] = useState(m)
  if (!m || !draft || (work && !(m.status === 'approved' && !blocked.has(m.id) && canSee(m, person))))
    return <Modal title="素材已更新">请重新打开</Modal>
  if (read) return <Reader m={m} onClose={() => reader(false)} />
  const editing = m.status === 'draft' && !work,
    t = taskMap.get(id),
    job = jobs.find((j) => j.mid === m.id && isActive(j))
  async function save(start: boolean) {
    if (!draft) return
    if (await mutate((d) => edit(d, draft, start), start ? '已加入调度队列' : '已保存草稿')) close()
  }
  return (
    <Modal
      large
      title={
        <>
          {editing ? '编辑草稿' : '素材详情'}
          <StateTag state={m.status} />
        </>
      }
      footer={
        editing ? (
          <>
            <button className="btn" onClick={() => save(false)}>
              保存草稿
            </button>
            <button className="btn primary" onClick={() => save(true)}>
              加入排期
            </button>
          </>
        ) : work ? (
          <button className="btn" onClick={close}>
            完成
          </button>
        ) : (
          <>
            <button
              className="btn"
              onClick={async () => {
                let next = ''
                if (
                  await mutate((d) => {
                    next = duplicate(d, m)
                  }, '已另存为草稿')
                )
                  openPanel({ kind: 'media', id: next })
              }}
            >
              <CopyPlus />
              复用为新稿
            </button>
            <button className="btn" onClick={() => openPanel({ kind: 'brief', id: m.batch })}>
              查看母稿
            </button>
            {job && (
              <button className="btn primary" onClick={() => goJob(job.id)}>
                生产进度
              </button>
            )}
            {t && (
              <button className="btn primary" onClick={() => openPanel({ kind: 'task', id: t.id })}>
                查看流转
                <ChevronRight />
              </button>
            )}
          </>
        )
      }
    >
      <div className="review-content">
        <AssetView m={editing ? draft : m} allow={!editing && !job} />
        {editing ? (
          <EditFields value={draft} onChange={change} />
        ) : (
          <ReadText m={m} user={!job} onRead={() => reader(true)} />
        )}
      </div>
      {!work && (
        <>
          <SourceCheck m={m} />
          <UseLog log={m.log} />
        </>
      )}
    </Modal>
  )
}
function Receipt({ id }: { id: string }) {
  const [url, set] = useState('')
  useEffect(() => {
    let active = true,
      s = ''
    getFile(id)
      .then((f) => {
        if (active) {
          s = URL.createObjectURL(f)
          set(s)
        }
      })
      .catch(() => notify('截图读取失败', true))
    return () => {
      active = false
      if (s) URL.revokeObjectURL(s)
    }
  }, [id])
  return url ? (
    <a className="proof" href={url} target="_blank" rel="noreferrer">
      <img src={url} alt="发布凭证" />
      查看登记截图
    </a>
  ) : null
}
export function TaskDetail({
  id,
  work,
  action,
  page = false,
}: {
  id: string
  work: boolean
  page?: boolean
  action?: 'post' | 'feedback'
}) {
  const { tasks, byId, person, db, accounts, jobs, blocked } = useData(),
    nav = useNavigate()
  const t = tasks.find((t) => t.id === id),
    m = t && byId.get(t.mid)
  const [mode, set] = useState<
    | 'view'
    | 'post'
    | 'feedback'
    | 'issue'
    | 'edit'
    | 'reject'
    | 'read'
    | 'extra'
    | 'release'
    | 'force'
    | 'more'
  >(action || 'view')
  const [when, at] = useState(localInput(Date.now())),
    [url, link] = useState('')
  const [photo, upload] = useState<File>(),
    [chosen, assign] = useState(t?.account || '')
  const [draft, editDraft] = useState(m),
    [verified, verify] = useState(false),
    [reason, why] = useState('')
  const [visits, setViews] = useState(String(t?.feedback?.views ?? '')),
    [orders, setOrders] = useState(String(t?.feedback?.orders ?? ''))
  const [q, update] = useState(String(t?.feedback?.total ?? '')),
    [v, valid] = useState(String(t?.feedback?.valid ?? '')),
    [note, details] = useState(t?.feedback?.note || '')
  const [problem, issue] = useState(t?.issue || ''),
    [busy, lock] = useState(false)
  if (!t || !m || (work && !(t.status === 'open' ? canTake(m, person) : t.owner === person.id)))
    return (
      <Modal title="任务已更新">
        <p>这条任务已被领取或移交，请返回列表。</p>
      </Modal>
    )
  const has = t.status === 'published',
    live = isLive(m),
    isOpen = t.status === 'open'
  const frozen = blocked.has(m.id) && !has && !t.started
  const sticky = work && t.status === 'posting' && !t.issue && !frozen
  if (mode === 'read') return <Reader m={m} onClose={() => set('view')} />
  const personName = db.members.find((p) => p.id === t.owner)?.name
  const related = db.sources.find((s) => s.originTask === t.id)
  const options = accounts.filter((a) => a.active && a.platform === m.platform)
  const job = jobs.find((j) => j.mid === m.id && isActive(j))
  type Action =
    | 'claim'
    | 'post'
    | 'issue'
    | 'feedback'
    | 'approve'
    | 'reject'
    | 'edit'
    | 'release'
    | 'live'
    | 'resolve'
    | 'extra'
    | 'force'
  async function doIt(next: Action) {
    if (!t || !m || busy) return
    if (next === 'feedback' && (!q.trim() || !v.trim()))
      return notify('请填写咨询数和有效咨询数，确实没有请填 0', true)
    if (frozen && !['release', 'force'].includes(next)) return notify('该商品已下架，请返回工作区', true)
    if (next === 'post' && db.plan!.rules[t.sector].proofRequired && !url.trim() && !photo)
      return notify('请填写平台链接或上传发布截图', true)
    lock(true)
    const file = next === 'post' && photo ? putFile(photo) : undefined
    const ok = await mutate(
      (d) => {
        if (next === 'claim') claim(d, id, person.id, chosen)
        if (next === 'approve') approve(d, id, person.id, m.updated, verified)
        if (next === 'reject') reject(d, id, person.id, reason, m.updated)
        if (next === 'edit' && draft) amend(d, id, person.id, draft)
        if (next === 'release') release(d, id, person.id, m.updated)
        if (next === 'live') beginLive(d, id, person.id)
        if (next === 'resolve') resolveIssue(d, id, person.id)
        if (next === 'extra') extraAccount(d, m.id, chosen)
        if (next === 'force') forceReturn(d, id, t.claimed)
        if (next === 'post') complete(d, id, person.id, +new Date(when), url, file?.id)
        if (next === 'issue') block(d, id, person.id, problem)
        if (next === 'feedback')
          feedback(d, id, work ? person.id : t.owner!, {
            total: +q,
            valid: +v,
            note,
            at: Date.now(),
            views: live && visits !== '' ? +visits : undefined,
            orders: live && orders !== '' ? +orders : undefined,
          })
      },
      {
        claim: '领取成功，已加入我的工作',
        approve: '已核对，可手动发布',
        reject: '已安排重做，完成后回到你的待核对列表',
        edit: '已保存修改',
        release: '已放回专区',
        live: '已记录开播，可打开提词器',
        resolve: '已标记解决',
        extra: '已创建独立的账号任务',
        force: '已解锁并放回专区',
        post: live ? '已登记本次直播' : '已登记发布，记录可在我的记录中查看',
        feedback: '反馈已保存，效果复盘已同步',
        issue: '异常已报告给管理端',
      }[next],
      file?.files,
    )
    lock(false)
    if (!ok) return
    if (next === 'approve' || next === 'live') at(localInput(Date.now()))
    if (['approve', 'live', 'resolve', 'edit'].includes(next)) {
      set('view')
      verify(false)
      return
    }
    if (next === 'post') {
      set('feedback')
      if (!page) nav('/work/history')
      return
    }
    if (next === 'claim') {
      if (!page) nav('/work/today')
      set('view')
      return
    }
    if (page) {
      set('view')
      if (next === 'release') nav('/work/today')
    } else close()
  }
  const cancel = (
    <button className="btn" onClick={() => set('view')}>
      返回详情
    </button>
  )
  const confirm = (txt: string, key: Action) => (
    <button className="btn primary" disabled={busy} onClick={() => doIt(key)}>
      <Check />
      {txt}
    </button>
  )
  let body: ReactNode, actions: ReactNode
  if (mode === 'post') {
    body = (
      <div className="stack">
        <div className="note">
          <Info />
          仅记录已经完成的{live ? '直播' : '发布'}，不会向平台发送任何内容。
        </div>
        <label className="field">
          {live ? '直播时间' : '发布时间'}
          <input
            value={when}
            type="datetime-local"
            min={localInput(t.claimed || t.created)}
            max={localInput(Date.now())}
            onChange={(e) => at(e.target.value)}
          />
        </label>
        <label className="field">
          {live ? '直播回放或场次链接' : '发布链接'}
          <input
            type="url"
            value={url}
            placeholder="https://"
            maxLength={1000}
            onChange={(e) => link(e.target.value)}
          />
        </label>
        <div className="field">
          截图凭证（{db.plan!.rules[t.sector].proofRequired ? '链接与截图任选一项' : '链接与截图均为选填'}）
          <label className="file-label drop">
            <Upload />
            {photo ? photo.name : '选择截图，支持 PNG、JPG、WebP，最大 8 MB'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!f) return
                if (f.size > 8388608 || !['image/png', 'image/jpeg', 'image/webp'].includes(f.type))
                  return notify('请选择有效图片，最大 8 MB', true)
                try {
                  const bm = await createImageBitmap(f)
                  bm.close()
                  upload(f)
                } catch {
                  notify('无法读取截图', true)
                }
              }}
            />
          </label>
          {photo && (
            <button className="text-btn" onClick={() => upload(undefined)}>
              移除截图
            </button>
          )}
        </div>
        <button
          className="inline-action"
          onClick={() => link('https://example.com/jihaoba/demo/' + id.slice(0, 8))}
        >
          <FileText />
          填入演示链接
        </button>
      </div>
    )
    actions = (
      <>
        {cancel}
        {confirm('确认登记', 'post')}
      </>
    )
  } else if (mode === 'feedback') {
    body = (
      <div className="stack">
        <div className="note">
          <ClipboardCheck />
          只填这条记录带来的咨询。无法确认时可以稍后补录。
        </div>
        <div className="form-grid">
          <label className="field">
            咨询总数
            <input
              type="number"
              step={1}
              min={0}
              max={9999999}
              placeholder="未回填"
              value={q}
              onChange={(e) => update(e.target.value)}
            />
          </label>
          <label className="field">
            有效咨询数
            <input
              type="number"
              min={0}
              max={9999999}
              placeholder="未回填"
              value={v}
              onChange={(e) => valid(e.target.value)}
            />
          </label>
        </div>
        {live && (
          <div className="form-grid">
            <label className="field">
              观看人数
              <input type="number" min="0" value={visits} onChange={(e) => setViews(e.target.value)} />
            </label>
            <label className="field">
              成交单数
              <input type="number" min="0" value={orders} onChange={(e) => setOrders(e.target.value)} />
            </label>
          </div>
        )}
        <label className="field">
          客户常问与备注
          <textarea
            rows={5}
            value={note}
            maxLength={600}
            onChange={(e) => details(e.target.value)}
            placeholder="只记录需求和问题，不填写客户姓名或联系方式"
          />
        </label>
      </div>
    )
    actions = (
      <>
        <button className="btn" onClick={close}>
          {t.feedback ? '取消' : '稍后回填'}
        </button>
        {confirm('保存反馈', 'feedback')}
      </>
    )
  } else if (mode === 'extra') {
    body = (
      <label className="field">
        加发账号
        <Select
          label="加发账号"
          options={options.filter((a) => a.id !== t.account).map((a) => [a.id, a.name])}
          value={chosen}
          onChange={assign}
        />
      </label>
    )
    actions = (
      <>
        {cancel}
        {confirm('创建账号任务', 'extra')}
      </>
    )
  } else if (mode === 'more') {
    body = (
      <div>
        {t.status === 'posting' && m.video && (
          <button className="item-row" onClick={() => set('read')}>
            <Play />
            <span>大字提词</span>
            <ChevronRight />
          </button>
        )}
        {t.status === 'reviewing' && (
          <button className="item-row" onClick={() => set('reject')}>
            <RotateCcw />
            <span>退回重做</span>
            <ChevronRight />
          </button>
        )}
        {['reviewing', 'shooting', 'hosting'].includes(t.status) && !t.started && (
          <button className="item-row" onClick={() => set('release')}>
            <Undo2 />
            <span>放回专区</span>
            <ChevronRight />
          </button>
        )}
        <button className="item-row" onClick={() => set('issue')}>
          <Flag />
          <span>报告异常</span>
          <ChevronRight />
        </button>
      </div>
    )
    actions = cancel
  } else if (mode === 'edit' && draft) {
    body = <EditFields value={draft} onChange={editDraft} />
    actions = (
      <>
        {cancel}
        {confirm('保存修改', 'edit')}
      </>
    )
  } else if (mode === 'release' || mode === 'force') {
    body = <div className="note warn">请确认尚未在平台发布或预约。放回后其他员工可领取此任务。</div>
    actions = (
      <>
        {cancel}
        {confirm('确认放回', mode)}
      </>
    )
  } else if (mode === 'reject') {
    body = (
      <div className="stack">
        <div className="chip-wrap">
          {['文案需精简', '封面配色有误', '标题不符'].map((v) => (
            <button className="btn small" key={v} onClick={() => why(v)}>
              {v}
            </button>
          ))}
        </div>
        <label className="field">
          退回意见
          <textarea rows={4} value={reason} onChange={(e) => why(e.target.value)} maxLength={400} />
        </label>
        <p className="hint">会保留原版本，交给本地模板重做。号源失效请使用报告异常。</p>
      </div>
    )
    actions = (
      <>
        {cancel}
        {confirm('确认退回', 'reject')}
      </>
    )
  } else if (mode === 'issue') {
    body = (
      <label className="field">
        异常说明
        <textarea
          rows={5}
          value={problem}
          onChange={(e) => issue(e.target.value)}
          placeholder="说明遇到的问题，保留本条任务以便重试"
          maxLength={400}
        />
      </label>
    )
    actions = (
      <>
        {cancel}
        {confirm('提交异常', 'issue')}
      </>
    )
  } else {
    const available =
      !work ||
      has ||
      (!frozen && (t.status === 'posting' || t.status === 'hosting' || t.status === 'shooting'))
    body = (
      <>
        {frozen && (
          <div className="note warn">
            <TriangleAlert />
            关联商品已下架。暂停领取和使用，等待管理员恢复商品。
          </div>
        )}
        {t.issue && (
          <div className="note warn">
            <TriangleAlert />
            异常说明　{t.issue}
          </div>
        )}
        {page ? (
          <Showcase m={m} allow={available && !frozen} onRead={() => set('read')} />
        ) : (
          <div className="review-content">
            <AssetView m={m} allow={available} />
            <ReadText m={m} onRead={() => set('read')} user={available && !sticky} />
          </div>
        )}
        {live && m.live && (
          <div className="master-paper">
            <h3>
              {stamp(m.live.start)} – {stamp(m.live.end)}
            </h3>
            <p>主推　{m.live.product}</p>
            <p>互动　{m.live.questions}</p>
          </div>
        )}
        {!work && (
          <div className="actions s-reference">
            <button className="text-btn" onClick={() => openPanel({ kind: 'brief', id: m.batch })}>
              查看母稿
            </button>
            {jobs.find((j) => j.mid === m.id) && (
              <button className="text-btn" onClick={() => goJob(jobs.find((j) => j.mid === m.id)!.id)}>
                生产记录
              </button>
            )}
          </div>
        )}
        {work && isOpen && !live && (
          <label className="field">
            发布账号
            <Select
              label="发布账号"
              value={chosen}
              options={options.map((a) => [a.id, a.name])}
              onChange={assign}
            />
          </label>
        )}
        {work && t.status === 'reviewing' && (
          <>
            <SourceCheck m={m} />
            {needsVerification(m) && (
              <label className="checkline s-reference">
                <input type="checkbox" checked={verified} onChange={(e) => verify(e.target.checked)} />
                已核实号码、费用、承诺及配图中的信息
              </label>
            )}
          </>
        )}
        {job && (
          <button className="item-row" onClick={() => goJob(job.id)}>
            <span>查看重做进度</span>
            <ChevronRight />
          </button>
        )}
        {work && t.status === 'shooting' && (
          <div className="note">
            当前只有脚本，请上传拍摄完成的视频后再核对。支持 MP4、WebM 或 MOV，最大 80 MB。
          </div>
        )}
        {has && (
          <div className="task-receipt">
            <h4>{live ? '直播记录' : '发布凭证'}</h4>
            {t.selfReported && <span className="subtle">本人确认，未附凭证</span>}
            {t.proof &&
              (!t.proof.startsWith('https://example.com/jihaoba/demo/') ? (
                <LinkOut url={t.proof}>{t.proof}</LinkOut>
              ) : (
                <span className="subtle">演示链接 · {t.proof.split('/').at(-1)}</span>
              ))}
            {t.receipt && <Receipt id={t.receipt} />}
            <h4>效果反馈</h4>
            {t.feedback ? (
              <>
                <p>
                  咨询总数 {t.feedback.total} 条　有效咨询 {t.feedback.valid} 条
                </p>
                {live && (
                  <p>
                    观看 {t.feedback.views ?? '未填'} 人 · 成交 {t.feedback.orders ?? '未填'} 单
                  </p>
                )}
                {t.feedback.note && <p className="subtle">{t.feedback.note}</p>}
              </>
            ) : (
              <span className="subtle">尚未回填</span>
            )}
            {!work && (t.feedback?.note || related) && (
              <button
                className="inline-action"
                onClick={() => openPanel({ kind: 'source', id: related?.id, originTask: t.id })}
              >
                <MessageCircle />
                {related ? '查看已收录的资料' : '整理为客户常问'}
              </button>
            )}
          </div>
        )}
        <UseLog log={t.log} />
      </>
    )
    const extra = !work && !frozen && !live && !needsClip(m) && options.length > 1 && !job && (
      <button
        className="btn"
        onClick={() => {
          assign(options.find((a) => a.id !== t.account)?.id || '')
          set('extra')
        }}
      >
        <CopyPlus />
        加发账号
      </button>
    )
    actions = has ? (
      <>
        {extra}
        <button className="btn primary" onClick={() => set('feedback')}>
          <MessageCircle />
          {t.feedback ? '编辑反馈' : '回填反馈'}
        </button>
      </>
    ) : !work ? (
      <>
        {extra}
        {t.owner && !t.started && !live && !job && (
          <button className="btn" onClick={() => set('force')}>
            强制放回专区
          </button>
        )}
        {page ? (
          !frozen && isOpen ? (
            <button
              className="btn primary"
              onClick={() => (canTake(m, person) ? nav(itemRoute(m.id, true)) : openPanel({ kind: 'roles' }))}
            >
              {canTake(m, person) ? '去领取素材' : '切换为发布人员'}
            </button>
          ) : t.owner === person.id ? (
            <button className="btn primary" onClick={() => nav(itemRoute(m.id, true))}>
              继续处理
            </button>
          ) : null
        ) : (
          <button className="btn primary" onClick={close}>
            完成
          </button>
        )}
      </>
    ) : frozen ? (
      t.owner && ['reviewing', 'shooting', 'hosting'].includes(t.status) ? (
        <button className="btn" onClick={() => set('release')}>
          放回专区
        </button>
      ) : (
        <button className="btn" onClick={() => (page ? nav('/work/today') : close())}>
          返回
        </button>
      )
    ) : isOpen ? (
      confirm(live ? '认领场次' : needsClip(m) ? '领取拍摄' : '确认领取', 'claim')
    ) : t.issue ? (
      confirm('已解决异常', 'resolve')
    ) : (
      <>
        {!job && (
          <button
            className="iconbtn work-more"
            aria-label="更多操作"
            title="更多操作"
            onClick={() => set('more')}
          >
            <Ellipsis />
          </button>
        )}
        {t.status === 'posting' && (
          <>
            <CopyButton text={m.video?.caption || [m.title, m.body].join('\n\n')}>复制文案</CopyButton>
            <button
              className="btn"
              disabled={busy}
              onClick={async () => {
                lock(true)
                try {
                  await downloadSet(m)
                } finally {
                  lock(false)
                }
              }}
            >
              <Download />
              保存素材
            </button>
          </>
        )}
        {t.status === 'reviewing' && (
          <>
            <button
              className="btn"
              onClick={() => {
                editDraft(m)
                set('edit')
              }}
            >
              修改文案
            </button>
            {confirm('核对通过', 'approve')}
          </>
        )}
        {t.status === 'shooting' && (
          <label className="btn primary file-label">
            <Upload />
            {busy ? '上传中…' : '上传成片'}
            <input
              type="file"
              disabled={busy}
              accept="video/mp4,video/quicktime,video/webm"
              onChange={async (e) => {
                const file = e.currentTarget.files?.[0]
                e.currentTarget.value = ''
                if (!file) return
                lock(true)
                try {
                  const duration = await clipInfo(file),
                    data = putFile(file)
                  if (
                    await mutate(
                      (d) =>
                        uploadCut(
                          d,
                          id,
                          person.id,
                          { file: data.id, filename: file.name, duration },
                          m.updated,
                        ),
                      '成片已上传，已加入整理队列',
                      data.files,
                    )
                  )
                    close()
                } catch (e) {
                  notify((e as Error).message, true)
                } finally {
                  lock(false)
                }
              }}
            />
          </label>
        )}
        {t.status === 'hosting' && !t.started && confirm('开始直播', 'live')}
        {(t.status === 'posting' || t.started) && (
          <button
            className="btn primary"
            onClick={() => {
              at(localInput(Date.now()))
              set('post')
            }}
          >
            <Check />
            {live ? '登记直播' : '我已发布'}
          </button>
        )}
        {job && (
          <button className="btn primary" onClick={() => (page ? nav('/work/today') : close())}>
            等待重做
          </button>
        )}
      </>
    )
  }
  if (page && mode === 'view')
    return (
      <section className="panel product-shell">
        <div className="product-head">
          <div>
            <div className="product-title">
              <h1>{m.title}</h1>
              <StateTag state={t.status} />
            </div>
            <div className="product-meta">
              <b>{t.accountName}</b>
              <span>{personName || '待领取'}</span>
              <Deadline task={t} />
              {work && <span>当前成员 · {person.name}</span>}
            </div>
          </div>
          {!work && <div className="actions">{actions}</div>}
        </div>
        {body}
        {work && <div className="sticky-actions actions product-actions">{actions}</div>}
      </section>
    )
  return (
    <Modal
      onClose={page ? () => set('view') : close}
      side={!work && mode === 'view'}
      large={work && mode === 'view'}
      title={
        <>
          {
            {
              view: '任务详情',
              more: '更多操作',
              post: live ? '登记直播' : '登记发布',
              feedback: '效果反馈',
              issue: '报告异常',
              extra: '加发到其他账号',
              reject: '退回重做',
              edit: '修改内容',
              release: '放回专区',
              force: '强制放回专区',
            }[mode]
          }{' '}
          <StateTag state={t.status} live={live} />
        </>
      }
      footer={actions}
    >
      <div className={'task-info ' + (mode === 'post' ? 'post-confirm' : '')}>
        <div>
          <PlatformTag p={m.platform} />
          <strong>{t.accountName}</strong>
          <span>{personName || '待领取'}</span>
        </div>
        <Deadline task={t} live={live} />
      </div>
      {mode !== 'view' && <h3 className="form-heading">{m.title}</h3>}
      {body}
    </Modal>
  )
}
