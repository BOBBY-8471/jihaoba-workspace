import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowDown,
  ChevronRight,
  Database,
  FilePenLine,
  FlaskConical,
  ListPlus,
  Play,
  RotateCcw,
  ScrollText,
  Square,
  SlidersHorizontal,
  StepForward,
  Workflow as WorkflowIcon,
} from 'lucide-react'
import { sectors } from '../model.ts'
import { agents, isAgent, isRunnable, sources } from './catalog.ts'
import type { Agent, Parameters, Prompt, Source } from './catalog.ts'
import { flowOf, inspect, modelStep, simulate } from './engine.ts'
import { defaultFlow, describe, editable, flowUrl, labUrl, nodeName } from './workflow.ts'
import type { Flow, Node } from './workflow.ts'
import { inputsFor, makeJob, profile, runnableIssue } from './session.ts'
import { AgentPicker, Generation, ModelPicker, Operation, PromptPicker, Scoring } from './Controls.tsx'
import { useDev, useDraft, versions } from './state.tsx'
import { debugUrl, Dialog, Heading, logUrl, runUrl, Select } from './ui.tsx'
import { MarketLink } from './MarketRuntime.tsx'
import { Progress, Report } from './RunReport.tsx'

function PromptEditor({
  agent,
  current,
  close,
  save,
}: {
  agent: Agent
  current: Prompt
  close: () => void
  save: (p: Prompt) => void
}) {
  const { data, update, message } = useDev()
  const history = versions(data, agent)
  const [source, select] = useState(current)
  const [value, edit] = useState(current.text)
  const text = value.trim()
  const existing = history.find((p) => p.text === text)
  function submit() {
    if (!text) return
    if (existing) {
      save(existing)
      return
    }
    const prompt = { version: history[0].version + 1, text, date: Date.now() }
    update({ prompts: { ...data.prompts, [agent]: [prompt, ...history] } })
    message('已保存 Prompt v' + prompt.version)
    save(prompt)
  }
  return (
    <Dialog title={agent + ' Agent · 提示词'} close={close} wide>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="dv-form-body">
          <label className="dv-field">
            历史版本
            <Select
              aria-label="历史版本"
              value={source.version}
              onChange={(e) => {
                const p = history.find((p) => p.version === +e.target.value)!
                select(p)
                edit(p.text)
              }}
            >
              {history.map((p, i) => (
                <option key={p.version} value={p.version}>
                  v{p.version}
                  {i === 0 ? ' · 最新' : ''}
                </option>
              ))}
            </Select>
          </label>
          <label className="dv-field">
            <span>
              提示词内容 <small>{value.length} / 1600</small>
            </span>
            <textarea
              rows={8}
              maxLength={1600}
              required
              value={value}
              aria-label="提示词内容"
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          <p className="dv-note">
            可用变量 <code>{'{{业务线}}'}</code>、<code>{'{{资料}}'}</code>
            。本地规则支持“清单”、“问句”、“精简”和“生成 2
            条”等指令。其他文字会保留在请求中，暂不能理解任意自然语言。
          </p>
        </div>
        <footer>
          <button type="button" className="dv-btn" onClick={close}>
            取消
          </button>
          <button
            type="submit"
            className="dv-btn dv-primary"
            disabled={!text || existing?.text === current.text}
          >
            {existing ? '使用 v' + existing.version : '保存为新版本'}
          </button>
        </footer>
      </form>
    </Dialog>
  )
}

