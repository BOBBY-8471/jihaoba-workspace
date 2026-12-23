import { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeftRight,
  Bell,
  ChevronRight,
  Check,
  CircleHelp,
  FileDown,
  HardDrive,
  Moon,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sun,
  Upload,
  Search,
  FileText,
  ClipboardCheck,
  BookOpen,
  TriangleAlert,
} from 'lucide-react'
import {
  type Overlay,
  hosted,
  useApp,
  useData,
  openPanel,
  close,
  notify,
  mutate,
  backup,
  restore,
  reset,
  download,
} from './store.ts'
import { canSee, canTake, day, sectors, isLive, stamp, date, shortDate, platforms } from './model.ts'
import { aggregate } from './flow.ts'
import { MediaDetail, TaskDetail, Reader } from './details.tsx'
import { AgentPanel } from './agents.tsx'
import { JobPanel } from './scheduler.tsx'
import { OrderPanel, IdeaPanel, Versions } from './planning.tsx'
import { HotPanel } from './intelligence.tsx'
import { MemberPanel, SourceDetail, AccountPanel } from './manage.tsx'
import { Modal, Profile, Empty, SearchBox, CopyButton } from './ui.tsx'

export function alertItems(
  { jobs, tasks, sector, person, byId, events }: ReturnType<typeof useData>,
  work: boolean,
) {
  const items: { key: string; title: string; detail: string; panel?: Overlay; to?: string; time: number }[] =
    []
  if (!work)
    for (const j of jobs.filter((j) => !!j.error && !j.finished && !j.schedule?.cancelled)) {
      items.push({
        key: 'error' + j.id + j.schedule?.attempts,
        title: '生产异常',
        detail: j.error!,
        panel: { kind: 'job', id: j.id },
        time: j.updated,
      })
    }
  if (!work)
    for (const l of events.filter((e) => e.key?.startsWith('daily-') && e.at >= day())) {
      items.push({ key: l.id, title: l.what, detail: l.detail || '', panel: { kind: 'report' }, time: l.at })
    }
  if (work && person.role === '发布人员')
    for (const e of events.filter(
      (e) => e.at >= day() && (e.key?.startsWith('notice-') || e.key?.startsWith('evening-')),
    )) {
      const mine = tasks.filter((t) => t.owner === person.id && t.status === 'posting').length
      items.push({
        key: e.id + person.id,
        title: e.what,
        detail: mine
          ? '你有 ' + mine + ' 份已核对内容，请按账号排期发布并登记。'
          : '去素材专区领取今天需要的内容。',
        time: e.at,
        to: mine ? '/work/today?stage=posting' : '/work/today',
      })
    }
  for (const t of tasks) {
    const m = byId.get(t.mid)!
    if (
      (!work && !t.issue && !t.warned) ||
      (work && !(t.owner === person.id && (t.status !== 'published' || !t.feedback)))
    )
      continue
    items.push({
      key: sector + (work ? person.id : 'admin') + t.id + t.log.length,
      title: t.warned
        ? '占用超时，请确认进度'
        : t.issue
          ? '任务异常'
          : t.published
            ? '效果待反馈'
            : isLive(m)
              ? '待使用直播提纲'
              : t.status === 'posting' && t.due - Date.now() < 3600000
                ? '即将到期，请登记发布'
                : '发布任务待处理',
      detail: m.title,
      panel: { kind: 'task', id: t.id },
      time: t.log.at(-1)?.at || t.created,
    })
  }
  return items.sort((a, b) => b.time - a.time).slice(0, 20)
}
function Notifications({ work }: { work: boolean }) {
  const nav = useNavigate()
  const model = useData(),
    items = alertItems(model, work)
  async function read(k: string[]) {
    return mutate((d) => {
      d.read = Array.from(new Set([...d.read, ...k])).slice(-500)
    })
  }
  return (
    <Modal
      title="消息通知"
      side
      footer={
        <button className="btn" onClick={() => read(items.map((x) => x.key))}>
          <Check />
          全部标为已读
        </button>
      }
    >
      {items.map((i) => (
        <button
          className="notice-row"
          key={i.key}
          onClick={() => {
            void read([i.key])
            if (i.to) {
              close()
              nav(i.to)
            } else if (i.panel) openPanel(i.panel)
          }}
        >
          <div className="between">
            <strong>
              {!model.db.read.includes(i.key) && <em />}
              {i.title}
            </strong>
            <span className="hint">{stamp(i.time)}</span>
          </div>
          <p>{i.detail}</p>
        </button>
      ))}
      {!items.length && <Empty title="暂无需要处理的消息" />}
    </Modal>
  )
}
function GlobalSearch({ work }: { work: boolean }) {
  const [q, set] = useState('')
  const { media, tasks, sources, person, byId, blocked } = useData()
  const check = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase())
  const list = media.filter(
    (m) =>
      (!work || (m.status === 'approved' && !blocked.has(m.id) && canSee(m, person))) &&
      check(m.title + m.body + m.platform),
  )
  const jobs = tasks.filter((t) => {
    const m = byId.get(t.mid)!
    return (
      (!work || t.owner === person.id || (t.status === 'open' && !blocked.has(m.id) && canTake(m, person))) &&
      check(m.title + t.accountName + m.platform)
    )
  })
  const refs = work ? [] : sources.filter((s) => check(s.name + s.note))
  return (
    <Modal title="全局搜索">
      <SearchBox
        value={q}
        onChange={set}
        placeholder={work ? '搜索任务、素材' : '输入标题、平台、账号或知识库关键词'}
        autoFocus
      />
      <div className="search-results">
        {!!jobs.length && <h4>任务 · {jobs.length}</h4>}
        {jobs.slice(0, 5).map((t) => (
          <button key={t.id} className="item-row" onClick={() => openPanel({ kind: 'task', id: t.id })}>
            <ClipboardCheck />
            <span>{byId.get(t.mid)?.title}</span>
            <small>{t.accountName}</small>
            <ChevronRight />
          </button>
        ))}
        {!!list.length && <h4>素材 · {list.length}</h4>}
        {list.slice(0, 6).map((m) => (
          <button
            key={m.id}
            className="item-row"
            onClick={() => openPanel({ kind: 'media', id: m.id, preview: work })}
          >
            <FileText />
            <span>{m.title}</span>
            <small>{m.platform}</small>
            <ChevronRight />
          </button>
        ))}
        {!!refs.length && <h4>信源与知识 · {refs.length}</h4>}
        {refs.slice(0, 6).map((s) => (
          <button key={s.id} className="item-row" onClick={() => openPanel({ kind: 'source', id: s.id })}>
            <BookOpen />
            <span>{s.name}</span>
            <ChevronRight />
          </button>
        ))}
        {!list.length && !jobs.length && !refs.length && (
          <Empty title="没有找到相关内容" sub="请换个关键词，或切换业务线后再搜索。" />
        )}
      </div>
    </Modal>
  )
}
function ProfileMenu({ work, roles }: { work: boolean; roles: boolean }) {
  const { person, people, sector } = useData(),
    nav = useNavigate(),
    choose = useApp((s) => s.choose),
    theme = useApp((s) => s.theme),
    toggle = useApp((s) => s.toggleTheme)
  const back = () => {
    nav(work ? '/admin/schedule' : '/work/today')
    close()
  }
  return (
    <Modal small title={roles ? '切换演示成员' : '个人菜单'}>
      {!roles ? (
        <>
          <div className="profile-title">
            <Profile member={person} admin={!work} />
            <div>
              <h2>{work ? person.name : '管理员'}</h2>
              <span className="subtle">
                {sectors[sector]} · {work ? person.role : '运营负责人'} · 本地演示
              </span>
            </div>
          </div>
          <button className="item-row" onClick={back}>
            <ArrowLeftRight />
            <span>切换至{work ? '管理端' : '用户端'}</span>
            <ChevronRight />
          </button>
          {work && (
            <button className="item-row" onClick={() => openPanel({ kind: 'roles' })}>
              <ShieldCheck />
              <span>切换演示成员</span>
              <ChevronRight />
            </button>
          )}
          <button className="item-row" onClick={toggle}>
            {theme === 'dark' ? <Sun /> : <Moon />}
            <span>切换到{theme === 'dark' ? '日间' : '夜间'}模式</span>
            <ChevronRight />
          </button>
          <button className="item-row" onClick={() => openPanel({ kind: 'search' })}>
            <Search />
            <span>全局搜索</span>
            <ChevronRight />
          </button>
          <button className="item-row" onClick={() => openPanel({ kind: 'notifications' })}>
            <Bell />
            <span>消息通知</span>
            <ChevronRight />
          </button>
          {!work && (
            <button className="item-row" onClick={() => openPanel({ kind: 'settings' })}>
              <Settings2 />
              <span>工作台设置</span>
              <ChevronRight />
            </button>
          )}
          <button className="item-row" onClick={() => openPanel({ kind: 'help' })}>
            <CircleHelp />
            <span>使用帮助</span>
            <ChevronRight />
          </button>
        </>
      ) : (
        <>
          <div className="note">
            <ShieldCheck />
            按当前业务线切换岗位，演示不同成员的任务和可用素材。
          </div>
          {people.map((p) => (
            <button
              className="item-row"
              key={p.id}
              onClick={() => {
                choose(p.id)
                nav('/work/today')
              }}
            >
              <Profile member={p} />
              <strong>{p.name}</strong>
              <small>{p.role}</small>
              {person.id === p.id ? <Check /> : <ChevronRight />}
            </button>
          ))}
        </>
      )}
    </Modal>
  )
}
function Settings() {
  const theme = useApp((s) => s.theme),
    toggle = useApp((s) => s.toggleTheme)
  const ref = useRef<HTMLInputElement>(null)
  const [confirm, set] = useState<File | 'demo' | null>(null),
    [busy, wait] = useState(false)
  const { db } = useData()
  const nav = useNavigate()
  async function run(c: 'backup' | 'replace') {
    wait(true)
    try {
      if (c === 'backup') {
        await backup()
        notify('备份已导出，请妥善保存')
      } else if (confirm) {
        if (confirm === 'demo') await reset()
        else await restore(confirm)
        nav('/admin/overview')
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : '操作未完成', true)
    } finally {
      wait(false)
    }
  }
  return (
    <Modal title="工作台设置" side>
      {confirm ? (
        <div className="stack">
          <div className="note warn">
            <TriangleAlert />
            此操作会替换本机两条业务线中的全部资料、任务与附件。建议先导出备份。
          </div>
          <p>
            {confirm === 'demo' ? '要恢复初始示例数据吗？' : '要从「' + confirm.name + '」恢复本地备份吗？'}
          </p>
          <div className="actions">
            <button className="btn" onClick={() => set(null)}>
              取消
            </button>
            <button className="btn" disabled={busy} onClick={() => run('backup')}>
              先导出备份
            </button>
            <button disabled={busy} className="btn red" onClick={() => run('replace')}>
              确认替换数据
            </button>
          </div>
        </div>
      ) : (
        <>
          <h3>外观模式</h3>
          <div className="themes">
            {(['light', 'dark'] as const).map((k) => (
              <button
                key={k}
                aria-pressed={theme === k}
                onClick={() => {
                  if (theme !== k) toggle()
                }}
              >
                {k === 'light' ? <Sun /> : <Moon />}
                {k === 'light' ? '日间' : '夜间'}
              </button>
            ))}
          </div>
          <h3>本地数据</h3>
          <div className="note">
            <HardDrive />
            {hosted ? '本机服务已保存' : '当前浏览器已保存'} {db.media.length} 份素材和 {db.tasks.length}{' '}
            条发布与直播任务。
            {hosted
              ? '数据库与离线版各自独立，切换前可导出备份。'
              : '清除站点数据后无法找回，请提前导出备份。'}
          </div>
          <button className="item-row" disabled={busy} onClick={() => run('backup')}>
            <FileDown />
            <span>导出完整备份</span>
            <small>ZIP · 含附件</small>
            <ChevronRight />
          </button>
          <button className="item-row" disabled={busy} onClick={() => ref.current?.click()}>
            <Upload />
            <span>导入本地备份</span>
            <ChevronRight />
          </button>
          <input
            ref={ref}
            type="file"
            hidden
            accept=".zip"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) set(f)
              e.target.value = ''
            }}
          />
          <button className="item-row danger" onClick={() => set('demo')}>
            <RotateCcw />
            <span>重置演示工作区</span>
            <ChevronRight />
          </button>
          <div className="divider" />
          <p className="subtle">
            当前为本机演示版。岗位切换用于预览分工，不提供真实身份认证。素材由本地模板生成，未连接模型、外部平台及云端存储。
          </p>
        </>
      )}
    </Modal>
  )
}
function Help({ work }: { work: boolean }) {
  const nav = useNavigate()
  const how = [
    ['查看生产链路', '从市场情报到共享母稿，由四个平台运营岗分别制作图文和视频。', '/admin/agents'],
    ['查看自动计划', '在调度中心核对今日任务，点击任务查看依赖或调整时间。', '/admin/schedule'],
    ['创建排期', '选题池按评分排列，未评分选题也能由员工自主制作。', '/admin/ideas'],
    ['分发母稿', '选择平台和内容形式，也可按自动规则批量制作。', '/admin/briefs'],
    [
      '查看成品',
      '点击任意成品打开独立页面。先预览，再用发布人员身份领取。直播按场次单独管理。',
      '/admin/matrix',
    ],
    ['自主领取', '切到用户端，选择平台领取，核对后方可登记发布。主播可认领直播场次。', '/work/today'],
    [
      '登记实际结果',
      '在我的工作取用素材。手动发布后再登记时间。凭证默认选填，若已启用必填规则，请填写链接或上传截图。',
      '/work/today',
    ],
    ['回填效果', '在我的记录补录咨询总数、有效咨询数与问题，未知时先留空。', '/work/history'],
    ['复盘渠道效果', '查看发布和反馈覆盖情况，按渠道与账号筛选并导出。', '/admin/results'],
  ]
  return (
    <Modal side title="工作台使用帮助">
      <div className="note">
        <CircleHelp />
        {work
          ? '用户端支持切换演示成员。发布、销售与主播可见范围不同。'
          : '管理端和用户端共用本机数据。点击任一步即可前往相应页面。'}
      </div>
      {how.map(([label, text, path], i) => (
        <button
          className="help-row"
          key={label}
          onClick={() => {
            close()
            nav(path)
          }}
        >
          <b>{i + 1}</b>
          <span>
            <strong>{label}</strong>
            {text}
          </span>
          <ChevronRight />
        </button>
      ))}
      <p className="hint">首期演示不会对外发布。请仅使用脱敏数据，勿填写真实个人敏感信息。</p>
    </Modal>
  )
}
function Report() {
  const { tasks, sector, byId, media } = useData(),
    today = tasks.filter((t) => t.published && t.published >= day())
  const lines = platforms.map((p) => {
    const c = aggregate(today.filter((t) => byId.get(t.mid)?.platform === p))
    return (
      p +
      '　' +
      (p === '抖音直播' ? '使用 ' + c.published + ' 场' : '发布 ' + c.published + ' 条') +
      '　已反馈 ' +
      c.filled +
      ' 条　有效咨询 ' +
      (c.filled ? c.valid + ' 条' : '待反馈')
    )
  })
  const msg = [
    '吉号吧 · ' + sectors[sector] + ' · 今日简报',
    shortDate(Date.now()),
    '',
    ...lines,
    '',
    '待核对 ' +
      media.filter((m) => m.status === 'review').length +
      ' 份，待领取 ' +
      tasks.filter((t) => t.status === 'open').length +
      ' 条。',
    '待登记 ' +
      tasks.filter((t) => t.status === 'posting').length +
      ' 条，待反馈 ' +
      today.filter((t) => !t.feedback).length +
      ' 条。',
    '',
    '按当前业务线的本地演示记录汇总。未反馈的任务不计入有效咨询。',
  ].join('\n')
  return (
    <Modal
      title="今日简报"
      footer={
        <>
          <CopyButton text={msg}>复制简报</CopyButton>
          <button
            className="btn primary"
            onClick={() =>
              download(
                new Blob([msg], { type: 'text/plain;charset=utf-8' }),
                '吉号吧简报-' + date(Date.now(), true) + '.txt',
              )
            }
          >
            <FileDown />
            下载简报
          </button>
        </>
      }
    >
      <div className="formatted report-text">{msg}</div>
    </Modal>
  )
}
function ShowBrief({ id, work }: { id: string; work: boolean }) {
  const nav = useNavigate()
  useEffect(() => {
    close()
    nav((work ? '/work/ideas' : '/admin') + '/briefs/' + encodeURIComponent(id))
  }, [id, work, nav])
  return null
}
export function Panels({ work }: { work: boolean }) {
  const panel = useApp((s) => s.panel)
  if (!panel) return null
  switch (panel.kind) {
    case 'job':
      return <JobPanel id={panel.id} work={work} />
    case 'order':
      return <OrderPanel key={panel.ideaId || panel.briefId || panel.channel} {...panel} work={work} />
    case 'hot':
      return <HotPanel key={panel.id} id={panel.id} create={panel.create} />
    case 'idea':
      return <IdeaPanel id={panel.id} work={work} />
    case 'brief':
      return <ShowBrief id={panel.id} work={work} />
    case 'matrix':
      return <Versions ids={panel.ids} />
    case 'media':
      return <MediaDetail key={panel.id} id={panel.id} work={work} />
    case 'task':
      return <TaskDetail key={panel.id} id={panel.id} work={work} action={panel.action} />
    case 'source':
      return <SourceDetail key={panel.id || panel.originTask} id={panel.id} originTask={panel.originTask} />
    case 'member':
      return <MemberPanel id={panel.id} />
    case 'account':
      return <AccountPanel id={panel.id} />
    case 'agent':
      return <AgentPanel key={panel.bot} bot={panel.bot} />
    case 'report':
      return <Report />
    case 'reader':
      return <Reader m={panel.media} onClose={close} />
    case 'notifications':
      return <Notifications work={work} />
    case 'profile':
    case 'roles':
      return <ProfileMenu work={work} roles={panel.kind === 'roles'} />
    case 'settings':
      return <Settings />
    case 'search':
      return <GlobalSearch work={work} />
    case 'help':
      return <Help work={work} />
  }
}
