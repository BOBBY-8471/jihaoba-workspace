import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowDown,
  ArrowDownRight,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  CirclePause,
  GripVertical,
  History,
  Play,
  Plus,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from 'lucide-react'
import { sectors } from '../model.ts'
import { simulate } from './engine.ts'
import type { Agent } from './catalog.ts'
import { inputsFor, revisions, runnableIssue } from './session.ts'
import { useDev, useDraft } from './state.tsx'
import { debugUrl, Dialog, Heading, stamp } from './ui.tsx'
import {
  additions,
  checkFlow,
  defaultFlow,
  describe,
  editable,
  flowUrl,
  nodeName,
  promptUrl,
} from './workflow.ts'
import type { Flow, Node } from './workflow.ts'
import { AgentPicker, Generation, NodeIcon, Operation, Scoring, useAgent } from './Controls.tsx'

function differences(old: Flow, next: Flow, agent: Agent) {
  const items: string[] = []
  for (const [k, label] of [
    ['limit', '条数'],
    ['budget', 'Token 上限'],
    ['timeout', '超时'],
    ['retries', '重试'],
    ['threshold', '入选门槛'],
    ['weights', '评分权重'],
  ] as const)
    if (String(old[k]) !== String(next[k])) items.push(label + ' ' + old[k] + ' → ' + next[k])
  for (const n of next.nodes) {
    const i = old.nodes.findIndex((x) => x.id === n.id)
    const a = old.nodes[i]
    const label = nodeName(n, agent)
    if (!a) items.push('新增' + label)
    else if (a.off !== n.off || a.value !== n.value) items.push(label + ' · ' + describe(n, next, agent))
    else if (!!a.pause !== !!n.pause) items.push(label + (n.pause ? '添加断点' : '取消断点'))
  }
  for (const n of old.nodes)
    if (!next.nodes.some((x) => x.id === n.id)) items.push('移除' + nodeName(n, agent))
  if (next.nodes.length === old.nodes.length && next.nodes.some((n, i) => n.id !== old.nodes[i].id))
    items.push('调整节点顺序')
  return items.join('，') || '沿用原配置'
}

