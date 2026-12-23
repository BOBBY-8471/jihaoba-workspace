import { openItem } from './links.ts'
import { NavStrip } from './scheduler.tsx'
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownToLine, Grid2X2, List, Plus, Play, Image, Radio, MessagesSquare, Star } from 'lucide-react'
import {
  canSee,
  day,
  types,
  isLive,
  kindOf,
  needsClip,
  formatName,
  stamp,
  ratio,
  platforms,
  sectors,
  date,
} from './model.ts'
import { aggregate, favorite } from './flow.ts'
import { Insights } from './overview.tsx'
import { useData, openPanel, download, notify, mutate } from './store.ts'
import { Thumbnail } from './posters.tsx'
import {
  ChannelSelect,
  CopyButton,
  Empty,
  MediaLine,
  More,
  PageTitle,
  PlatformTag,
  SearchBox,
  SectionTitle,
  Select,
  StateTag,
  Tabs,
  useFilters,
  usePage,
} from './ui.tsx'
export function Library({ staff = false }: { staff?: boolean }) {
  const { media, person, taskMap, blocked } = useData(),
    nav = useNavigate()
  const { get, set, reset } = useFilters(),
    q = get('q').toLowerCase(),
    format = get('type'),
    p = get('platform'),
    status = get('status'),
    view = get('view', 'grid')
  const kind = get('kind', status === 'draft' ? 'draft' : 'all')
  const allowed = staff
    ? media.filter((m) => m.status === 'approved' && !blocked.has(m.id) && canSee(m, person))
    : media.filter((m) =>
        kind === 'draft'
          ? m.status === 'draft'
          : (kind === 'all' || kindOf(m) === kind) && m.status !== 'draft',
      )
  const when = (m: (typeof media)[number]) => taskMap.get(m.id)?.created || m.created
  const dayKey = (m: (typeof media)[number]) => date(when(m), true)
  const show = (m: (typeof media)[number]) =>
    !staff && !isLive(m) && taskMap.has(m.id)
      ? openItem(m.id)
      : openPanel({ kind: 'media', id: m.id, preview: staff })
  const matched = allowed.filter(
    (m) =>
      (staff || !get('date') || dayKey(m) === get('date')) &&
      (!p || m.platform === p) &&
      (!status || (status === 'ready' ? taskMap.get(m.id)?.status === 'open' : m.status === status)) &&
      (!format || m.format === format) &&
      (m.title + ' ' + m.body).toLowerCase().includes(q),
  )
  if (!staff) matched.sort((a, b) => when(b) - when(a))
  const days = [...new Set(matched.map(dayKey))]
  const { slice: dates, pager } = usePage(staff ? ['all'] : days, 5)
  return (
    <>
      <PageTitle title={staff ? '素材库' : '素材中心'} meta={<>共 {matched.length} 份</>}>
        {!staff && (
          <button className="btn primary" onClick={() => nav('/admin/create')}>
            <Plus />
            新建创作
          </button>
        )}
      </PageTitle>
      {!staff && (
        <NavStrip
          value={kind}
          tabs={[
            ['all', '全部素材', Grid2X2],
            ['image', '图文素材', Image],
            ['video', '视频素材', Play],
            ['live', '直播资料', Radio],
            ['draft', '草稿箱', Grid2X2],
          ]}
          select={(v) => nav('/admin/assets?kind=' + v)}
        />
      )}
      {!staff && (
        <div className="archive-tools">
          <span>按入库日期归档，未入库的素材按创建日期显示</span>
          <label>
            指定日期{' '}
            <input
              type="date"
              aria-label="归档日期"
              value={get('date')}
              onChange={(e) => set('date', e.target.value)}
            />
          </label>
          {get('date') && (
            <button className="text-btn" onClick={() => set('date', '')}>
              全部日期
            </button>
          )}
        </div>
      )}
      <div className="filters library-filters">
        <SearchBox placeholder="搜索标题或正文" value={get('q')} onChange={(v) => set('q', v)} />
        <ChannelSelect value={p} onChange={(v) => set('platform', v)} />
        <Select
          label="素材类型"
          value={format}
          onChange={(v) => set('type', v)}
          options={[['', '全部类型'], ...types]}
        />
        {!staff && kind !== 'draft' && (
          <Select
            label="素材状态"
            value={status}
            onChange={(v) => set('status', v)}
            options={[
              ['', '全部状态'],
              ['producing', '生产中'],
              ['ready', '可领取'],
              ['review', '待核对'],
              ['revise', '返工中'],
              ['approved', '已核对'],
            ]}
          />
        )}
        <div className="view-toggle">
          <button aria-pressed={view === 'grid'} aria-label="卡片视图" onClick={() => set('view', 'grid')}>
            <Grid2X2 />
          </button>
          <button aria-pressed={view === 'list'} aria-label="列表视图" onClick={() => set('view', 'list')}>
            <List />
          </button>
        </div>
      </div>
      {!matched.length ? (
        <div className="panel">
          <Empty title="没有符合条件的素材">
            <button className="btn" onClick={() => (staff ? reset() : nav('/admin/assets?kind=' + kind))}>
              清空筛选
            </button>
          </Empty>
        </div>
      ) : (
        dates.map((key) => {
          const slice = staff ? matched : matched.filter((m) => dayKey(m) === key)
          const content =
            view === 'grid' ? (
              <div className="assets-grid">
                {slice.map((m) => (
                  <button key={m.id} className="asset panel" onClick={() => show(m)}>
                    <div className="art-frame">
                      <Thumbnail cover={m.cover} />
                      {!staff && <StateTag state={m.status} />}
                      <span className="art-detail">
                        {m.bot === 3 ? <Play /> : isLive(m) ? <Radio /> : <Image />}
                        {m.video?.sample ? '模板样片' : needsClip(m) ? '脚本待拍' : formatName(m)}
                      </span>
                    </div>
                    <div className="asset-body">
                      <strong title={m.title}>{m.title}</strong>
                      <div className="between">
                        <PlatformTag p={m.platform} />
                        <span className="hint">{stamp(when(m))}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="panel assets-list">
                {slice.map((m) => (
                  <MediaLine
                    key={m.id}
                    m={m}
                    action="预览"
                    onClick={() => show(m)}
                    info={staff ? stamp(m.updated) : <StateTag state={m.status} />}
                  />
                ))}
              </div>
            )
          return staff ? (
            content
          ) : (
            <details open={key === dates[0] || slice.length <= 8} key={key} className="asset-day">
              <summary>
                <b>{key.replaceAll('-', ' / ')}</b>
                <span>{slice.length} 份</span>
                <small>
                  图文 {slice.filter((m) => kindOf(m) === 'image').length}　视频{' '}
                  {slice.filter((m) => kindOf(m) === 'video').length}　直播 {slice.filter(isLive).length}
                </small>
              </summary>
              {content}
            </details>
          )
        })
      )}
      {pager}
    </>
  )
}
export function Sales({ page }: { page: string }) {
  const { media, person, sources, sector, blocked } = useData(),
    nav = useNavigate()
  const { get, set, reset } = useFilters(),
    q = get('q').toLowerCase(),
    kind = get('kind')
  const saved = person.favorites || [],
    home = page === 'today',
    stars = page === 'history'
  const faq = sources.filter(
    (s) =>
      s.verified &&
      !s.offShelf &&
      (s.kind === '客户常问' || s.kind === '企业商品') &&
      (s.name + s.note).toLowerCase().includes(q) &&
      (!kind || kind === s.kind) &&
      (!stars || saved.includes(s.id)),
  )
  faq.sort(
    (a, b) =>
      +saved.includes(b.id) - +saved.includes(a.id) ||
      +(a.kind === '企业商品') - +(b.kind === '企业商品') ||
      b.time - a.time,
  )
  const list = media.filter(
    (m) =>
      m.status === 'approved' && !blocked.has(m.id) && canSee(m, person) && m.title.toLowerCase().includes(q),
  )
  const limit = home && !q ? 2 : faq.length
  const { slice, pager } = usePage(faq.slice(0, limit), 8)
  return (
    <>
      <PageTitle
        title={home ? '我的工作' : stars ? '我的收藏' : '业务问答'}
        meta={person.name + ' · ' + sectors[sector]}
      >
        {home && (
          <button className="btn primary" onClick={() => nav('/work/tasks')}>
            <MessagesSquare />
            全部问答
          </button>
        )}
      </PageTitle>
      <div className="filters faq-tools">
        {home ? (
          <h2>常用答复</h2>
        ) : (
          <Tabs
            compact
            value={kind}
            onChange={(v) => set('kind', v)}
            values={[
              ['', '全部'],
              ['客户常问', '客户常问'],
              ['企业商品', '企业商品'],
            ]}
          />
        )}
        <SearchBox value={get('q')} onChange={(v) => set('q', v)} placeholder="查找客户问题或产品资料" />
      </div>
      <div className="qa-grid">
        {slice.map((s) => {
          const pinned = saved.includes(s.id)
          return (
            <section className="panel item-pad qa-card" key={s.id}>
              <div className="between">
                <span className="eyebrow">
                  <MessagesSquare />
                  {s.kind}
                </span>
                <button
                  className="iconbtn"
                  aria-pressed={pinned}
                  aria-label={(pinned ? '取消收藏' : '收藏') + s.name}
                  title={pinned ? '取消收藏' : '收藏答复'}
                  onClick={() =>
                    mutate((d) => favorite(d, person.id, s.id), pinned ? '已取消收藏' : '已加入我的收藏')
                  }
                >
                  <Star fill={pinned ? 'currentColor' : 'none'} />
                </button>
              </div>
              <h3>{s.name}</h3>
              <p>{s.note}</p>
              <div className="between">
                <span className="hint">{stamp(s.time)} 更新</span>
                <CopyButton text={s.note}>复制答复</CopyButton>
              </div>
            </section>
          )
        })}
      </div>
      {!faq.length && (
        <section className="panel worker-next">
          <Empty title={stars && !q && !kind ? '还没有收藏的答复' : '没有匹配的业务资料'}>
            {q || kind ? (
              <button className="btn" onClick={reset}>
                清空筛选
              </button>
            ) : (
              stars && (
                <button className="btn" onClick={() => nav('/work/tasks')}>
                  浏览业务问答
                </button>
              )
            )}
          </Empty>
        </section>
      )}
      {pager}
      {home && (
        <section className="panel item-pad worker-next">
          <SectionTitle title="可用销售素材">
            <More to="/work/assets" />
          </SectionTitle>
          {list.slice(0, 5).map((m) => (
            <MediaLine
              key={m.id}
              m={m}
              onClick={() => openPanel({ kind: 'media', id: m.id, preview: true })}
            />
          ))}
          {!list.length && <Empty title="没有匹配的内容" />}
        </section>
      )}
    </>
  )
}
function csvCell(x: string | number) {
  const val = String(x)
  return '"' + (/^[\s]*[=+@-]/.test(val) ? "'" : '') + val.replaceAll('"', '""') + '"'
}
export function Results() {
  const { tasks, byId, sector, accounts } = useData()
  const { get, set } = useFilters()
  const range = ['1', '7', '14', '30'].includes(get('range')) ? get('range') : '7'
  const mode = get('mode', 'post'),
    live = mode === 'live',
    channel = live ? '抖音直播' : get('platform')
  const acc = get('account'),
    currentDay = day()
  const nav = useNavigate()
  const rows = useMemo(
    () =>
      tasks
        .filter(
          (t) =>
            t.published &&
            t.published >= day(currentDay, 1 - Number(range)) &&
            isLive(byId.get(t.mid)!) === live &&
            (!channel || byId.get(t.mid)!.platform === channel) &&
            (!acc || t.account === acc),
        )
        .sort((a, b) => b.published! - a.published!),
    [tasks, range, byId, channel, live, acc, currentDay],
  )
  const stats = aggregate(rows)
  const { slice, pager } = usePage(rows, 8)
  const goes = (p: string, a = '') =>
    nav('/admin/results?' + new URLSearchParams({ mode, range, platform: p, account: a }).toString())
  const items = channel
    ? accounts
        .filter((a) => a.platform === channel && (!acc || a.id === acc))
        .map((a) => ({ name: a.name, stat: aggregate(rows.filter((t) => t.account === a.id)), key: a.id }))
    : platforms
        .filter((p) => p !== '抖音直播')
        .map((p) => ({
          name: p,
          stat: aggregate(rows.filter((t) => byId.get(t.mid)!.platform === p)),
          key: '',
        }))
  function exportCSV() {
    const lines = [
      ['业务', '平台', '账号', '内容', '登记时间', '咨询', '有效咨询', '客户常问'],
      ...rows.map((t) => {
        const m = byId.get(t.mid)!
        return [
          sectors[sector],
          m.platform,
          t.accountName,
          m.title,
          date(t.published!, true) + ' ' + new Date(t.published!).toTimeString().slice(0, 5),
          t.feedback?.total ?? '',
          t.feedback?.valid ?? '',
          t.feedback?.note || '',
        ]
      }),
    ]
    download(
      new Blob(['\uFEFF' + lines.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
      '吉号吧-' + sectors[sector] + (live ? '-直播' : '-发布') + '复盘-' + date(Date.now(), true) + '.csv',
    )
    notify('已导出当前筛选范围的明细')
  }
  return (
    <>
      <PageTitle title="效果复盘">
        <button className="btn" onClick={exportCSV} disabled={!rows.length}>
          <ArrowDownToLine />
          导出明细
        </button>
        <button className="btn primary" onClick={() => openPanel({ kind: 'report' })}>
          今日简报
        </button>
      </PageTitle>
      <div className="filters results-filters">
        <Tabs
          compact
          values={[
            ['post', '内容发布'],
            ['live', '直播使用'],
          ]}
          value={mode}
          onChange={(m) => nav('/admin/results?mode=' + m + '&range=' + range)}
        />
        <Select
          label="复盘时间"
          value={range}
          onChange={(v) => set('range', v)}
          options={[
            ['1', '今天'],
            ['7', '近 7 天'],
            ['14', '近 14 天'],
            ['30', '近 30 天'],
          ]}
        />
        {!live && (
          <Select
            label="渠道"
            value={channel}
            onChange={(p) => goes(p)}
            options={[['', '全部渠道'], ...platforms.filter((p) => p !== '抖音直播')]}
          />
        )}
        {channel && (
          <Select
            label="目标账号"
            value={acc}
            onChange={(v) => goes(channel, v)}
            options={[
              ['', '全部账号'],
              ...accounts
                .filter((a) => a.platform === channel)
                .map((a) => [a.id, a.name] as [string, string]),
            ]}
          />
        )}
      </div>
      <div className="metrics results-metrics">
        {[
          [live ? '直播场次' : '已发布', stats.published, '已登记的' + (live ? '直播场次' : '发布任务')],
          [
            '反馈覆盖率',
            ratio(stats.filled, stats.published),
            stats.filled + ' 条已反馈，' + (stats.published - stats.filled) + ' 条待补录',
          ],
          ['咨询总数', stats.filled ? stats.total : '—', '仅统计已反馈记录'],
          ['有效咨询', stats.filled ? stats.valid : '—', '有效占比 ' + ratio(stats.valid, stats.total)],
        ].map(([label, k, n]) => (
          <section key={label} className="panel result-cell">
            <span>{label}</span>
            <b>{k}</b>
            <span className="hint">{n}</span>
          </section>
        ))}
      </div>
      <div className="dash-grid report-grid">
        <Insights span={range} selected={channel} mode={mode} account={acc} hideChannels />
        <section className="panel item-pad rank-panel">
          <SectionTitle title={channel ? '账号表现' : '渠道表现'} />
          <div className="rank-row rank-label">
            <span>{channel ? '账号' : '渠道'}</span>
            <span>{live ? '场次' : '发布'}</span>
            <span>已反馈</span>
            <span>有效咨询</span>
          </div>
          {items.map(({ name, key, stat }) => (
            <button key={name} className="rank-row" onClick={() => goes(channel || name, key)}>
              <strong>{name}</strong>
              <span>{stat.published}</span>
              <span>{stat.filled}</span>
              <b>{stat.filled ? stat.valid : '—'}</b>
            </button>
          ))}
        </section>
      </div>
      <section className="panel item-pad result-list">
        <SectionTitle
          title={live ? '直播使用明细' : '发布明细'}
          detail={<span className="hint">点击记录可查看或补录反馈</span>}
        />
        {slice.map((t) => (
          <MediaLine
            key={t.id}
            m={byId.get(t.mid)!}
            onClick={() => openPanel({ kind: 'task', id: t.id })}
            info={
              <>
                <div>
                  {t.accountName} · {stamp(t.published!)}
                </div>
                <div>
                  {t.feedback
                    ? '咨询 ' + t.feedback.total + ' 条， 有效 ' + t.feedback.valid + ' 条'
                    : '尚未反馈'}
                </div>
              </>
            }
            action={t.feedback ? '详情' : '补录反馈'}
          />
        ))}
        {!slice.length && <Empty title="所选范围内没有发布记录" />}
        {pager}
      </section>
    </>
  )
}
