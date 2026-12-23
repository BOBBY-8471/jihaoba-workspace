import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowUpToLine, CalendarClock, ChevronRight, ListTodo, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { sectors } from '../model.ts'
import { agents } from './catalog.ts'
import type { Agent } from './catalog.ts'
import { inspect } from './engine.ts'
import { HistoryTabs, RunList } from './Logs.tsx'
import { inputsFor, makeJob, runnableIssue } from './session.ts'
import type { Job } from './session.ts'
import { useDev } from './state.tsx'
import { Dialog, Empty, Face, Heading, runUrl, Select, stamp, StatusTag } from './ui.tsx'
import { JsonBlock } from './Trace.tsx'

const intervals = [
  ['仅执行一次', 0],
  ['每 5 分钟', 300000],
  ['每小时', 3600000],
  ['每 24 小时', 86400000],
] as const
function NewJob({ close }: { close: () => void }) {
  const { data, update, message } = useDev()
  const [agent, choose] = useState<Agent>(agents[0])
  const [dataset, pick] = useState('')
  const [date, schedule] = useState('')
  const [every, repeat] = useState(0)
  const [issue, warn] = useState('')
  const d = data.datasets.find((item) => item.id === dataset)
  const params = inputsFor(data, agent)
  if (d) {
    params.material = d.material
    params.sector = d.sector
    params.sources = d.sources
    params.originId = d.originId
    params.inputTitle = d.inputTitle
  }
  const error = runnableIssue(data, params)
  function save() {
    const due = date ? new Date(date).getTime() : Date.now()
    if (!Number.isFinite(due) || (date && due < Date.now() - 60000)) {
      warn('请选择当前时间之后的时刻。')
      return
    }
    if (error) return
    update({ queue: [...data.queue, makeJob(params, due, every)] })
    close()
    message('任务已加入本地队列')
  }
  return (
    <Dialog title="新建队列任务" close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        <div className="dv-form-body">
          <label className="dv-field">
            执行 Agent
            <Select value={agent} onChange={(e) => choose(e.target.value as Agent)}>
              {agents.map((a) => (
                <option key={a} value={a}>
                  {a} Agent
                </option>
              ))}
            </Select>
          </label>
          <label className="dv-field">
            来源
            <Select value={dataset} onChange={(e) => pick(e.target.value)}>
              <option value="">Agent 默认输入</option>
              {data.datasets.map((set) => (
                <option value={set.id} key={set.id}>
                  {set.name}
                </option>
              ))}
            </Select>
          </label>
          <div className="dv-note">
            {sectors[params.sector]} · {params.model.name} · Prompt v{params.prompt.version} · 工作流 v
            {params.flow?.version}
          </div>
          <label className="dv-field">
            首次执行时间（留空即入队）
            <input
              type="datetime-local"
              value={date}
              onChange={(e) => {
                schedule(e.target.value)
                warn('')
              }}
            />
          </label>
          <label className="dv-field">
            重复
            <Select aria-label="重复周期" value={every} onChange={(e) => repeat(+e.target.value)}>
              {intervals.map(([label, t]) => (
                <option key={t} value={t}>
                  {label}
                </option>
              ))}
            </Select>
          </label>
          <small>
            按本机时间触发。队列任务会使用此刻的配置快照并跳过断点，页面关闭期间错过的周期合并为一次。
          </small>
          {(issue || error) && (
            <p role="alert" className="dv-alert">
              {issue || error}
            </p>
          )}
        </div>
        <footer>
          <button type="button" className="dv-btn" onClick={close}>
            取消
          </button>
          <button className="dv-btn dv-primary" disabled={!!error}>
            加入队列
          </button>
        </footer>
      </form>
    </Dialog>
  )
}

