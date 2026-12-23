import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, ChevronRight, History, Play, RotateCcw } from 'lucide-react'
import { sectors } from '../model.ts'
import { inputRows, isRunnable, sources, promptName } from './catalog.ts'
import type { Parameters, Prompt, Source } from './catalog.ts'
import { inspect, makeId, simulate } from './engine.ts'
import type { Run } from './engine.ts'
import { Diff } from './Library.tsx'
import { inputsFor, profile, useDev, versions } from './state.tsx'
import { runnableIssue } from './session.ts'
import { AgentPicker, ModelPicker, PromptPicker, useAgent } from './Controls.tsx'
import { labUrl, promptUrl } from './workflow.ts'
import { amount, Dialog, Empty, Heading, integer, runUrl, seconds, Select, stamp, StatusTag } from './ui.tsx'

function Adopt({ run, close }: { run: Run; close: () => void }) {
  const { data, message, update } = useDev()
  const { agent, model, prompt } = run.params
  const current = inputsFor(data, agent)
  const all = versions(data, agent)
  const match = all.find((p) => p.text === prompt.text.trim())
  const selected = match ?? {
    text: prompt.text.trim(),
    date: Date.now(),
    version: all[0].version + 1,
    note: '来自 ' + run.group + ' ' + run.variant + ' 组',
  }
  const active = data.models.find((m) => m.id === model.id && isRunnable(m))
  function save() {
    if (!active) return
    update({
      profiles: {
        ...data.profiles,
        [agent]: { ...profile(data, agent), modelId: active.id, prompt: selected.version },
      },
      prompts: match ? data.prompts : { ...data.prompts, [agent]: [selected, ...all] },
    })
    message('已将 ' + run.variant + ' 组配置设为 ' + agent + ' 的调试默认值')
    close()
  }
  return (
    <Dialog title={'采用 ' + run.variant + ' 组配置'} close={close}>
      <div className="dv-form-body">
        <p>
          将「{agent}」的默认调试配置从 {current.model.name} · v{current.prompt.version} 改为{' '}
          {active?.name ?? model.name} · v{selected.version}。
        </p>
        {!match && <p>实验草稿将保存为新的提示词版本。</p>}
        {!active ? (
          <div className="dv-alert">模型已经停用或移除，暂时无法采用这个方案。</div>
        ) : (
          JSON.stringify(active) !== JSON.stringify(model) && (
            <div className="dv-note">模型配置已更新，下次调试使用当前配置。</div>
          )
        )}
        <small>只固定该 Agent 的语言模型和提示词，其他设置保持不变。已创建的队列任务仍使用原快照。</small>
      </div>
      <footer>
        <button className="dv-btn" onClick={close}>
          取消
        </button>
        <button className="dv-btn dv-primary" disabled={!active} onClick={save}>
          确认采用
        </button>
      </footer>
    </Dialog>
  )
}
export function Comparison({ a, b }: { a: Run; b: Run }) {
  const { now } = useDev()
  const av = inspect(a, now),
    bv = inspect(b, now)
  const ready = av.status === '成功' && bv.status === '成功'
  const [tab, setTab] = useState(0)
  const [choice, adopt] = useState<Run>()
  const match = a.response.filter((x) => b.response.some((y) => x.title === y.title)).length
  return (
    <>
      <section className="dv-panel dv-lab-result">
        <header className="dv-section">
          <h2>实验结果</h2>
          <small>{a.group}</small>
        </header>
        <div className="dv-experiment-info">
          <div>
            共用 {a.raw.length} 条输入 · {sectors[a.params.sector]} · {a.params.agent} Agent
          </div>
          {ready ? (
            <div>
              B 相比 A　{bv.tokens >= av.tokens ? '+' : ''}
              {integer(bv.tokens - av.tokens)} Token　{bv.cost >= av.cost ? '+' : '−'}
              {amount(Math.abs(bv.cost - av.cost))}　{match} 条同名结果
            </div>
          ) : (
            <span>两组均成功后显示差额</span>
          )}
        </div>
        <div className="dv-tabs">
          {['并排预览', '输出差异', '提示词差异'].map((t, i) => (
            <button key={t} aria-pressed={i === tab} onClick={() => setTab(i)}>
              {t}
            </button>
          ))}
        </div>
        {tab === 0 ? (
          <div className="dv-pairs">
            {[a, b].map((run, i) => {
              const v = i ? bv : av
              return (
                <section className="dv-variant" key={run.id}>
                  <div className="dv-between">
                    <strong>
                      <span className="dv-chip">{run.variant}</span> {run.params.model.name} ·{' '}
                      {promptName(run.params.prompt)}
                    </strong>
                    <StatusTag status={v.status} />
                  </div>
                  <small>
                    {integer(v.tokens)} Token · {amount(v.cost)} · {seconds(v.elapsed)}
                  </small>
                  {v.status === '成功' ? (
                    <>
                      {!run.response.length && <p>没有达到门槛的选题。</p>}
                      {run.response.map((item, k) => (
                        <article key={k}>
                          <div className="dv-between">
                            <b>{item.title}</b>
                            {item.score != null && <span className="dv-good">{item.score} 分</span>}
                          </div>
                          <p>{item.content}</p>
                          <small>
                            {item.origin.source} · {item.origin.text}
                          </small>
                        </article>
                      ))}
                    </>
                  ) : (
                    <p>{v.status === '失败' ? run.error : v.status}</p>
                  )}
                  <div className="dv-between dv-lab-adopt">
                    <Link className="dv-link" to={runUrl(run.id)}>
                      查看节点与调用
                      <ChevronRight />
                    </Link>
                    {v.status === '成功' && (
                      <button className="dv-btn" onClick={() => adopt(run)}>
                        采用 {run.variant} 组
                      </button>
                    )}
                  </div>
                </section>
              )
            })}
          </div>
        ) : (
          <div className="dv-form-body">
            <small>红色为 A 独有，绿色为 B 独有，未着色为一致的内容。</small>
            {tab === 1 && !ready ? (
              <p>等待两组成功返回。</p>
            ) : (
              <Diff
                before={
                  tab === 2
                    ? a.params.prompt.text
                    : a.response.map((d) => d.title + '\n' + d.content).join('\n')
                }
                after={
                  tab === 2
                    ? b.params.prompt.text
                    : b.response.map((d) => d.title + '\n' + d.content).join('\n')
                }
              />
            )}
          </div>
        )}
      </section>
      {choice && <Adopt run={choice} close={() => adopt(undefined)} />}
    </>
  )
}

