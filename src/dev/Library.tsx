import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Braces,
  Check,
  ChevronRight,
  FileClock,
  FlaskConical,
  Play,
  Save,
  Settings2,
  Workflow,
} from 'lucide-react'
import { sectors } from '../model.ts'
import { agents, agentTasks, inputRows, isRunnable, outputLabel, sources } from './catalog.ts'
import type { Agent } from './catalog.ts'
import { inspect, renderPrompt } from './engine.ts'
import { useDev, useDraft, versions, profile, inputsFor } from './state.tsx'
import { flowUrl, labUrl, promptUrl } from './workflow.ts'
import type { Profile } from './workflow.ts'
import { debugUrl, Face, Heading, logUrl, Select, stamp } from './ui.tsx'
import { AgentPicker, useAgent } from './Controls.tsx'
import { MarketLink } from './MarketRuntime.tsx'
import { RunList } from './Logs.tsx'
import { JsonBlock } from './Trace.tsx'

const agentUrl = (a: Agent) => '/dev/agents?agent=' + encodeURIComponent(a)
export function AgentManager() {
  const { data, update, message, now, visible } = useDev()
  const selected = useAgent()
  const existing = profile(data, selected)
  const [draft, set] = useDraft('profile:' + selected, existing)
  const [tab, show] = useState('基础配置')
  const promptList = versions(data, selected)
  const history = visible.filter((r) => r.params.agent === selected)
  function patch(part: Partial<Profile>) {
    set({ ...draft, ...part })
  }
  const next = { ...data, profiles: { ...data.profiles, [selected]: draft } }
  const params = inputsFor(next, selected)
  const dirty = JSON.stringify(existing) !== JSON.stringify(draft)
  const missing = !!draft.modelId && !data.models.some((m) => m.id === draft.modelId && isRunnable(m))
  return (
    <>
      <Heading
        title="Agent 管理"
        extra={
          <span className="dv-chip">
            {agents.filter((a) => profile(data, a).enabled).length} / {agents.length} 已启用
          </span>
        }
      >
        <Link className="dv-btn" to={flowUrl(selected)}>
          <Workflow />
          编排工作流
        </Link>
        <Link className={selected === '市场情报' ? 'dv-btn' : 'dv-btn dv-primary'} to={debugUrl(selected)}>
          <Play />
          进入调试台
        </Link>
        {selected === '市场情报' && <MarketLink primary />}
      </Heading>
      <div className="dv-library">
        <section className="dv-panel dv-agents">
          <header className="dv-section">
            <h2>数字员工</h2>
            <small>{agents.length} 个</small>
          </header>
          {agents.map((a) => {
            const p = inputsFor(data, a)
            const last = visible.find((r) => r.params.agent === a)
            return (
              <Link
                className="dv-library-row"
                key={a}
                to={agentUrl(a)}
                aria-current={a === selected ? 'page' : undefined}
              >
                <Face agent={a} />
                <div>
                  <strong>{a} Agent</strong>
                  <small>
                    {p.model.name} · v{p.prompt.version}
                  </small>
                </div>
                <span
                  title={
                    !profile(data, a).enabled
                      ? '已停用'
                      : last
                        ? '最近一次' + inspect(last, now).status
                        : '已启用'
                  }
                  className="dv-status"
                  data-status={
                    !profile(data, a).enabled ? '已停止' : last ? inspect(last, now).status : '成功'
                  }
                >
                  <i />
                </span>
              </Link>
            )
          })}
        </section>
        <section className="dv-panel dv-agent-config">
          <header className="dv-between">
            <div className="dv-line">
              <Face agent={selected} />
              <div>
                <h2>{selected} Agent</h2>
                <small>产出 · {outputLabel(selected)}</small>
              </div>
            </div>
            <label className="dv-check">
              {draft.enabled ? '已启用' : '已停用'}
              <button
                type="button"
                className="dv-switch"
                role="switch"
                aria-label="启用 Agent"
                aria-checked={draft.enabled}
                onClick={() => patch({ enabled: !draft.enabled })}
              >
                <i />
              </button>
            </label>
          </header>
          <p>
            {agentTasks[selected]}
            {selected === '市场情报' && ' 下方为模拟配置，实跑使用独立的岗位文件和工具权限。'}
          </p>
          <div className="dv-tabs">
            {['基础配置', '提示词', '最近执行'].map((t) => (
              <button key={t} aria-pressed={t === tab} onClick={() => show(t)}>
                {t}
              </button>
            ))}
          </div>
          {tab === '最近执行' ? (
            <>
              <RunList runs={history.slice(0, 6)} compact />
              <footer>
                <Link className="dv-link" to={logUrl(selected)}>
                  所有执行日志
                  <ChevronRight />
                </Link>
              </footer>
            </>
          ) : tab === '提示词' ? (
            <div className="dv-form-body">
              <div className="dv-between">
                <b>当前选择 · Prompt v{params.prompt.version}</b>
                <Link className="dv-link" to={promptUrl(selected, params.prompt.version)}>
                  编辑与对比
                  <ChevronRight />
                </Link>
              </div>
              <JsonBlock title="提示词模板" value={params.prompt.text} />
              <Link className="dv-btn" to={labUrl(selected)}>
                <FlaskConical />
                比较两组模型与提示词
              </Link>
            </div>
          ) : (
            <>
              <div className="dv-form-body">
                <div className="dv-pairs">
                  <label className="dv-field">
                    默认模型
                    <Select
                      value={draft.modelId}
                      aria-label="默认模型"
                      onChange={(e) => patch({ modelId: e.target.value })}
                    >
                      <option value="">跟随系统默认</option>
                      {missing && <option value={draft.modelId}>原模型不可用</option>}
                      {data.models.filter(isRunnable).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="dv-field">
                    默认提示词
                    <Select
                      aria-label="默认提示词"
                      value={draft.prompt}
                      onChange={(e) => patch({ prompt: +e.target.value })}
                    >
                      <option value={0}>跟随最新版本</option>
                      {promptList.map((p) => (
                        <option key={p.version} value={p.version}>
                          固定 v{p.version}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                {missing && (
                  <p className="dv-note">之前的模型已停用或删除，当前自动使用 {params.model.name}。</p>
                )}
                <div className="dv-field">
                  <span>默认业务线</span>
                  <div className="dv-sectors">
                    {(['mobile', 'plate'] as const).map((v) => (
                      <button key={v} aria-pressed={draft.sector === v} onClick={() => patch({ sector: v })}>
                        {sectors[v]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="dv-field">
                  <span>默认数据来源</span>
                  <div className="dv-sources">
                    {sources.map((s) => (
                      <label key={s}>
                        <input
                          type="checkbox"
                          checked={draft.sources.includes(s)}
                          onChange={(e) =>
                            patch({
                              sources: e.target.checked
                                ? [...draft.sources, s]
                                : draft.sources.filter((t) => t !== s),
                            })
                          }
                        />
                        {s}
                      </label>
                    ))}
                  </div>
                  {!draft.sources.length && <small>调试时需手动提供输入或选择测试数据集。</small>}
                </div>
                <Link className="dv-choice" to={flowUrl(selected)}>
                  <span className="dv-node-icon">
                    <Settings2 />
                  </span>
                  <span>
                    <b>工作流 v{params.flow!.version}</b>
                    <small>
                      {params.flow!.nodes.length} 个节点 · {params.flow!.nodes.filter((n) => n.pause).length}{' '}
                      个断点 · 重试 {params.flow!.retries} 次
                    </small>
                  </span>
                  <ChevronRight />
                </Link>
                <small>
                  保存后用于新建调试，队列和历史任务保留创建时的快照。停用将阻止该 Agent 发起新任务。
                </small>
              </div>
              <footer>
                {dirty && (
                  <button className="dv-text" onClick={() => set(existing)}>
                    还原
                  </button>
                )}
                <button
                  className="dv-btn dv-primary"
                  disabled={!dirty}
                  onClick={() => {
                    update({ profiles: next.profiles })
                    message('已保存 ' + selected + ' Agent 配置')
                  }}
                >
                  <Save />
                  保存配置
                </button>
              </footer>
            </>
          )}
        </section>
      </div>
    </>
  )
}

// Line-level LCS keeps unmodified lines aligned when an instruction is inserted.
export function Diff({ before, after }: { before: string; after: string }) {
  const a = before.split('\n'),
    b = after.split('\n')
  const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1])
    }
  let i = 0,
    j = 0
  const lines = []
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push([' ', a[i++]])
      j++
    } else if (j === b.length || (i < a.length && table[i + 1][j] >= table[i][j + 1]))
      lines.push(['−', a[i++]])
    else lines.push(['+', b[j++]])
  }
  return (
    <div className="dv-diff">
      {lines.map(([sign, line], k) => (
        <div key={k} data-mark={sign}>
          <i>{sign}</i>
          <span>{line || ' '}</span>
        </div>
      ))}
    </div>
  )
}

export function Prompts() {
  const { data, update, message } = useDev()
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const agent = useAgent()
  const history = versions(data, agent)
  const selected = history.find((p) => p.version === Number(query.get('v'))) ?? history[0]
  const editKey = 'prompt:' + agent + ':' + selected.version
  const [value, edit] = useDraft(editKey, selected.text)
  const [note, describe] = useDraft(editKey + ':note', '')
  const [view, show] = useState(0)
  const [compare, pick] = useState(
    history.find((p) => p.version !== selected.version)?.version ?? selected.version,
  )
  const [dataset, choose] = useState('')
  const params = inputsFor(data, agent)
  const set = data.datasets.find((d) => d.id === dataset)
  const input = { ...params, ...set, prompt: { ...selected, text: value } }
  const base = history.find((p) => p.version === compare) ?? history[0]
  const active = params.prompt.version
  const isNew = value.trim() && !history.some((p) => p.text === value.trim())
  function save() {
    if (!isNew) return
    const next = { text: value.trim(), note: note.trim(), version: history[0].version + 1, date: Date.now() }
    update({ prompts: { ...data.prompts, [agent]: [next, ...history] } })
    edit(selected.text)
    describe('')
    message('已保存 Prompt v' + next.version)
    navigate(promptUrl(agent, next.version))
  }
  function pin() {
    update({ profiles: { ...data.profiles, [agent]: { ...profile(data, agent), prompt: selected.version } } })
    message('已固定使用 v' + selected.version + '，新版本不会自动替换它。')
  }
  return (
    <>
      <Heading title="Prompt 管理">
        <Link
          className="dv-btn"
          to={labUrl(agent) + '&v=' + selected.version}
          state={
            value !== selected.text ? { testPrompt: { ...selected, text: value, experimental: true } } : null
          }
        >
          <FlaskConical />
          A/B 实验
        </Link>
        <button className="dv-btn dv-primary" disabled={!isNew} onClick={save}>
          <Save />
          保存为新版本
        </button>
      </Heading>
      <section className="dv-panel dv-agent-bar">
        <AgentPicker agent={agent} change={(a) => navigate(promptUrl(a))} />
        <div className="dv-line">
          <small>
            {profile(data, agent).prompt ? '已固定' : '跟随最新'} · v{active}
          </small>
          <button
            className="dv-link"
            disabled={profile(data, agent).prompt === selected.version}
            onClick={pin}
          >
            <Check />
            固定使用 v{selected.version}
          </button>
        </div>
      </section>
      <div className="dv-library">
        <section className="dv-panel dv-agents">
          <header className="dv-section">
            <h2>提示词版本</h2>
            <small>{history.length} 个</small>
          </header>
          {history.map((p) => (
            <Link
              className="dv-library-row"
              key={p.version}
              aria-current={p.version === selected.version ? 'page' : undefined}
              to={promptUrl(agent, p.version)}
            >
              <FileClock />
              <div>
                <b>
                  v{p.version} {p.note || (!p.date ? '内置版本' : '')}
                </b>
                <small>
                  {p.date ? stamp(p.date) : '初始模板'} · {p.text.length} 字
                </small>
              </div>
              {active === p.version && <span className="dv-chip">使用中</span>}
            </Link>
          ))}
        </section>
        <section className="dv-panel dv-prompt-box">
          <div className="dv-tabs">
            {['编辑模板', '变量预览', '版本差异'].map((t, i) => (
              <button key={i} aria-pressed={i === view} onClick={() => show(i)}>
                {t}
              </button>
            ))}
          </div>
          <div className="dv-form-body">
            {view === 0 ? (
              <>
                <label className="dv-field">
                  <span>
                    基于 v{selected.version} 修改 <small>{value.length} / 1600</small>
                  </span>
                  <textarea
                    aria-label="提示词模板"
                    rows={10}
                    maxLength={1600}
                    value={value}
                    onChange={(e) => edit(e.target.value)}
                  />
                </label>
                <div className="dv-between">
                  <div className="dv-actions">
                    {['{{业务线}}', '{{资料}}'].map((v) => (
                      <button
                        className="dv-text"
                        disabled={value.length + v.length > 1600}
                        onClick={() => edit(value + v)}
                        key={v}
                      >
                        <Braces />
                        {v.slice(2, -2)}
                      </button>
                    ))}
                  </div>
                  <button className="dv-link" onClick={() => edit(selected.text)}>
                    还原 v{selected.version}
                  </button>
                </div>
                <label className="dv-field">
                  版本备注
                  <input
                    maxLength={48}
                    value={note}
                    placeholder="记录这次调整的目的"
                    onChange={(e) => describe(e.target.value)}
                  />
                </label>
                <p className="dv-note">
                  本地规则可识别“清单”“问句”“精简”“生成 2
                  条”等指令。未放入资料变量时会自动追加原文。未固定版本的 Agent 会随新版本更新。
                </p>
              </>
            ) : view === 1 ? (
              <>
                <label className="dv-field">
                  预览输入
                  <Select aria-label="预览输入" value={dataset} onChange={(e) => choose(e.target.value)}>
                    <option value="">Agent 默认来源</option>
                    {data.datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <small>以原始资料检查变量替换。调试时将使用工作流处理后的资料。</small>
                <JsonBlock title="模板展开预览" value={renderPrompt(input, inputRows(input))} />
              </>
            ) : (
              <>
                <div className="dv-between">
                  <Select aria-label="对照版本" value={compare} onChange={(e) => pick(+e.target.value)}>
                    {history.map((p) => (
                      <option key={p.version} value={p.version}>
                        基准 v{p.version}
                      </option>
                    ))}
                  </Select>
                  <small>
                    对比 v{selected.version}
                    {value !== selected.text ? ' 的当前草稿' : ''}
                  </small>
                </div>
                {value === base.text && <small>两个版本内容一致。</small>}
                <Diff before={base.text} after={value} />
                <small>红色行代表删除，绿色行代表新增。</small>
              </>
            )}
          </div>
        </section>
      </div>
    </>
  )
}
