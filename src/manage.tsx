import { useState, useRef } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import {
  BookOpenText,
  Plus,
  FileText,
  CircleHelp,
  ExternalLink,
  PenLine,
  Check,
  ChevronRight,
  FileUp,
  Download,
  Sparkles,
} from 'lucide-react'
import { roles, platforms, sourceKinds, sectors, uid, stamp } from './model.ts'
import type { SourceKind, Sector, Member, Account, Source, Role, Platform } from './model.ts'
import { useData, openPanel, close, mutate, notify, getFile, putFile, download } from './store.ts'
import { setProductState } from './planner.ts'
import { saveMember } from './flow.ts'
import {
  PageTitle,
  Empty,
  Modal,
  SearchBox,
  PlatformTag,
  Select,
  Profile,
  MediaLine,
  LinkOut,
  Tabs,
  useFilters,
} from './ui.tsx'
export function Sources({ products = false }: { products?: boolean }) {
  const { sources: all, media } = useData()
  const sources = all.filter((s) => (s.kind === '企业商品') === products)
  const { get, set } = useFilters()
  const selected = products ? '' : get('kind'),
    q = get('q')
  const list = sources.filter(
    (s) => (!selected || s.kind === selected) && (s.name + s.note).toLowerCase().includes(q.toLowerCase()),
  )
  const iconMap = { 企业商品: BookOpenText, 客户常问: CircleHelp, 历史案例: FileText, 外部参考: ExternalLink }
  return (
    <>
      <PageTitle
        title={products ? '商品与号源' : '企业知识库'}
        meta={'共 ' + sources.length + ' 条' + (products ? '商品' : '资料')}
      >
        <button className="btn primary" onClick={() => openPanel({ kind: 'source' })}>
          <Plus />
          {products ? '添加商品' : '添加资料'}
        </button>
      </PageTitle>
      <div className="filters source-tabs">
        {!products && (
          <Tabs
            values={[
              ['', '全部资料'],
              ...sourceKinds.filter((n) => n !== '企业商品').map((n) => [n, n] as [string, string]),
            ]}
            compact
            value={selected}
            onChange={(v) => set('kind', v)}
          />
        )}
        <SearchBox value={q} onChange={(v) => set('q', v)} placeholder="搜索标题和资料内容" />
      </div>
      <div className="source-grid">
        {list.map((s) => {
          const Icon = iconMap[s.kind],
            color = ['blue', 'orange', 'purple', 'green'][sourceKinds.indexOf(s.kind)]
          return (
            <button
              key={s.id}
              className={'panel source-card ' + color}
              onClick={() => openPanel({ kind: 'source', id: s.id })}
            >
              <div className="between">
                <div className="eyebrow">
                  <i>
                    <Icon />
                  </i>
                  {s.kind}
                </div>
                <span className={'tag ' + (s.offShelf ? 'revise' : s.verified ? 'approved' : 'draft')}>
                  {s.offShelf
                    ? '已下架'
                    : s.verified
                      ? '已确认'
                      : s.kind === '外部参考'
                        ? '仅供参考'
                        : '待核实'}
                </span>
              </div>
              <h3>{s.name}</h3>
              <p>{s.note}</p>
              <div className="between">
                <span>{stamp(s.time)}</span>
                <span>
                  关联 {media.filter((m) => m.sourceIds.includes(s.id)).length} 份素材 <ChevronRight />
                </span>
              </div>
            </button>
          )
        })}
      </div>
      {!list.length && <Empty title="没有匹配的资料" />}
    </>
  )
}
export function SourceDetail({ id, originTask }: { id?: string; originTask?: string }) {
  const { sources, sector, media, tasks, byId } = useData(),
    nav = useNavigate()
  const products = useLocation().pathname === '/admin/products'
  const original = sources.find((s) => s.id === id)
  const related = tasks.find((t) => t.id === (original?.originTask || originTask))
  const [confirmState, ask] = useState(false)
  const [editing, setEdit] = useState(!original),
    [kind, type] = useState<SourceKind>(original?.kind || (related || !products ? '客户常问' : '企业商品'))
  const [name, title] = useState(original?.name || ''),
    [note, write] = useState(original?.note || related?.feedback?.note || ''),
    [url, link] = useState(original?.url || '')
  const [ok, verify] = useState(original?.verified || false),
    [file, upload] = useState<File>()
  const [busy, lock] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)
  const matches = media.filter((m) => m.sourceIds.includes(id || ''))
  const unfinished = new Set(tasks.filter((t) => t.published).map((t) => t.mid))
  const count = matches.filter((m) => !unfinished.has(m.id) && m.status !== 'draft').length
  if (original && confirmState)
    return (
      <Modal
        title={original.offShelf ? '恢复商品' : '商品下架'}
        small
        footer={
          <>
            <button className="btn" onClick={() => ask(false)}>
              取消
            </button>
            <button
              className={'btn ' + (original.offShelf ? 'primary' : 'red')}
              onClick={async () => {
                const next = !original.offShelf
                if (
                  await mutate(
                    (d) => setProductState(d, original.id, next),
                    next ? '已下架，相关生产与领取已暂停' : '已恢复，相关任务继续按排期执行',
                  )
                )
                  ask(false)
              }}
            >
              {original.offShelf ? '确认恢复' : '确认下架'}
            </button>
          </>
        }
      >
        <h3>{original.name}</h3>
        <p className="subtle">
          {original.offShelf
            ? '请先核实商品仍有效。恢复后相关内容将重新开放。'
            : '将暂停相关生产、领取和发布登记，保留现有领取人、已发布记录及已开播场次。'}{' '}
          涉及 {count} 份尚未发布的内容。
        </p>
      </Modal>
    )
  async function save() {
    if (busy) return
    if (!name.trim() || !note.trim()) return notify('请填写资料名称和内容摘要', true)
    if (url.trim() && !/^https?:\/\/[^\s/]+/i.test(url))
      return notify('来源网址应以 http 或 https 开头', true)
    lock(true)
    const item = file ? putFile(file) : undefined
    const input: Source = {
      id: original?.id || uid(),
      sector,
      kind,
      name: name.trim(),
      note: note.trim(),
      url: url.trim(),
      verified: kind !== '外部参考' && ok,
      offShelf: original?.offShelf,
      time: Date.now(),
      file: item?.id ?? original?.file,
      filename: file?.name ?? original?.filename,
      originTask: related?.id,
    }
    if (
      await mutate(
        (db) => {
          if (
            input.originTask &&
            db.sources.some((s) => s.originTask === input.originTask && s.id !== input.id)
          )
            throw Error('这条反馈已经收录，请重新打开查看')
          if (original) {
            const idx = db.sources.findIndex((s) => s.id === original.id)
            if (idx === -1 || db.sources[idx].time !== original.time) throw Error('资料已更新，请重新打开')
            db.sources[idx] = input
          } else db.sources.unshift(input)
        },
        '参考资料已保存',
        item?.files,
      )
    )
      close()
    lock(false)
  }
  return (
    <Modal
      title={
        kind === '企业商品'
          ? editing
            ? original
              ? '编辑商品'
              : '添加商品'
            : '商品详情'
          : editing
            ? original
              ? '编辑资料'
              : '添加资料'
            : '资料详情'
      }
      side={!editing}
      footer={
        editing ? (
          <>
            <button className="btn" onClick={() => (original ? setEdit(false) : close())}>
              取消
            </button>
            <button disabled={busy} className="btn primary" onClick={save}>
              <Check />
              保存资料
            </button>
          </>
        ) : (
          <>
            {original?.kind === '企业商品' && (
              <button className={'btn ' + (original.offShelf ? '' : 'danger')} onClick={() => ask(true)}>
                {original.offShelf ? '恢复商品' : '下架商品'}
              </button>
            )}
            <button className="btn" onClick={() => setEdit(true)}>
              <PenLine />
              编辑资料
            </button>
            <button
              className="btn primary"
              disabled={original?.offShelf}
              onClick={() => {
                close()
                nav('/admin/create?source=' + id)
              }}
            >
              <Sparkles />
              用此资料创作
            </button>
          </>
        )
      }
    >
      {editing ? (
        <div className="stack">
          {related && (
            <div className="note">
              来自「{byId.get(related.mid)?.title}
              」的反馈。请将客户问题写成标题，核对答复并去除个人信息后再勾选确认。
            </div>
          )}
          <label className="field">
            资料分类
            <Select
              label="资料分类"
              disabled={original?.offShelf}
              value={kind}
              onChange={(v) => type(v as SourceKind)}
              options={
                original
                  ? [...sourceKinds]
                  : products
                    ? ['企业商品']
                    : sourceKinds.filter((k) => k !== '企业商品')
              }
            />
          </label>
          <label className="field">
            资料名称
            <input
              maxLength={80}
              value={name}
              placeholder="例如，手机靓号套餐说明"
              onChange={(e) => title(e.target.value)}
            />
          </label>
          <label className="field">
            内容摘要
            <textarea
              rows={6}
              maxLength={5000}
              value={note}
              placeholder="粘贴业务资料、常见问题或对标内容。请先去除敏感信息。"
              onChange={(e) => write(e.target.value)}
            />
          </label>
          <label className="field">
            来源网址（选填）
            <input type="url" value={url} placeholder="https://" onChange={(e) => link(e.target.value)} />
          </label>
          <div className="field">
            原始附件（选填）
            <button className="drop" onClick={() => uploadRef.current?.click()}>
              <FileUp />
              {file?.name || original?.filename || '选择文档、图片或视频，最大 25 MB'}
            </button>
            <input
              type="file"
              hidden
              ref={uploadRef}
              accept="image/png,image/jpeg,image/webp,.pdf,.txt,.csv,.md,.xlsx,.docx,.mp4,.mov"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                if (
                  f.size > 25 * 1024 ** 2 ||
                  !/\.(png|jpg|jpeg|webp|pdf|txt|csv|md|xlsx|docx|mp4|mov)$/i.test(f.name)
                )
                  return notify('请导入 25 MB 以内的文档、图片或视频', true)
                upload(f)
                if (!name) title(f.name.slice(0, 80))
                if (/\.(md|txt|csv)$/i.test(f.name) && !note) write((await f.text()).slice(0, 5000))
              }}
            />
            <span className="hint">TXT、CSV 和 Markdown 可自动填入空白摘要。其他附件只保留原件。</span>
          </div>
          {kind === '外部参考' ? (
            <div className="note warn">同行资料只作选题和表达参考，不能直接作为产品事实。</div>
          ) : (
            <label className="checkline">
              <input type="checkbox" checked={ok} onChange={(e) => verify(e.target.checked)} />
              我已核对资料，可用于业务说明
            </label>
          )}
        </div>
      ) : (
        original && (
          <>
            <div className="meta">
              {original.kind}
              <i />
              {sectors[sector]}
              <i />
              {stamp(original.time)}
            </div>
            <h2 className="form-heading">{original.name}</h2>
            {original.offShelf && (
              <div className="note warn">此商品已下架，关联内容暂不可生产、领取和发布。</div>
            )}
            <p className="formatted source-copy">{original.note}</p>
            {related && (
              <button className="item-row" onClick={() => openPanel({ kind: 'task', id: related.id })}>
                查看原始反馈 · {related.accountName}
                <ChevronRight />
              </button>
            )}
            {original.url && <LinkOut url={original.url}>查看来源</LinkOut>}
            {original.file && (
              <button
                className="inline-action"
                onClick={async () => {
                  try {
                    download(await getFile(original.file!), original.filename || original.name)
                  } catch {
                    notify('找不到原始附件', true)
                  }
                }}
              >
                <Download />
                {original.filename}
              </button>
            )}
            <div className="divider" />
            <h3>关联素材 · {matches.length}</h3>
            {matches.slice(0, 8).map((m) => (
              <MediaLine key={m.id} m={m} />
            ))}
            {!matches.length && <Empty title="还没有关联素材" />}
          </>
        )
      )}
    </Modal>
  )
}
export function Team() {
  const { db, sector, accounts } = useData(),
    { get, set } = useFilters()
  const tab = get('tab', 'people'),
    members = db.members.filter((m) => m.sectors.includes(sector))
  return (
    <>
      <PageTitle title="团队与账号" meta={'当前业务 · ' + sectors[sector]}>
        <button
          className="btn primary"
          onClick={() => openPanel({ kind: tab === 'people' ? 'member' : 'account' })}
        >
          <Plus />
          {tab === 'people' ? '添加成员' : '添加账号'}
        </button>
      </PageTitle>
      <section className="panel table-block">
        <Tabs
          value={tab}
          onChange={(v) => set('tab', v)}
          values={[
            ['people', '团队成员（' + members.length + '）'],
            ['accounts', '平台账号（' + accounts.length + '）'],
          ]}
        />
        <div className="note">发布人员自行核对领取的版本。平台账号仅用于任务登记，无需授权或填写密码。</div>
        {tab === 'people'
          ? members.map((m) => (
              <div className="team-line" key={m.id}>
                <div className="team-user">
                  <Profile member={m} />
                  <b>{m.name}</b>
                </div>
                <span>{m.role}</span>
                <span>{m.sectors.map((k) => sectors[k]).join('、')}</span>
                <span>
                  {m.role === '销售顾问'
                    ? '查看业务资料'
                    : m.role === '合作主播'
                      ? '领取直播任务'
                      : '领取发布任务'}
                </span>
                <span className={'tag ' + (m.active ? 'approved' : 'draft')}>
                  {m.active ? '启用中' : '已停用'}
                </span>
                <button className="btn small" onClick={() => openPanel({ kind: 'member', id: m.id })}>
                  编辑
                </button>
              </div>
            ))
          : accounts.map((a) => (
              <div className="team-line account-line" key={a.id}>
                <b>{a.name}</b>
                <PlatformTag p={a.platform} />
                <span>{sectors[a.sector]}</span>
                <span className={'tag ' + (a.active ? 'approved' : 'draft')}>
                  {a.active ? '启用中' : '已停用'}
                </span>
                <button className="btn small" onClick={() => openPanel({ kind: 'account', id: a.id })}>
                  编辑
                </button>
              </div>
            ))}
      </section>
    </>
  )
}
export function MemberPanel({ id }: { id?: string }) {
  const { sector, db } = useData()
  const original = db.members.find((m) => m.id === id)
  const [m, change] = useState<Member>(
    original || { id: uid(), role: '发布人员', name: '', sectors: [sector], active: true },
  )
  function patch(data: Partial<Member>) {
    change({ ...m, ...data })
  }
  const save = async () => {
    if (await mutate((d) => saveMember(d, { ...m, name: m.name.trim() }), '已保存成员设置')) close()
  }
  return (
    <Modal
      title={id ? '编辑成员' : '添加成员'}
      small
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" onClick={save}>
            保存成员
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          成员姓名
          <input
            value={m.name}
            onChange={(e) => patch({ name: e.target.value })}
            maxLength={20}
            placeholder="请输入姓名或昵称"
          />
        </label>
        <label className="field">
          工作岗位
          <Select
            value={m.role}
            options={[...roles]}
            label="岗位"
            onChange={(v) => patch({ role: v as Role })}
          />
        </label>
        <div className="field">
          业务范围
          <div className="account-checks">
            {(Object.keys(sectors) as Sector[]).map((s) => (
              <label key={s}>
                <input
                  type="checkbox"
                  checked={m.sectors.includes(s)}
                  onChange={(e) =>
                    patch({
                      sectors: e.target.checked ? [...m.sectors, s] : m.sectors.filter((v) => v !== s),
                    })
                  }
                />
                {sectors[s]}
              </label>
            ))}
          </div>
        </div>

        <label className="checkline">
          <input type="checkbox" checked={m.active} onChange={(e) => patch({ active: e.target.checked })} />
          启用此成员
        </label>
      </div>
    </Modal>
  )
}
export function AccountPanel({ id }: { id?: string }) {
  const { sector, accounts } = useData()
  const original = accounts.find((a) => a.id === id)
  const [a, change] = useState<Account>(
    original || { id: uid(), name: '', platform: '小红书', sector, active: true },
  )
  async function save() {
    if (!a.name.trim()) return notify('请填写账号名称', true)
    if (
      await mutate((d) => {
        if (
          d.accounts.some(
            (x) =>
              x.id !== a.id && x.platform === a.platform && x.sector === sector && x.name === a.name.trim(),
          )
        )
          throw Error('此账号名称已存在')
        if (!a.active && d.tasks.some((t) => t.account === a.id && t.status !== 'published'))
          throw Error('此账号还有待完成任务，暂时无法停用')
        const next = { ...a, name: a.name.trim() }
        if (!id) d.accounts.push(next)
        else {
          d.accounts = d.accounts.map((x) => (x.id === id ? next : x))
          d.tasks.forEach((t) => {
            if (t.account === id && t.status !== 'published') t.accountName = next.name
          })
        }
      }, '平台账号已保存')
    )
      close()
  }
  return (
    <Modal
      small
      title={id ? '编辑账号' : '添加平台账号'}
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          <button className="btn primary" onClick={save}>
            保存账号
          </button>
        </>
      }
    >
      <div className="stack">
        <label className="field">
          平台
          <Select
            label="目标平台"
            value={a.platform}
            disabled={!!id}
            onChange={(v) => change({ ...a, platform: v as Platform })}
            options={[...platforms]}
          />
        </label>
        <label className="field">
          账号名称
          <input
            value={a.name}
            onChange={(e) => change({ ...a, name: e.target.value })}
            maxLength={36}
            placeholder="填写用于区分任务的账号名称"
          />
        </label>
        <label className="checkline">
          <input
            type="checkbox"
            checked={a.active}
            onChange={(e) => change({ ...a, active: e.target.checked })}
          />
          启用此账号
        </label>
      </div>
    </Modal>
  )
}