function Runtime({
  flow,
  agent,
  patch,
  start,
  modelLocked,
  fault,
  inject,
}: {
  flow: Flow
  agent: Agent
  patch: (part: Partial<Flow>) => void
  start: number
  modelLocked: boolean
  fault: Parameters['fault']
  inject: (f: Parameters['fault']) => void
}) {
  const [tab, select] = useState(
    modelLocked ? 'review' : start > 0 && start < flow.nodes.length - 2 ? 'nodes' : 'model',
  )
  function change(node: Node, part: Partial<Node>) {
    patch({ nodes: flow.nodes.map((n) => (n === node ? { ...n, ...part } : n)) })
  }
  return (
    <div className="dv-runtime">
      <div className="dv-segments">
        {!modelLocked && (
          <button type="button" aria-pressed={tab === 'model'} onClick={() => select('model')}>
            生成参数
          </button>
        )}
        {agent === '市场情报' && (
          <button type="button" aria-pressed={tab === 'review'} onClick={() => select('review')}>
            选题评分
          </button>
        )}
        <button type="button" aria-pressed={tab === 'nodes'} onClick={() => select('nodes')}>
          节点与断点
        </button>
      </div>
      {tab === 'model' ? (
        <>
          <Generation flow={flow} change={patch} />
          <label className="dv-field">
            故障注入
            <Select
              aria-label="故障注入"
              value={fault ?? 'none'}
              onChange={(e) => inject(e.target.value as Parameters['fault'])}
            >
              <option value="none">正常响应</option>
              <option value="once">第一次超时</option>
              <option value="always">每次都超时</option>
            </Select>
          </label>
        </>
      ) : tab === 'review' ? (
        agent === '市场情报' ? (
          <Scoring flow={flow} change={patch} />
        ) : (
          <p>将复用模型返回重新核对来源。</p>
        )
      ) : (
        flow.nodes.map((node, i) =>
          i >= start && i < flow.nodes.length - 1 ? (
            <div className="dv-runtime-node" key={node.id}>
              <div className="dv-between">
                <strong>
                  {i + 1}. {nodeName(node, agent)}
                </strong>
                <label className="dv-check">
                  <input
                    type="checkbox"
                    checked={!!node.pause}
                    onChange={(e) => change(node, { pause: e.target.checked })}
                  />
                  断点
                </label>
                {editable(node) && (
                  <button
                    type="button"
                    role="switch"
                    className="dv-switch"
                    aria-checked={!node.off}
                    aria-label={'启用 ' + nodeName(node, agent)}
                    onClick={() => change(node, { off: !node.off })}
                  >
                    <i />
                  </button>
                )}
              </div>
              {!node.off && <Operation node={node} change={(part) => change(node, part)} />}
              <small>{describe(node, flow, agent)}</small>
            </div>
          ) : null,
        )
      )}
      <small>本次修改只随执行快照保存。需要长期使用时，请在工作流编排中保存版本。</small>
    </div>
  )
}

