import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Check,
  Plus,
  ChevronRight,
  Send,
  BookOpen,
  FolderOpen,
  Lightbulb,
  PenLine,
  Layers,
  Minus,
  CheckCircle2,
  Sparkles,
  RotateCcw,
} from 'lucide-react'
import { useData, mutate, notify, pref, openPanel } from './store.ts'
import { imageLimit, uid, platforms, formats, sectors } from './model.ts'
import type { Media, Format, Platform } from './model.ts'
import { compose, topics, customTopic } from './content.ts'
import { Preview, CoverEdit } from './posters.tsx'
import { PageTitle, PlatformTag, SectionTitle, Tabs, Select, StateTag } from './ui.tsx'
import { newBatch, validateMedia } from './flow.ts'
import { CopyView } from './copyview.tsx'

export function EditFields({ value, onChange }: { value: Media; onChange: (m: Media) => void }) {
  const [mode, change] = useState('body')
  const m = value
  const showSlides = ['图文笔记', '商品图文'].includes(m.format)
  return (
    <div className="edit-fields">
      <Tabs
        compact
        values={[
          ['body', '内容'],
          ['cover', '封面'],
          ...(showSlides ? [['pages', '分图'] as [string, string]] : []),
        ]}
        value={mode}
        onChange={change}
      />
      {mode === 'body' ? (
        <div className="stack">
          <label className="field">
            <span className="between">
              标题<small>{m.title.length} / 100</small>
            </span>
            <input
              aria-label="内容标题"
              maxLength={100}
              value={m.title}
              onChange={(e) => onChange({ ...m, title: e.target.value })}
            />
          </label>
          <label className="field">
            <span className="between">
              {m.bot === 3 ? '脚本' : m.bot === 4 ? '直播提纲' : '正文'}
              <small>{m.body.length} / 8000</small>
            </span>
            <textarea
              aria-label="正文"
              className="body-editor"
              value={m.body}
              maxLength={8000}
              onChange={(e) => onChange({ ...m, body: e.target.value })}
            />
          </label>
          {m.video && (
            <label className="field">
              视频发布文案
              <textarea
                value={m.video.caption}
                rows={4}
                maxLength={2000}
                onChange={(e) => onChange({ ...m, video: { ...m.video!, caption: e.target.value } })}
              />
            </label>
          )}
        </div>
      ) : mode === 'cover' ? (
        <CoverEdit m={m} update={(cover) => onChange({ ...m, cover })} />
      ) : (
        <div className="stack">
          <div className="between">
            <b>
              含封面 {m.slides.length + 1} / {imageLimit} 张
            </b>
            <button
              type="button"
              className="btn small"
              disabled={m.slides.length + 1 >= imageLimit}
              onClick={() =>
                onChange({
                  ...m,
                  slides: [...m.slides, String(m.slides.length + 1).padStart(2, '0') + '  /  '],
                })
              }
            >
              <Plus />
              增加配图
            </button>
          </div>
          {m.slides.map((v, i) => (
            <div key={i} className="field">
              <div className="between">
                配图 {i + 1}
                <button
                  type="button"
                  className="text-btn"
                  aria-label={'移除配图 ' + (i + 1)}
                  onClick={() =>
                    onChange({
                      ...m,
                      slides: m.slides
                        .filter((_, k) => i !== k)
                        .map(
                          (s, k) => String(k + 1).padStart(2, '0') + '  /  ' + s.replace(/^\d+  \/  /, ''),
                        ),
                    })
                  }
                >
                  移除
                </button>
              </div>
              <textarea
                rows={3}
                aria-label={'配图 ' + (i + 1)}
                maxLength={85}
                value={v.replace(/^\d+  \/  /, '')}
                onChange={(e) =>
                  onChange({
                    ...m,
                    slides: m.slides.map((s, k) => (i === k ? '0' + (i + 1) + '  /  ' + e.target.value : s)),
                  })
                }
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
type Choice = { p: Platform; form: Format; n: number }
type Studio = {
  pick: number
  custom: string
  sourceIds: string[]
  set: Choice[]
  batch: Media[]
  idx: number
}
export function Create() {
  const { sector, media, sources } = useData()
  const [params] = useSearchParams()
  const origin = params.get('source')
  const list = topics[sector]
  const init = (): Studio => ({
    pick: 0,
    custom: '',
    sourceIds: sources
      .filter((s) => s.verified && !s.offShelf)
      .slice(0, 2)
      .map((s) => s.id),
    set: [{ p: '小红书', form: '图文笔记', n: 1 }],
    batch: [],
    idx: 0,
  })
  const [state, save] = useState<Studio>(() => {
    try {
      const s = JSON.parse(pref.get('studio.' + sector) || 'null') as Studio
      if (
        s?.sourceIds?.every((id) => sources.some((x) => x.id === id)) &&
        Array.isArray(s.batch) &&
        !s.batch.some((m) => media.some((x) => x.id === m.id))
      )
        return s
    } catch {
      /* Invalid temporary data can be safely replaced. */
    }
    return init()
  })
  const { pick, custom, sourceIds, set, batch, idx } = state
  const [expand, setExpand] = useState(pick >= 5),
    [busy, pending] = useState(false),
    nav = useNavigate()
  const [focus, show] = useState<Platform>()
  const [refQuery, findRef] = useState('')
  const [moreRefs, showRefs] = useState(false)
  const shownSources = sources.filter((s) =>
    (s.name + s.note).toLowerCase().includes(refQuery.trim().toLowerCase()),
  )
  const selected = sources.filter((s) => sourceIds.includes(s.id))
  const topic =
    pick < 0
      ? customTopic(
          sector,
          custom,
          selected.find((s) => s.verified),
        )
      : list[pick]
  const count = set.reduce((n, c) => n + c.n, 0)
  function patch(data: Partial<Studio>) {
    save((s) => ({ ...s, ...data }))
  }
  useEffect(() => {
    pref.set('studio.' + sector, JSON.stringify(state))
  }, [state, sector])
  useEffect(() => {
    const ref = sources.find((s) => s.id === origin)
    if (ref && !batch.length) patch({ pick: -1, custom: ref.name.slice(0, 60), sourceIds: [ref.id] })
    if (ref && batch.length) notify('已恢复上一批编辑，保存草稿后再用新资料创作。')
    if (origin) nav('/admin/create', { replace: true })
  }, [origin])
  function choose(p: Platform, change?: Partial<Choice>) {
    show(p)
    const has = set.some((o) => o.p === p)
    if (change) patch({ set: set.map((o) => (o.p === p ? { ...o, ...change } : o)) })
    else if (has) patch({ set: set.filter((o) => o.p !== p) })
    else patch({ set: [...set, { p, form: formats[p][0], n: 1 }] })
  }
  function make() {
    if (!topic.title.trim()) return notify('请先填写自定义选题', true)
    if (selected.some((s) => s.offShelf)) return notify('已选资料中有下架商品，请移除后再制作', true)
    if (!selected.length) return notify('至少选择一项参考资料', true)
    if (!count) return notify('请选择需要的发布平台', true)
    const batchId = uid()
    const made = set.flatMap((c) =>
      Array.from({ length: c.n }, (_, i) => compose(sector, topic, c.p, c.form, sourceIds, batchId, i)),
    )
    patch({ batch: made, idx: 0 })
    window.scrollTo(0, 0)
  }
  async function finish(send: boolean) {
    if (busy) return
    for (const [i, m] of batch.entries()) {
      try {
        validateMedia(m)
      } catch (e) {
        patch({ idx: i })
        notify((e as Error).message, true)
        return
      }
    }
    pending(true)
    const ok = await mutate(
      (d) => newBatch(d, batch, send),
      batch.length + ' 份素材已' + (send ? '排期' : '保存至草稿'),
    )
    if (ok) {
      pref.set('studio.' + sector, '')
      nav(send ? '/admin/schedule?view=queue' : '/admin/assets?status=draft')
    }
    pending(false)
  }
  const current = batch[idx]
  const choice = set.find((c) => c.p === focus) ||
    set[0] || { p: '小红书' as const, form: '图文笔记' as const }
  const example = compose(sector, topic, choice.p, choice.form, sourceIds, 'preview')
  function preview(m: Media) {
    return (
      <div className="composer-preview">
        <Preview key={m.batch === 'preview' ? m.platform + m.format : m.id} m={m} />
        <div className="post-preview">
          <PlatformTag p={m.platform} />
          <h3>{m.title}</h3>
          <CopyView m={m} />
        </div>
      </div>
    )
  }
  return (
    <>
      <PageTitle
        title="手动制作"
        meta={
          <span className="sample">
            <Layers />
            本地模板
          </span>
        }
      >
        <button className="btn" onClick={() => nav('/admin/assets?status=draft')}>
          <FolderOpen />
          草稿箱
        </button>
      </PageTitle>
      <div className="create-bar panel">
        <div className="wizard-track">
          <span className="now">{current ? <Check /> : '1'}</span>选择主题与渠道
          <ChevronRight />
          <span className={current ? 'now' : ''}>2</span>编辑素材
          <ChevronRight />
          <span>3</span>排期
        </div>
        <span className="hint">编辑进度自动保存在本机</span>
      </div>
      {!current ? (
        <div className="studio">
          <section className="panel item-pad select-topic">
            <SectionTitle title="选择选题">
              <button className="inline-action" onClick={() => patch({ pick: -1 })}>
                <PenLine />
                自定义
              </button>
            </SectionTitle>
            {pick < 0 && (
              <label className="field">
                自定义选题
                <input
                  placeholder="例如，靓号月低消怎么算？"
                  maxLength={60}
                  value={custom}
                  onChange={(e) => patch({ custom: e.target.value })}
                />
              </label>
            )}
            <div className="topics">
              {list.slice(0, expand ? list.length : 5).map((t, i) => (
                <button key={i} onClick={() => patch({ pick: i })} aria-pressed={i === pick}>
                  <span>
                    <Lightbulb />
                    {t.tag}
                  </span>
                  <strong>{t.title}</strong>
                  {pick === i && <CheckCircle2 />}
                </button>
              ))}
            </div>
            <button className="inline-action more-topics" onClick={() => setExpand(!expand)}>
              {expand ? '收起更多选题' : '全部 ' + list.length + ' 个选题'}
              <ChevronRight />
            </button>
          </section>
          <section className="panel item-pad studio-options">
            <SectionTitle title="参考资料" detail={<span className="count">{selected.length}</span>}>
              <button
                className="inline-action"
                aria-expanded={moreRefs}
                onClick={() => {
                  showRefs(!moreRefs)
                  findRef('')
                }}
              >
                {moreRefs ? '收起资料' : '全部 ' + sources.length + ' 条'}
                <ChevronRight />
              </button>
            </SectionTitle>
            {moreRefs && (
              <label className="field ref-query">
                <input
                  type="search"
                  value={refQuery}
                  onChange={(e) => findRef(e.target.value)}
                  placeholder="查找参考资料"
                  aria-label="查找参考资料"
                />
              </label>
            )}
            <div className={'ref-list' + (moreRefs ? ' show-more' : '')}>
              {!shownSources.length && <p className="hint">没有匹配的参考资料</p>}
              {shownSources.map((s) => (
                <div className="ref" key={s.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={sourceIds.includes(s.id)}
                      disabled={s.offShelf && !sourceIds.includes(s.id)}
                      onChange={(e) =>
                        patch({
                          sourceIds: e.target.checked
                            ? [...sourceIds, s.id]
                            : sourceIds.filter((k) => k !== s.id),
                        })
                      }
                    />
                    <span title={s.name}>{s.name}</span>
                  </label>
                  <button
                    className="iconbtn"
                    aria-label={'查看资料 ' + s.name}
                    onClick={() => openPanel({ kind: 'source', id: s.id })}
                  >
                    <BookOpen />
                  </button>
                </div>
              ))}
            </div>
            <SectionTitle title="渠道与形式" detail={<span className="hint">已选 {count} 份</span>} />
            {platforms.map((p) => {
              const c = set.find((o) => o.p === p)
              return (
                <div className={'channel-option ' + (c ? 'checked' : '')} key={p}>
                  <label>
                    <input type="checkbox" checked={!!c} onChange={() => choose(p)} />
                    <PlatformTag p={p} />
                  </label>
                  {c ? (
                    <div className="option-row">
                      <Select
                        label={p + '内容形式'}
                        options={formats[p]}
                        value={c.form}
                        onChange={(v) => choose(p, { form: v as Format })}
                      />
                      <div className="stepper">
                        <button
                          disabled={c.n === 1}
                          onClick={() => choose(p, { n: c.n - 1 })}
                          aria-label={'减少' + p + '数量'}
                        >
                          <Minus />
                        </button>
                        {c.n}
                        <button
                          disabled={c.n >= 3}
                          onClick={() => choose(p, { n: c.n + 1 })}
                          aria-label={'增加' + p + '数量'}
                        >
                          <Plus />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span className="hint">{formats[p][0]}</span>
                  )}
                </div>
              )
            })}
            <button className="btn primary fill" onClick={make}>
              <Sparkles />
              生成 {count} 份模板草稿
            </button>
          </section>
          <section className="panel item-pad preview-block">
            <SectionTitle title="样式预览">
              {set.length > 1 ? (
                <Select
                  label="预览渠道"
                  options={set.map((c) => c.p)}
                  value={choice.p}
                  onChange={(v) => show(v as Platform)}
                />
              ) : (
                <span className="subtle">{sectors[sector]}</span>
              )}
            </SectionTitle>
            {preview(example)}
            <p className="hint">按主题套用示例文案，生成后可编辑或保留草稿。请在下一步核对并编辑正文。</p>
          </section>
        </div>
      ) : (
        <>
          <div className="studio editing">
            <section className="panel item-pad">
              <SectionTitle title="本批素材" detail={<span className="count">{batch.length}</span>} />
              {batch.map((m, i) => (
                <button
                  className="batch-option"
                  key={m.id}
                  aria-pressed={idx === i}
                  onClick={() => patch({ idx: i })}
                >
                  <PlatformTag p={m.platform} />
                  <span>
                    {m.format} · {i + 1}
                  </span>
                </button>
              ))}
              <h4 className="batch-ref">引用资料</h4>
              {selected.map((s) => (
                <details className="source-expand" key={s.id}>
                  <summary>
                    {s.name}
                    {s.offShelf ? ' · 已下架' : ''}
                  </summary>
                  <p>{s.note}</p>
                </details>
              ))}
              <button
                className="inline-action redo"
                onClick={() => {
                  if (window.confirm('返回选题会清除这批未保存的编辑，确认返回吗？'))
                    patch({ batch: [], idx: 0 })
                }}
              >
                <RotateCcw />
                重新选择
              </button>
            </section>
            <section className="panel item-pad">
              <SectionTitle title="编辑素材" detail={<StateTag state="draft" />} />
              <EditFields
                value={current}
                onChange={(m) => patch({ batch: batch.map((x, i) => (i === idx ? m : x)) })}
              />
            </section>
            <section className="panel item-pad preview-block">
              <SectionTitle title="发布预览" />
              {preview(current)}
            </section>
          </div>
          <div className="sticky-actions panel">
            <span className="hint">本批 {batch.length} 份 · 排期前请核对资费、号码与服务条件</span>
            <div className="actions">
              <button disabled={busy} className="btn" onClick={() => finish(false)}>
                保存草稿
              </button>
              <button disabled={busy} className="btn primary" onClick={() => finish(true)}>
                <Send />
                加入排期（{batch.length}）
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
