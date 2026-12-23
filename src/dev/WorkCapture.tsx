import { useState } from 'react'
import { Dialog, Select } from './ui.tsx'
import { api } from './MarketRuntime.tsx'
import { platformIds, sourceNames } from '../../tools/market/types.ts'
import type { ManualWork, Platform } from '../../tools/market/types.ts'

export function WorkCapture({
  query,
  close,
  saved,
}: {
  query: string
  close: () => void
  saved: (id: string) => void
}) {
  const [work, set] = useState<ManualWork>({ source: 'douyin', url: '', title: '', query, body: '' })
  const [error, fail] = useState('')
  const [busy, post] = useState(false)
  function change(part: Partial<ManualWork>) {
    set((old) => ({ ...old, ...part }))
    fail('')
  }
  async function save() {
    post(true)
    try {
      const result = await api<{ id: string }>('captures', { ...work, url: work.url.trim().split(/[?#]/)[0] })
      saved(result.id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      post(false)
    }
  }
  return (
    <Dialog title="录入公开作品" close={close}>
      <form
        className="dv-form-body mi-capture"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) void save()
        }}
      >
        <p>仅录入可公开引用的作品。链接会去掉查询参数，只保存关联摘录，不联网核实或调用模型。</p>
        <div className="mi-pair">
          <label className="dv-field">
            平台
            <Select
              value={work.source}
              onChange={(e) => change({ source: e.target.value as Platform, url: '' })}
            >
              {platformIds.map((p) => (
                <option value={p} key={p}>
                  {sourceNames[p]}
                </option>
              ))}
            </Select>
          </label>
          <label className="dv-field">
            业务关键词
            <input
              required
              minLength={2}
              maxLength={28}
              value={work.query}
              onChange={(e) => change({ query: e.target.value })}
            />
          </label>
        </div>
        <label className="dv-field">
          作品链接
          <input
            required
            type="url"
            placeholder={
              work.source === 'douyin'
                ? 'https://www.douyin.com/video/…'
                : 'https://www.xiaohongshu.com/explore/…'
            }
            value={work.url}
            onChange={(e) => change({ url: e.target.value })}
          />
        </label>
        <label className="dv-field">
          作品标题
          <input
            required
            maxLength={100}
            value={work.title}
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        <label className="dv-field">
          发布日期（可选）
          <input
            type="date"
            value={work.published || ''}
            onChange={(e) => change({ published: e.target.value })}
          />
        </label>
        <label className="dv-field">
          原文摘录
          <textarea
            required
            rows={4}
            placeholder="粘贴视频文案或笔记正文，至少 12 个字。请去除昵称和联系方式。"
            minLength={12}
            maxLength={2000}
            value={work.body}
            onChange={(e) => change({ body: e.target.value })}
          />
        </label>
        {error && (
          <p role="alert" className="dv-alert">
            {error}
          </p>
        )}
        <div className="dv-actions">
          <button type="button" className="dv-btn" onClick={close} disabled={busy}>
            取消
          </button>
          <button className="dv-btn dv-primary" disabled={busy}>
            {busy ? '保存中…' : '保存调试快照'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