export default function Debug() {
  const { data, runs, now, add, stop, update, message, drafts } = useDev()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const sourceId = params.get('run') || params.get('from')
  const origin = runs.find((r) => r.id === sourceId)
  const source = origin?.params
  const prior = params.has('run') ? origin : undefined
  const requested = params.get('agent')
  const agent = source?.agent ?? (isAgent(requested) ? requested : agents[0])
  const cfg = inputsFor(data, agent)
  const history = versions(data, agent)
  const available = data.models.filter(isRunnable)
  const saved = available.find((m) => m.id === source?.model.id)
  const savedSet = data.datasets.find((d) => d.id === params.get('dataset'))
  const transfer = runs.find((r) => r.id === params.get('upstream') && inspect(r, now).status === '成功')
  const item = transfer?.response[Number(params.get('item')) || 0]
  const fromIndex = Number(params.get('resume'))
  const replay =
    origin &&
    !prior &&
    Number.isInteger(fromIndex) &&
    fromIndex > 0 &&
    fromIndex < flowOf(origin).nodes.length &&
    origin.steps[fromIndex - 1]?.keys
      ? origin
      : undefined
  const lock = !!replay && fromIndex > modelStep(replay)
  const key =
    'debug:' +
    agent +
    ':' +
    [sourceId, fromIndex, savedSet?.id, transfer?.id, params.get('item')].join(':') +
    ':'
  const [modelId, setModel] = useDraft(key + 'model', saved?.id ?? cfg.model.id)
  const [version, selectPrompt] = useDraft(
    key + 'prompt',
    source?.prompt.experimental ? -1 : (source?.prompt.version ?? cfg.prompt.version),
  )
  const [selected, setSources] = useDraft<Source[]>(
    key + 'sources',
    source?.sources ?? savedSet?.sources ?? (item ? [] : cfg.sources),
  )
  const [sector, chooseSector] = useDraft(
    key + 'sector',
    source?.sector ?? savedSet?.sector ?? transfer?.params.sector ?? cfg.sector,
  )
  const [material, setMaterial] = useDraft(
    key + 'material',
    source?.material ??
      savedSet?.material ??
      (item ? (item.title + ' ' + item.content).replace(/\s+/g, ' ').slice(0, 1200) : ''),
  )
  const [editing, edit] = useState(false)
  const [saveSet, saveDialog] = useState(false)
  const [name, rename] = useState('')
  const [error, showError] = useState('')
  const [advanced, expand] = useState(!!replay || !!(params.has('from') && origin?.error))
  const [flow, setFlow] = useDraft<Flow>(key + 'flow', source?.flow ?? (source ? defaultFlow() : cfg.flow!))
  const [fault, inject] = useDraft<Parameters['fault']>(key + 'fault', source?.fault)
  const model = lock
    ? source!.model
    : (available.find((m) => m.id === modelId) ?? available.find((m) => m.id === data.defaultId)!)
  const prompt =
    lock || version === -1 ? source!.prompt : (history.find((p) => p.version === version) ?? history[0])
  const status = prior ? inspect(prior, now).status : undefined
  const busy = status === '运行中' || status === '已暂停'
  const mismatch = source && !lock && (!saved || JSON.stringify(saved) !== JSON.stringify(source.model))
  const inputs: Parameters = {
    agent,
    sector,
    sources: selected,
    model,
    prompt,
    material,
    flow,
    fault,
    originId: source?.originId ?? savedSet?.originId ?? transfer?.id,
    inputTitle: source?.inputTitle ?? savedSet?.inputTitle ?? item?.title,
  }
  const changed =
    prior &&
    !busy &&
    (sector !== prior.params.sector ||
      model.id !== prior.params.model.id ||
      prompt.version !== prior.params.prompt.version ||
      prompt.text !== prior.params.prompt.text ||
      material !== prior.params.material ||
      selected.join() !== prior.params.sources.join() ||
      fault !== prior.params.fault ||
      JSON.stringify(prior.params.flow ?? defaultFlow()) !== JSON.stringify(flow))
  const enabled = profile(data, agent).enabled
  useEffect(() => {
    if (busy && window.matchMedia('(max-width:760px)').matches)
      document.querySelector('.dv-progress')?.scrollIntoView({ block: 'start' })
  }, [busy])
  function clearDraft() {
    for (const name of drafts.keys()) if (name.startsWith(key)) drafts.delete(name)
  }
  function run(mode: 'start' | 'single' | 'queue' = 'start') {
    const issue = runnableIssue(data, lock ? { ...inputs, model: cfg.model } : inputs)
    showError(issue)
    if (issue || busy) return
    if (mode === 'queue') {
      const job = makeJob(inputs, Date.now(), 0, origin?.id)
      update({ queue: [...data.queue, job] })
      message('已加入本地队列')
      clearDraft()
      navigate('/dev/queue')
      return
    }
    try {
      const execution = simulate(inputs, {
        previous: origin?.id,
        breakpoints: true,
        until: mode === 'single' ? (replay ? fromIndex : 0) : undefined,
        reuse: replay ? { run: replay, from: fromIndex } : undefined,
      })
      clearDraft()
      add(execution)
      navigate('/dev/debug?run=' + execution.id, { replace: true })
    } catch (e) {
      showError((e as Error).message)
    }
  }
  function saveDataset() {
    const item = {
      name: name.trim(),
      id: crypto.randomUUID(),
      date: Date.now(),
      sector,
      sources: selected,
      material,
      originId: inputs.originId,
      inputTitle: inputs.inputTitle,
    }
    update({ datasets: [item, ...data.datasets] })
    saveDialog(false)
    message('已保存到测试数据集')
  }
  return (
    <>
      <Heading title="Agent 调试台">
        {agent === '市场情报' && <MarketLink primary />}
        <Link className="dv-btn" to={labUrl(agent, origin?.id)} state={{ seed: inputs }}>
          <FlaskConical />
          A/B 实验
        </Link>
        <Link className="dv-btn" to={logUrl(agent)}>
          <ScrollText />
          执行日志
        </Link>
      </Heading>
      <div className="dv-agent-bar dv-panel">
        <AgentPicker agent={agent} change={(a) => navigate(debugUrl(a))} disabled={!!busy} />
        <div className="dv-actions">
          <span className="dv-status" data-status={enabled ? '成功' : '已停止'}>
            <i />
            {enabled ? '已启用' : '已停用'}
          </span>
          <Link className="dv-text" to={flowUrl(agent)}>
            <WorkflowIcon />
            工作流 v{flow.version}
            {flow.custom ? ' 临时' : ''} · {flow.nodes.length} 节点
            <ChevronRight />
          </Link>
        </div>
      </div>
      {!enabled && (
        <p className="dv-alert">
          该 Agent 已停用。
          <Link className="dv-link" to={'/dev/agents?agent=' + encodeURIComponent(agent)}>
            前往管理
          </Link>
        </p>
      )}
      {sourceId && !origin && <p className="dv-alert">未找到原执行记录，已载入默认调试参数。</p>}
      {inputs.originId && (
        <p className="dv-note">
          输入来自上游任务{' '}
          <Link className="dv-link" to={runUrl(inputs.originId)}>
            {inputs.originId}
          </Link>
          。
          {item && (item.title + ' ' + item.content).replace(/\s+/g, ' ').length > 1200
            ? '已截取前 1200 字，可在下方修改。'
            : '已复制到本次沙盒调试。'}
        </p>
      )}
      {params.has('from') && origin && (
        <div className="dv-note">
          {replay
            ? '从「' +
              nodeName(flow.nodes[fromIndex], agent) +
              '」重跑，前 ' +
              fromIndex +
              ' 个节点复用 ' +
              origin.id +
              ' 的快照。' +
              (lock ? '本次不会产生模型调用。' : '')
            : '已载入 ' + origin.id + ' 的输入和提示词，调整参数后可与原结果对比。'}
          {replay && (
            <Link className="dv-link" to={'/dev/debug?from=' + origin.id}>
              改为从头调试
            </Link>
          )}
        </div>
      )}
      {mismatch && (
        <div className="dv-note">原模型已变更或停用，本次将使用下方选择的当前配置。历史快照保持不变。</div>
      )}
      {changed && (
        <div className="dv-note">参数已调整。右侧过程和输出仍对应上一次调试，重新运行后可对比两次结果。</div>
      )}
      <div className="dv-split">
        <form
          className="dv-panel dv-controls"
          onSubmit={(e) => {
            e.preventDefault()
            run()
          }}
        >
          <header className="dv-section">
            <h2>输入参数</h2>
            <Link className="dv-link" to={'/dev/data?view=sets&agent=' + encodeURIComponent(agent)}>
              <Database />
              测试数据集
            </Link>
          </header>
          <fieldset disabled={busy}>
            <fieldset className="dv-input-set" disabled={!!replay}>
              <div className="dv-field">
                <span>业务线</span>
                <div className="dv-sectors">
                  {(['mobile', 'plate'] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={sector === s} onClick={() => chooseSector(s)}>
                      {sectors[s]}
                    </button>
                  ))}
                </div>
              </div>
              <div className="dv-field">
                <span>
                  数据来源 <small>本地样例</small>
                </span>
                <div className="dv-sources">
                  {sources.map((s) => (
                    <label key={s}>
                      <input
                        type="checkbox"
                        checked={selected.includes(s)}
                        onChange={(e) =>
                          setSources(e.target.checked ? [...selected, s] : selected.filter((x) => x !== s))
                        }
                      />
                      {s}
                    </label>
                  ))}
                </div>
              </div>
              <label className="dv-field">
                <span>
                  输入资料 <small>每行一条</small>
                </span>
                <textarea
                  aria-label="输入资料"
                  rows={2}
                  placeholder={
                    sector === 'mobile' ? '例如，工作号码怎么选才好记？' : '例如，车牌偏好该怎么排序？'
                  }
                  maxLength={1200}
                  value={material}
                  onChange={(e) => setMaterial(e.target.value)}
                />
              </label>
            </fieldset>
            <div className="dv-between">
              <small>{material.length} / 1200 字</small>
              <button
                type="button"
                className="dv-link"
                onClick={() => {
                  rename('')
                  saveDialog(true)
                }}
                disabled={
                  (!selected.length && !material.trim()) ||
                  material.split('\n').filter((s) => s.trim()).length > 12
                }
              >
                保存为数据集
              </button>
            </div>
            {lock ? (
              <p className="dv-note">
                使用原始返回 · {model.name} · Prompt v{prompt.version}
              </p>
            ) : (
              <>
                <div className="dv-field">
                  <span>
                    模型选择
                    <Link className="dv-link" to="/dev/models">
                      模型配置
                      <ChevronRight />
                    </Link>
                  </span>
                  <ModelPicker model={model} change={(m) => setModel(m.id)} />
                </div>
                <div className="dv-field">
                  <span>Prompt 版本</span>
                  <div className="dv-line">
                    <PromptPicker agent={agent} prompt={prompt} change={(p) => selectPrompt(p.version)} />
                    <button className="dv-btn" type="button" onClick={() => edit(true)}>
                      <FilePenLine />
                      编辑提示词
                    </button>
                  </div>
                </div>
              </>
            )}
            <button
              type="button"
              className="dv-advanced"
              aria-expanded={advanced}
              onClick={() => expand(!advanced)}
            >
              <SlidersHorizontal />
              高级参数与断点
              <small>
                {fault && fault !== 'none'
                  ? '已注入超时'
                  : flow.nodes.filter((n) => n.pause).length + ' 个断点'}
              </small>
              <ChevronRight />
            </button>
            {advanced && (
              <Runtime
                agent={agent}
                flow={flow}
                patch={(part) => setFlow({ ...flow, ...part, custom: true })}
                start={replay ? fromIndex : 0}
                modelLocked={lock}
                fault={fault}
                inject={inject}
              />
            )}
          </fieldset>
          {error && (
            <p role="alert" className="dv-alert">
              {error}
            </p>
          )}
          <footer>
            {busy && prior ? (
              <button className="dv-btn dv-stop" type="button" onClick={() => stop(prior.id)}>
                <Square fill="currentColor" />
                停止调试
              </button>
            ) : (
              <>
                <button key="start" className="dv-btn dv-primary" disabled={!enabled} type="submit">
                  {prior ? (
                    <>
                      <RotateCcw />
                      重新运行
                    </>
                  ) : (
                    <>
                      <Play fill="currentColor" />
                      {replay ? '从此处运行' : '开始调试'}
                    </>
                  )}
                </button>
                {!lock && (
                  <button className="dv-btn" type="button" disabled={!enabled} onClick={() => run('single')}>
                    <StepForward />
                    单步
                  </button>
                )}
                {!replay && (
                  <button
                    className="dv-btn"
                    type="button"
                    disabled={!enabled}
                    aria-label="加入队列"
                    title="加入队列"
                    onClick={() => run('queue')}
                  >
                    <ListPlus />
                  </button>
                )}
              </>
            )}
            {prior && !busy && (
              <button
                className="dv-icon"
                type="button"
                title="查看输出"
                aria-label="查看输出"
                onClick={() => document.getElementById('dv-output')?.scrollIntoView({ block: 'start' })}
              >
                <ArrowDown />
              </button>
            )}
          </footer>
        </form>
        <Progress run={prior} agent={agent} flow={flow} />
      </div>
      {prior && <Report run={prior} />}
      {editing && (
        <PromptEditor
          agent={agent}
          current={prompt}
          close={() => edit(false)}
          save={(p) => {
            selectPrompt(p.version)
            edit(false)
          }}
        />
      )}
      {saveSet && (
        <Dialog title="保存测试数据集" close={() => saveDialog(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) saveDataset()
            }}
          >
            <div className="dv-form-body">
              <label className="dv-field">
                数据集名称
                <input
                  required
                  value={name}
                  placeholder="例如，工作号码客户提问"
                  maxLength={40}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <p className="dv-muted">
                仅保存业务线、来源和输入资料。之后可以在不同的 Agent 和 A/B 实验中复用。
              </p>
            </div>
            <footer>
              <button className="dv-btn dv-primary" disabled={!name.trim()}>
                保存数据集
              </button>
            </footer>
          </form>
        </Dialog>
      )}
    </>
  )
}