export default function Lab() {
  const { data, add, runs } = useDev()
  const [query] = useSearchParams()
  const navigate = useNavigate()
  const from = runs.find((r) => r.id === query.get('from'))
  const { seed, testPrompt } = (useLocation().state ?? {}) as { seed?: Parameters; testPrompt?: Prompt }
  const current = seed ?? from?.params
  const requested = useAgent()
  const agent = current?.agent ?? requested
  const base = inputsFor(data, agent)
  const options = data.models.filter(isRunnable)
  const prompts = versions(data, agent)
  const first = options.find((m) => m.id === current?.model.id) ?? base.model
  const ap = current?.prompt ?? prompts.find((p) => p.version === Number(query.get('v'))) ?? base.prompt
  const [pair, choose] = useState([
    { model: first, prompt: ap },
    {
      model: testPrompt ? first : (options.find((m) => m.id !== first.id) ?? first),
      prompt: testPrompt ?? ap,
    },
  ])
  const [dataset, setDataset] = useState(query.get('dataset') ?? '')
  const stored = data.datasets.find((d) => d.id === dataset)
  const input = stored ?? current ?? base
  const [sector, line] = useState(input.sector)
  const [selected, set] = useState<Source[]>(input.sources)
  const [material, edit] = useState(input.material)
  const [error, warn] = useState('')
  function loadSet(id: string) {
    const next = data.datasets.find((d) => d.id === id) ?? current ?? base
    setDataset(id)
    set(next.sources)
    line(next.sector)
    edit(next.material)
  }
  const groups = data.history.filter((r) => r.group && r.variant === 'A')
  const id = query.get('group')
  const left = groups.find((r) => r.group === id)
  const right = data.history.find((r) => r.group === id && r.variant === 'B')
  const shared: Parameters = {
    ...base,
    flow: current?.flow ?? base.flow,
    sector,
    sources: selected,
    material,
    originId: input.originId,
    inputTitle: input.inputTitle,
  }
  const same =
    pair[0].model.id === pair[1].model.id && pair[0].prompt.text.trim() === pair[1].prompt.text.trim()
  function start() {
    const variants = pair.map((v) => ({ ...shared, ...v }))
    const issue = variants.map((p) => runnableIssue(data, p)).find(Boolean)
    if (issue || same) {
      warn(issue || '请为 A 和 B 设置不同模型或提示词版本。')
      return
    }
    const group = makeId().replace('DBG', 'AB')
    const start = Date.now()
    const a = simulate(variants[0], { group, variant: 'A', start, previous: from?.id })
    const b = simulate(variants[1], { group, variant: 'B', start, previous: a.id })
    add(a, b)
    navigate('/dev/lab?group=' + group)
  }
  return (
    <>
      <Heading title="A/B 对比实验">
        {!!groups.length && (
          <Select
            icon={<History />}
            aria-label="历史实验"
            value={id ?? ''}
            onChange={(e) => navigate(e.target.value ? '/dev/lab?group=' + e.target.value : '/dev/lab')}
          >
            <option value="">历史实验</option>
            {groups.map((r) => (
              <option key={r.group} value={r.group}>
                {stamp(r.start)} · {r.params.agent}
              </option>
            ))}
          </Select>
        )}
        {id ? (
          <Link className="dv-btn dv-primary" to={labUrl(left?.params.agent ?? agent, left?.id)}>
            <RotateCcw />
            新建实验
          </Link>
        ) : (
          <button className="dv-btn dv-primary" onClick={start}>
            <Play />
            运行两组
          </button>
        )}
      </Heading>
      {id ? (
        left && right ? (
          <Comparison a={left} b={right} />
        ) : (
          <section className="dv-panel">
            <Empty title="实验记录不完整" text="其中一条记录已不在当前浏览器的历史中。">
              <Link to="/dev/lab" className="dv-link">
                创建实验
              </Link>
            </Empty>
          </section>
        )
      ) : (
        <>
          <section className="dv-panel">
            <header className="dv-section">
              <AgentPicker agent={agent} change={(a) => navigate(labUrl(a))} />
              <span className="dv-muted">
                共用输入 · 工作流 v{shared.flow?.version}
                {shared.flow?.custom ? ' 临时' : ''}
              </span>
            </header>
            <div className="dv-form-body dv-lab-input">
              <div className="dv-pairs">
                <label className="dv-field">
                  业务线
                  <Select
                    value={sector}
                    aria-label="业务线"
                    onChange={(e) => line(e.target.value as Parameters['sector'])}
                  >
                    {Object.entries(sectors).map(([key, v]) => (
                      <option key={key} value={key}>
                        {v}
                      </option>
                    ))}
                  </Select>
                </label>
                <label className="dv-field">
                  测试数据集
                  <Select
                    aria-label="测试数据集"
                    value={stored?.id ?? ''}
                    onChange={(e) => loadSet(e.target.value)}
                  >
                    <option value="">
                      {seed ? '调试台当前输入' : from ? '来源任务 · ' + from.id : 'Agent 默认输入'}
                    </option>
                    {data.datasets.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </label>
              </div>
              <div className="dv-sources">
                {sources.map((s) => (
                  <label key={s}>
                    <input
                      type="checkbox"
                      checked={selected.includes(s)}
                      onChange={(e) =>
                        set(e.target.checked ? [...selected, s] : selected.filter((x) => x !== s))
                      }
                    />
                    {s}
                  </label>
                ))}
              </div>
              <label className="dv-field">
                <span>
                  输入资料 <small>含样例共 {inputRows(shared).length} 条</small>
                </span>
                <textarea
                  maxLength={1200}
                  value={material}
                  onChange={(e) => edit(e.target.value)}
                  placeholder="每行一条，最多 12 行。两组将使用完全相同的输入。"
                />
              </label>
            </div>
          </section>
          <div className="dv-pairs dv-lab-pair">
            {pair.map((v, i) => {
              const key = i ? 'B' : 'A'
              const original = prompts.find((p) => p.version === v.prompt.version) ?? ap
              const patch = (part: Partial<typeof v>) => {
                warn('')
                choose(pair.map((item, k) => (i === k ? { ...item, ...part } : item)))
              }
              return (
                <section key={i} className="dv-panel">
                  <header className="dv-section">
                    <h2>
                      <span className="dv-chip">{key}</span> {i ? '实验组' : '基准组'}
                    </h2>
                    <Link className="dv-link" to={promptUrl(agent, v.prompt.version)}>
                      管理提示词
                      <ArrowRight />
                    </Link>
                  </header>
                  <div className="dv-form-body">
                    <label className="dv-field">
                      语言模型
                      <ModelPicker
                        label={key + ' 组模型'}
                        model={v.model}
                        change={(model) => patch({ model })}
                      />
                    </label>
                    <label className="dv-field">
                      Prompt 版本
                      <PromptPicker
                        agent={agent}
                        label={key + ' 组提示词'}
                        prompt={v.prompt}
                        change={(prompt) => patch({ prompt })}
                      />
                    </label>
                    <label className="dv-field">
                      <span>
                        实验提示词{' '}
                        <small>
                          {v.prompt.experimental ? '草稿 · ' : ''}
                          {v.prompt.text.length} / 1600
                        </small>
                      </span>
                      <textarea
                        className="dv-lab-prompt"
                        maxLength={1600}
                        rows={6}
                        aria-label={key + ' 组提示词内容'}
                        value={v.prompt.text}
                        onChange={(e) => {
                          const text = e.target.value
                          patch({
                            prompt:
                              text === original.text ? original : { ...original, text, experimental: true },
                          })
                        }}
                      />
                    </label>
                    <div className="dv-between">
                      <small>可直接修改，采用后才更新默认配置</small>
                      {v.prompt.experimental && (
                        <button className="dv-link" onClick={() => patch({ prompt: original })}>
                          还原 v{original.version}
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              )
            })}
          </div>
          {error && (
            <p role="alert" className="dv-alert">
              {error}
            </p>
          )}
          <p className="dv-muted">两次独立模拟会分别保留快照，不触发断点或故障注入。成本与用时供本地对照。</p>
        </>
      )}
    </>
  )
}
