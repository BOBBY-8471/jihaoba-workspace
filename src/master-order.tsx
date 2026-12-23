import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, CalendarClock, FilePenLine, Plus } from 'lucide-react'
import { close, mutate, openPanel, useData } from './store.ts'
import { Modal, Select, Tabs, Empty } from './ui.tsx'
import { localInput, day, stamp } from './model.ts'
import { dailyTime, hours, planContent, heartbeat, latestBrief } from './planner.ts'
import { isActive } from './production.ts'
import { ideaReview } from './editorial.ts'

export function MasterOrder({ ideaId }: { ideaId?: string }) {
  const { ideas, db, sector, policy, jobs } = useData()
  const nav = useNavigate()
  const pool = ideas
    .filter((i) => {
      const b = latestBrief(db, i.id)
      return (
        !i.archived && !b?.readyAt && !jobs.some((j) => j.kind === 'master' && j.mid === b?.id && isActive(j))
      )
    })
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
  const [key, choose] = useState(ideaId || pool[0]?.id || '')
  const [when, pick] = useState('now')
  const [request, put] = useState('')
  const [busy, lock] = useState(false)
  const [opened] = useState(Date.now())
  const [start, change] = useState(localInput(opened + 3600000))
  const [due, until] = useState(localInput(opened + (policy.hours + 1) * hours))
  const next = (now: number) =>
    dailyTime(now, policy.clock) > now ? dailyTime(now, policy.clock) : dailyTime(day(now, 1), policy.clock)
  const i = pool.find((v) => v.id === key)
  async function save() {
    if (!i || busy) return
    lock(true)
    let id = ''
    const ok = await mutate((d) => {
      const now = Date.now(),
        begin = when === 'now' ? now : when === 'auto' ? next(now) : +new Date(start)
      if (when === 'custom' && (!Number.isFinite(begin) || begin < now - 60000))
        throw Error('请选择尚未到来的开始时间')
      const result = planContent(
        d,
        sector,
        {
          ideaId: i!.id,
          channels: [],
          request,
          start: begin,
          due: when === 'custom' ? +new Date(due) : begin + policy.hours * hours,
          priority: when === 'now' ? 3 : 2,
        },
        now,
      )
      id = result.brief.id
      heartbeat(d, now)
    }, '已交给营销策划部')
    lock(false)
    if (ok) {
      close()
      nav('/admin/briefs/' + encodeURIComponent(id))
    }
  }
  return (
    <Modal
      title="生成母稿"
      footer={
        <>
          <button className="btn" onClick={close}>
            取消
          </button>
          {i ? (
            <button className="btn primary" disabled={busy} onClick={save}>
              <FilePenLine />
              {when === 'now' ? '立即生成' : '确认排期'}
            </button>
          ) : (
            <button className="btn primary" onClick={() => openPanel({ kind: 'idea' })}>
              <Plus />
              添加选题
            </button>
          )}
        </>
      }
    >
      <div className="stack">
        <div className="ed-transfer">
          <span>市场情报部 · 选题</span>
          <ArrowRight />
          <b>营销策划部 · 母稿</b>
        </div>
        {!ideaId && pool.length > 0 && (
          <label className="field">
            选择选题
            <Select
              label="选择选题"
              value={key}
              onChange={choose}
              options={pool.map((v) => [
                v.id,
                (v.score == null ? '未评分' : v.score + ' 分') + ' · ' + v.title,
              ])}
            />
          </label>
        )}
        {i ? (
          <>
            <div className="ed-evaluation">
              {ideaId && <h3>{i.title}</h3>}
              <p>{ideaReview(i)}</p>
            </div>
            <label className="field">
              补充要求（选填）
              <textarea
                maxLength={1000}
                value={request}
                rows={3}
                placeholder="例如，用更口语的表达，列一个对比表格"
                onChange={(e) => put(e.target.value)}
              />
              <small>完整要求随母稿保存。本地预览支持口语、清单和表格等样式。</small>
            </label>
            <div className="field">
              制作时间
              <Tabs
                values={[
                  ['now', '立即生成'],
                  ['auto', '自动排期'],
                  ['custom', '指定时间'],
                ]}
                value={when}
                onChange={pick}
              />
            </div>
            {when === 'custom' ? (
              <div className="form-grid">
                <label className="field">
                  计划开始
                  <input
                    type="datetime-local"
                    value={start}
                    onChange={(e) => {
                      change(e.target.value)
                      if (e.target.value) until(localInput(+new Date(e.target.value) + policy.hours * hours))
                    }}
                  />
                </label>
                <label className="field">
                  计划截止
                  <input type="datetime-local" value={due} onChange={(e) => until(e.target.value)} />
                </label>
              </div>
            ) : (
              <p className="ed-inline hint">
                <CalendarClock />
                {when === 'now' ? '现在进入制作队列' : stamp(next(Date.now())) + ' 按下个策划时段开始'} ·
                计划用时上限 {policy.hours} 小时
              </p>
            )}
            <p className="hint">只生成一份完整母稿及策划评价。后续由营销策划部安排分发。</p>
          </>
        ) : (
          <Empty title={ideaId ? '该选题已安排或已归档' : '暂时没有待制作的选题'} />
        )}
      </div>
    </Modal>
  )
}