export default function Workflow() {
  const { data, update, add, message } = useDev()
  const agent = useAgent()
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const history = revisions(data, agent)
  const latest = history[0]
  const [flow, set] = useDraft('flow:' + agent, latest)
  const [undo, back] = useState<Flow[]>([])
  const [redo, forward] = useState<Flow[]>([])
  const [id, select] = useDraft('node:' + agent, query.get('node') || 'generate')
  const [inserting, insert] = useState(false)
  const [prior, showVersions] = useState(false)
  const [drag, moveDrag] = useState('')
  const index = Math.max(
    0,
    flow.nodes.findIndex((n) => n.id === id),
  )
  const node = flow.nodes[index]
  const adjustable = editable(node)
  const dirty = JSON.stringify(latest) !== JSON.stringify(flow)
  const params = { ...inputsFor(data, agent), flow }
  const issue = checkFlow(flow)
  const invalid = runnableIssue(data, params)
  const preview = invalid ? null : simulate(params, { id: 'preview' })
  function patch(part: Partial<Flow>) {
    back([...undo.slice(-39), flow])
    forward([])
    set({ ...flow, ...part })
  }
  function modify(part: Partial<Node>) {
    patch({ nodes: flow.nodes.map((x) => (x === node ? { ...x, ...part } : x)) })
  }
  function swap(from: number, to: number) {
    const nodes = [...flow.nodes]
    if (!nodes[from] || !nodes[to] || !editable(nodes[from]) || !editable(nodes[to]) || from === to) return
    const [item] = nodes.splice(from, 1)
    nodes.splice(to, 0, item)
    select(item.id)
    patch({ nodes })
  }
  function addNode(kind: (typeof additions)[number]) {
    const nodes = [...flow.nodes]
    const item = { kind, id: crypto.randomUUID(), value: kind === 'take' ? '3' : '' }
    nodes.splice(Math.min(index + 1, nodes.length - 2), 0, item)
    patch({ nodes })
    select(item.id)
    insert(false)
  }
  function save() {
    if (issue || !dirty) return
    const version = { ...flow, date: Date.now(), version: latest.version + 1 }
    update({ flows: { ...data.flows, [agent]: [version, ...history] } })
    set(version)
    back([])
    forward([])
    message('工作流 v' + version.version + ' 已保存，后续调试默认使用此版本。')
  }
  function test() {
    if (invalid) {
      message(invalid)
      return
    }
    const run = simulate(dirty ? { ...params, flow: { ...flow, custom: true } } : params, {
      breakpoints: true,
    })
    add(run)
    navigate('/dev/debug?run=' + run.id)
  }
  function switchAgent(next: Agent) {
    navigate(flowUrl(next))
  }
  return (
    <>
      <Heading
        title="工作流编排"
        extra={
          <span
            className="dv-chip"
            title={dirty ? '切换页面会保留草稿，刷新前请保存版本。' : '当前已保存版本'}
          >
            {dirty ? '未保存' : 'v' + latest.version}
          </span>
        }
      >
        <button className="dv-btn" onClick={() => showVersions(true)}>
          <History />
          历史版本
        </button>
        <button className="dv-btn" onClick={test}>
          <Play />
          试运行
        </button>
        <button className="dv-btn dv-primary" disabled={!dirty || !!issue} onClick={save}>
          <Save />
          保存版本
        </button>
      </Heading>
      <section className="dv-panel dv-builder">
        <header className="dv-section">
          <AgentPicker agent={agent} change={switchAgent} />
          <div className="dv-actions">
            <button
              className="dv-icon"
              aria-label="撤销"
              disabled={!undo.length}
              onClick={() => {
                set(undo.at(-1)!)
                back(undo.slice(0, -1))
                forward([...redo, flow])
              }}
            >
              <Undo2 />
            </button>
            <button
              className="dv-icon"
              aria-label="重做"
              disabled={!redo.length}
              onClick={() => {
                set(redo.at(-1)!)
                forward(redo.slice(0, -1))
                back([...undo, flow])
              }}
            >
              <Redo2 />
            </button>
            <i className="dv-rule" />
            <button className="dv-btn" disabled={flow.nodes.length >= 12} onClick={() => insert(true)}>
              <Plus />
              添加节点
            </button>
          </div>
        </header>
        <div className="dv-canvas-layout">
          <div className="dv-canvas">
            <div className="dv-between">
              <span>
                {flow.nodes.length} 个节点 · {flow.nodes.filter((n) => n.pause).length} 个断点
              </span>
              <span>{sectors[params.sector]} · 预演</span>
            </div>
            <div className="dv-graph">
              {flow.nodes.map((n, i) => {
                const row = Math.floor(i / 2)
                const step = preview?.steps[i]
                const last = i === flow.nodes.length - 1
                return (
                  <button
                    key={n.id}
                    aria-label={'选择节点 ' + (i + 1) + ' ' + nodeName(n, agent)}
                    aria-pressed={n === node}
                    data-off={!!n.off}
                    draggable={editable(n)}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', n.id)
                      moveDrag(n.id)
                    }}
                    onDragEnd={() => moveDrag('')}
                    onDragOver={(e) => {
                      if (editable(n) && drag) e.preventDefault()
                    }}
                    onDrop={(e) => {
                      e.preventDefault()
                      swap(
                        flow.nodes.findIndex((x) => x.id === drag),
                        i,
                      )
                      moveDrag('')
                    }}
                    className="dv-block"
                    data-draggable={editable(n)}
                    style={{ gridRow: row + 1, gridColumn: (row % 2 ? 1 - (i % 2) : i % 2) + 1 }}
                    onClick={() => select(n.id)}
                  >
                    <span className="dv-between">
                      <NodeIcon node={n} />
                      <span className="dv-line">
                        {n.pause && <CirclePause className="dv-break" />}
                        {editable(n) && <GripVertical />}
                        {String(i + 1).padStart(2, '0')}
                      </span>
                    </span>
                    <strong>{nodeName(n, agent)}</strong>
                    <small title={describe(n, flow, agent)}>
                      {n.off
                        ? '已跳过'
                        : n.kind === 'generate'
                          ? params.model.name
                          : describe(n, flow, agent)}
                    </small>
                    <span className="dv-block-stats">
                      {step ? step.count + ' 条' : '—'}
                      <span>{step ? step.ms + ' ms' : '未执行'}</span>
                    </span>
                    {!last && (
                      <i className={'dv-edge ' + (i % 2 ? 'dv-edge-down' : row % 2 ? 'dv-edge-left' : '')}>
                        <ArrowRight />
                      </i>
                    )}
                  </button>
                )
              })}
            </div>
            <div className="dv-canvas-foot">
              <GripVertical />
              拖动处理节点调整顺序，点击节点可编辑参数。
            </div>
          </div>
          <aside className="dv-inspector">
            <div className="dv-line">
              <NodeIcon node={node} />
              <div>
                <small>节点 {String(index + 1).padStart(2, '0')}</small>
                <h3>{nodeName(node, agent)}</h3>
              </div>
              {adjustable && (
                <button
                  role="switch"
                  aria-checked={!node.off}
                  aria-label="启用节点"
                  className="dv-switch"
                  onClick={() => modify({ off: !node.off })}
                >
                  <i />
                </button>
              )}
            </div>
            <div className="dv-inspector-fields" key={node.id}>
              {node.kind === 'source' ? (
                <>
                  <strong>
                    {sectors[params.sector]} · {params.sources.join('、') || '仅手动输入'}
                  </strong>
                  <small>预演按该 Agent 默认业务线和来源计算。在调试台可换成自己的测试数据。</small>
                  <Link className="dv-link" to={'/dev/agents?agent=' + encodeURIComponent(agent)}>
                    配置默认输入
                    <ChevronRight />
                  </Link>
                </>
              ) : node.kind === 'generate' ? (
                <>
                  <div className="dv-between">
                    <b>{params.model.name}</b>
                    <Link to={promptUrl(agent, params.prompt.version)} className="dv-link">
                      Prompt v{params.prompt.version}
                      <ChevronRight />
                    </Link>
                  </div>
                  <Generation flow={flow} change={patch} />
                </>
              ) : node.kind === 'review' ? (
                agent === '市场情报' ? (
                  <Scoring flow={flow} change={patch} />
                ) : (
                  <p>核对稿件中的来源和制作依据，保留生成的文字与原始资料。</p>
                )
              ) : (
                <Operation node={node} change={modify} />
              )}
              {index < flow.nodes.length - 1 && (
                <label className="dv-check">
                  <input
                    type="checkbox"
                    checked={!!node.pause}
                    onChange={(e) => modify({ pause: e.target.checked })}
                  />
                  执行后暂停（断点）
                </label>
              )}
              {adjustable && (
                <div className="dv-actions">
                  <button className="dv-btn" disabled={index <= 1} onClick={() => swap(index, index - 1)}>
                    <ArrowUp />
                    上移
                  </button>
                  <button
                    className="dv-btn"
                    disabled={index >= flow.nodes.length - 3}
                    onClick={() => swap(index, index + 1)}
                  >
                    <ArrowDown />
                    下移
                  </button>
                  {additions.some((k) => k === node.kind) && (
                    <button
                      className="dv-icon dv-danger"
                      aria-label="移除节点"
                      onClick={() => {
                        patch({ nodes: flow.nodes.filter((x) => x !== node) })
                        select(flow.nodes[index - 1].id)
                      }}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              )}
            </div>
            {(invalid || preview?.error) && (
              <p className="dv-alert" role="alert">
                {invalid || preview?.error}
              </p>
            )}
            {preview && (
              <div className="dv-mini-trace">
                <div className="dv-between">
                  <strong>节点预演</strong>
                  <small>不计入记录</small>
                </div>
                {preview.steps[index] ? (
                  <>
                    <div className="dv-line">
                      {index ? preview.steps[index - 1].count : preview.raw.length} 条输入 <ArrowRight />{' '}
                      {preview.steps[index].count} 条输出
                    </div>
                    {preview.steps[index].dropped?.map(([k, reason]) => (
                      <p key={k}>
                        #{k + 1} · {reason}
                      </p>
                    ))}
                    <details>
                      <summary>查看样例明细</summary>
                      {preview.steps[index].keys?.map((k) => (
                        <p key={k}>
                          #{k + 1}　
                          {preview.generated?.find((d) => d.row === k && index >= flow.nodes.length - 2)
                            ?.title ?? preview.raw[k].text}
                        </p>
                      ))}
                    </details>
                  </>
                ) : (
                  <small>上游已中止</small>
                )}
              </div>
            )}
            {dirty && (
              <button
                className="dv-text dv-discard"
                onClick={() => {
                  patch(latest)
                  select('generate')
                }}
              >
                还原到 v{latest.version}
              </button>
            )}
            <Link className="dv-link" to={debugUrl(agent)}>
              使用已保存版本调试
              <ArrowDownRight />
            </Link>
          </aside>
        </div>
      </section>
      {inserting && (
        <Dialog title="添加处理节点" close={() => insert(false)}>
          <div className="dv-form-body">
            <small>添加到选中节点之后，处理节点始终位于模型生成之前。</small>
            {additions.map((kind, i) => (
              <button className="dv-choice" key={kind} onClick={() => addNode(kind)}>
                <NodeIcon node={{ kind, id: kind }} />
                <span>
                  <strong>{nodeName({ kind, id: kind }, agent)}</strong>
                  <small>
                    {['只留下包含指定词的资料', '移除包含指定词的资料', '控制进入后续步骤的资料条数'][i]}
                  </small>
                </span>
                <Plus />
              </button>
            ))}
          </div>
        </Dialog>
      )}
      {prior && (
        <Dialog title="工作流历史版本" close={() => showVersions(false)} wide>
          <div className="dv-form-body">
            {history.map((f, i) => (
              <div className="dv-choice" key={f.version}>
                <span>
                  <b>
                    v{f.version} · {f.date ? stamp(f.date) : '初始版本'}
                  </b>
                  <small>
                    {f.nodes.length} 个节点 ·{' '}
                    {history[i + 1] ? differences(history[i + 1], f, agent) : '内置工作流'}
                  </small>
                </span>
                {i === 0 && !dirty ? (
                  <span className="dv-status" data-status="成功">
                    <Check />
                    当前
                  </span>
                ) : (
                  <button
                    className="dv-link"
                    onClick={() => {
                      patch({ ...f, version: latest.version, date: latest.date })
                      showVersions(false)
                    }}
                  >
                    载入为草稿
                  </button>
                )}
              </div>
            ))}
            <button
              className="dv-text"
              onClick={() => {
                patch({ ...defaultFlow(), version: latest.version })
                showVersions(false)
              }}
            >
              载入内置默认配置
            </button>
          </div>
        </Dialog>
      )}
    </>
  )
}