export default function Queue() {
  const { data, update, now, stop, resume } = useDev()
  const [adding, add] = useState(false)
  const [deleting, ask] = useState<Job>()
  const [tab, choose] = useState(0)
  const active = data.history.filter((run) => ['运行中', '已暂停'].includes(inspect(run, now).status))
  const done = data.history.filter((r) => r.scheduled && !active.includes(r))
  const scheduled = data.queue.filter((j) => j.every || j.due > now)
  const jobs = tab === 1 ? scheduled : data.queue
  const set = (queue: Job[]) => update({ queue })
  function patch(job: Job, p: Partial<Job>) {
    set(data.queue.map((j) => (j.id === job.id ? { ...j, ...p } : j)))
  }
  return (
    <>
      <Heading title="执行记录">
        <button className="dv-btn" onClick={() => update({ queuePaused: !data.queuePaused })}>
          {data.queuePaused ? (
            <>
              <Play />
              恢复队列
            </>
          ) : (
            <>
              <Pause />
              暂停队列
            </>
          )}
        </button>
        <button className="dv-btn dv-primary" onClick={() => add(true)}>
          <Plus />
          新建任务
        </button>
      </Heading>
      <HistoryTabs queue />
      <section className="dv-panel dv-queue-info">
        <div className="dv-between">
          <div className="dv-line">
            <ListTodo />
            <h2>本地调度</h2>
            <span className="dv-status" data-status={data.queuePaused ? '已暂停' : '成功'}>
              <i />
              {data.queuePaused ? '已暂停' : '已开启'}
            </span>
          </div>
          <small>
            {active.length} 个调试任务 · {data.queue.length} 个排队任务
          </small>
        </div>
        <p className="dv-muted">
          仅在开发者后台打开时运行。队列按顺序派发，一次执行一条。暂停队列不会中断正在运行的任务。
        </p>
        {active.map((r) => {
          const v = inspect(r, now)
          return (
            <div className="dv-job-active" key={r.id}>
              <div className="dv-line">
                <Face agent={r.params.agent} />
                <Link to={runUrl(r.id)}>
                  {r.params.agent} · {r.id}
                </Link>
                <StatusTag status={v.status} />
              </div>
              <div className="dv-line">
                {v.status === '已暂停' && (
                  <button className="dv-link" onClick={() => resume(r.id)}>
                    继续
                  </button>
                )}
                <Link className="dv-link" to={'/dev/debug?run=' + r.id}>
                  调试台
                  <ChevronRight />
                </Link>
                <button className="dv-text dv-danger" onClick={() => stop(r.id)}>
                  停止
                </button>
              </div>
            </div>
          )
        })}
      </section>
      <section className="dv-panel">
        <div className="dv-tabs">
          {['全部任务', '定时任务', '执行记录'].map((t, i) => (
            <button key={i} aria-pressed={tab === i} onClick={() => choose(i)}>
              {t}
              <span>{[data.queue.length, scheduled.length, done.length][i]}</span>
            </button>
          ))}
        </div>
        {tab === 2 ? (
          <RunList runs={done} />
        ) : jobs.length ? (
          jobs.map((job) => {
            const p = job.params
            const issue = runnableIssue(data, p)
            return (
              <div className="dv-job" key={job.id}>
                <div className="dv-between">
                  <div className="dv-line">
                    <Face agent={p.agent} />
                    <strong>{p.agent} Agent</strong>
                    <small>{job.id}</small>
                  </div>
                  <span className="dv-chip">
                    {job.paused
                      ? '已暂停'
                      : issue
                        ? '等待配置'
                        : job.due > now
                          ? '等待定时'
                          : data.queuePaused
                            ? '队列暂停'
                            : '等待派发'}
                  </span>
                </div>
                <div className="dv-muted">
                  {sectors[p.sector]} · {p.model.name} · Prompt v{p.prompt.version} · 工作流 v
                  {p.flow?.version ?? 1}
                </div>
                {issue && <div className="dv-alert">{issue}</div>}
                <div className="dv-between">
                  <span className="dv-line">
                    <CalendarClock />
                    {stamp(job.due)} · {intervals.find(([, t]) => t === job.every)?.[0]}
                  </span>
                  <div className="dv-actions">
                    <button
                      className="dv-text"
                      disabled={data.queue[0] === job}
                      onClick={() => set([job, ...data.queue.filter((j) => j !== job)])}
                    >
                      <ArrowUpToLine />
                      置顶
                    </button>
                    <button className="dv-text" onClick={() => patch(job, { paused: !job.paused })}>
                      {job.paused ? '恢复任务' : '暂停任务'}
                    </button>
                    <button className="dv-text dv-danger" onClick={() => ask(job)}>
                      <Trash2 />
                      移除
                    </button>
                  </div>
                </div>
                <details>
                  <summary>查看输入与配置快照</summary>
                  <JsonBlock title="任务参数" value={p} />
                </details>
              </div>
            )
          })
        ) : (
          <Empty
            title={tab ? '没有定时任务' : '队列为空'}
            text="从调试台加入任务，或选择 Agent 与测试数据集创建定时任务。"
          >
            <button className="dv-link" onClick={() => add(true)}>
              创建队列任务
              <ChevronRight />
            </button>
          </Empty>
        )}
      </section>
      {adding && <NewJob close={() => add(false)} />}
      {deleting && (
        <Dialog title="移除队列任务" close={() => ask(undefined)}>
          <div className="dv-form-body">确定移除 {deleting.id} 吗？已有的执行记录将保留。</div>
          <footer>
            <button className="dv-btn" onClick={() => ask(undefined)}>
              取消
            </button>
            <button
              className="dv-btn dv-stop"
              onClick={() => {
                set(data.queue.filter((j) => j.id !== deleting.id))
                ask(undefined)
              }}
            >
              确认移除
            </button>
          </footer>
        </Dialog>
      )}
    </>
  )
}
