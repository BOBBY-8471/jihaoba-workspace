import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bot, Check, ChevronRight, FolderTree, Layers3, Pause, Play, Workflow } from 'lucide-react'
import { WorkflowDiagram } from './journey.tsx'
import {
  crewIds,
  platformForBot,
  platformProfiles,
  agents,
  departmentOf,
  departments,
  downstream,
  stamp,
} from './model.ts'
import {
  defaultSettings,
  jobName,
  jobStats,
  saveSettings,
  statusOf,
  toggleAgent,
  visibleJobs,
} from './production.ts'
import { close, mutate, openPanel, useData } from './store.ts'
import { BotFace, Modal, More, PageTitle, SectionTitle, Select, useFilters } from './ui.tsx'
import { goJob, NavStrip, Pill } from './scheduler.tsx'

const agent = (bot: number) => openPanel({ kind: 'agent', bot })
export function Agents() {
  const { get, set } = useFilters(),
    { sector, db } = useData()
  const tab = get('tab', 'hall')
  const active = visibleJobs(db, sector)
  const roles = (bots: number[]) =>
    bots.map((bot) => {
      const stat = jobStats(db, sector, bot, active)
      return (
        <button className="a-role" key={bot} onClick={() => agent(bot)}>
          <BotFace n={bot} />
          <div>
            <strong>{agents[bot].name}</strong>
            <small>{stat.node?.action || agents[bot].job}</small>
          </div>
          <Pill value={stat.state} />
          <ChevronRight />
        </button>
      )
    })
  return (
    <div className="s-main">
      <PageTitle title="数字员工" meta="3 个生产部门 · 6 个数字员工">
        <button className="btn primary" onClick={() => openPanel({ kind: 'order' })}>
          <Play />
          新建任务
        </button>
      </PageTitle>
      <NavStrip
        value={tab}
        select={(v) => set('tab', v)}
        tabs={[
          ['hall', '协作链路图', Workflow],
          ['org', '部门与员工', FolderTree],
          ['monitor', '运行管理', Layers3],
        ]}
      />
      {tab === 'org' ? (
        <div className="org-grid">
          {departments.map((dept) => (
            <section key={dept.name} className={'panel item-pad dept ' + dept.color}>
              <SectionTitle title={dept.name} detail={<span className="count">{dept.bots.length}</span>} />
              <p className="subtle">{dept.purpose}</p>
              {roles(dept.bots)}
            </section>
          ))}
        </div>
      ) : tab === 'monitor' ? (
        <section className="panel item-pad">
          <SectionTitle title="岗位运行情况">
            <More to="/admin/schedule?view=queue" text="任务队列" />
          </SectionTitle>
          {roles(crewIds)}
        </section>
      ) : (
        <WorkflowDiagram />
      )}
    </div>
  )
}
export function AgentPanel({ bot }: { bot: number }) {
  const { db, sector, runs } = useData(),
    nav = useNavigate()
  const platform = platformForBot(bot)
  const a = agents[bot],
    stats = jobStats(db, sector, bot),
    paused = db.paused.includes(sector + bot)
  const [settings, edit] = useState(() => structuredClone(defaultSettings(db, sector, bot)))
  const history = runs.filter((r) => r.bot === bot).slice(0, 8)
  const auto = settings.trigger === '跟随工作流'
  const save = async () => {
    if (await mutate((d) => saveSettings(d, sector, bot, settings), '已更新启动方式')) close()
  }
  return (
    <Modal
      side
      title={departmentOf(bot).name}
      footer={
        <>
          <button
            className="btn"
            onClick={() => mutate((d) => toggleAgent(d, sector, bot), paused ? '已恢复岗位' : '已暂停岗位')}
          >
            {paused ? (
              <>
                <Play />
                恢复岗位
              </>
            ) : (
              <>
                <Pause />
                暂停岗位
              </>
            )}
          </button>
          <button className="btn primary" onClick={save}>
            <Check />
            保存设置
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="agent-heading">
          <BotFace n={bot} />
          <div>
            <h2>{a.name}</h2>
            <p>{a.desc}</p>
          </div>
          <Pill value={stats.state} />
        </div>
        <div className="detail-pairs">
          <span>
            输入资料<b>{a.input}</b>
          </span>
          <span>
            交付内容<b>{a.output}</b>
          </span>
        </div>
        {platform && (
          <div className="j-profile">
            <p>
              <b>图文制作</b>
              {platformProfiles[platform].image}
            </p>
            <p>
              <b>视频制作</b>
              {platformProfiles[platform].video}
            </p>
          </div>
        )}
        <div className="chip-wrap">
          {a.skills.map((s) => (
            <span key={s} className="tag">
              {s}
            </span>
          ))}
        </div>
        {[a.upstream, downstream(bot)].map((bots, k) => (
          <div className="chip-wrap" key={k}>
            <b>{k ? '下游' : '上游'}</b>
            {bots.length ? (
              bots.map((n) => (
                <button className="text-btn" key={n} onClick={() => agent(n)}>
                  {agents[n].name}
                </button>
              ))
            ) : (
              <span className="hint">
                {k && platform ? '成品中心 · 员工领取' : !k && bot === 5 ? '企业资料与效果反馈' : '独立运行'}
              </span>
            )}
          </div>
        ))}
        <label className="field">
          生产节点启动方式
          <Select
            value={settings.trigger}
            label="生产节点启动方式"
            options={['跟随工作流', '手动启动']}
            onChange={(v) => edit({ ...settings, trigger: v === '手动启动' ? v : '跟随工作流' })}
          />
        </label>
        {!auto && (
          <p className="hint">进入该岗位的制作节点将暂停等待。可在队列详情中启动，例行资料检查仍按时执行。</p>
        )}
        <div>
          <SectionTitle title="当前任务" detail={<span className="count">{stats.list.length}</span>}>
            <button
              className="text-btn"
              onClick={() => {
                close()
                nav('/admin/schedule?view=queue&bot=' + bot)
              }}
            >
              全部任务
              <ChevronRight />
            </button>
          </SectionTitle>
          {stats.list.slice(0, 5).map((j) => (
            <button className="item-row" key={j.id} onClick={() => goJob(j.id)}>
              <Bot />
              <span>{jobName(db, j)}</span>
              <Pill value={statusOf(db, j)} />
              <ChevronRight />
            </button>
          ))}
          {!stats.list.length && <p className="hint">当前没有正在处理的任务</p>}
        </div>
        <div>
          <h3 className="form-heading">最近执行</h3>
          {history.map((r) => (
            <details className="source-expand" key={r.id}>
              <summary>
                {r.action} · {stamp(r.time)}
              </summary>
              <p>{r.result || a.output}</p>
              {r.media.map((id) => (
                <button key={id} className="text-btn" onClick={() => openPanel({ kind: 'media', id })}>
                  查看产出
                  <ChevronRight />
                </button>
              ))}
            </details>
          ))}
        </div>
      </div>
    </Modal>
  )
}
