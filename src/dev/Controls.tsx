import {
  ArrowDownToLine,
  Braces,
  BrushCleaning,
  CircleCheckBig,
  Columns2,
  CopyMinus,
  Filter,
  MessagesSquare,
  ScanSearch,
  SearchX,
} from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { agents, isAgent, isRunnable } from './catalog.ts'
import type { Agent, Model, Prompt } from './catalog.ts'
import { useDev, versions } from './state.tsx'
import { Face, Select } from './ui.tsx'
import { dimensions } from './workflow.ts'
import type { Flow, Node } from './workflow.ts'

export function useAgent() {
  const [query] = useSearchParams()
  const a = query.get('agent')
  return isAgent(a) ? a : agents[0]
}
export function AgentPicker({
  agent,
  change,
  disabled,
}: {
  agent: Agent
  change: (a: Agent) => void
  disabled?: boolean
}) {
  return (
    <div className="dv-line dv-agent-picker">
      <Face agent={agent} />
      <Select
        aria-label="选择 Agent"
        value={agent}
        onChange={(e) => change(e.target.value as Agent)}
        disabled={disabled}
      >
        {agents.map((a) => (
          <option key={a} value={a}>
            {a} Agent
          </option>
        ))}
      </Select>
    </div>
  )
}
export function ModelPicker({
  model,
  change,
  label = '模型选择',
}: {
  model: Model
  change: (m: Model) => void
  label?: string
}) {
  const { data } = useDev()
  const available = data.models.filter(isRunnable)
  return (
    <Select
      aria-label={label}
      value={model.id}
      onChange={(e) => change(available.find((m) => m.id === e.target.value)!)}
    >
      {available.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name} · {m.style}
          {m.id === data.defaultId ? '（默认）' : ''}
        </option>
      ))}
    </Select>
  )
}
export function PromptPicker({
  agent,
  prompt,
  change,
  label = 'Prompt 版本',
}: {
  agent: Agent
  prompt: Prompt
  change: (p: Prompt) => void
  label?: string
}) {
  const { data } = useDev()
  const history = versions(data, agent)
  return (
    <Select
      aria-label={label}
      value={prompt.experimental ? -1 : prompt.version}
      onChange={(e) => change(history.find((p) => p.version === +e.target.value)!)}
    >
      {prompt.experimental && <option value={-1}>实验草稿（基于 v{prompt.version}）</option>}
      {history.map((p, i) => (
        <option key={p.version} value={p.version}>
          v{p.version}
          {i === 0 ? ' · 最新' : ''}
          {p.note ? ' · ' + p.note : ''}
        </option>
      ))}
    </Select>
  )
}
export function NodeIcon({ node }: { node: Node }) {
  const Icon =
    {
      source: ArrowDownToLine,
      clean: BrushCleaning,
      dedupe: CopyMinus,
      relate: ScanSearch,
      generate: MessagesSquare,
      review: CircleCheckBig,
      filter: Filter,
      exclude: SearchX,
      take: Columns2,
    }[node.kind] ?? Braces
  return (
    <span className="dv-node-icon" data-kind={node.kind}>
      <Icon />
    </span>
  )
}
export function Numeric({
  label,
  value,
  min = 0,
  max,
  change,
  hint,
}: {
  label: string
  value: number
  min?: number
  max: number
  change: (v: number) => void
  hint?: string
}) {
  return (
    <label className="dv-field">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        aria-label={label}
        type="number"
        required
        min={min}
        max={max}
        value={Number.isFinite(value) ? value : ''}
        onChange={(e) => change(e.target.valueAsNumber)}
      />
    </label>
  )
}
export function Scoring({ flow, change }: { flow: Flow; change: (patch: Partial<Flow>) => void }) {
  const sum = flow.weights.reduce((a, b) => a + b, 0)
  return (
    <>
      <Numeric
        label="最低入选分"
        hint="0–100"
        value={flow.threshold}
        max={100}
        change={(threshold) => change({ threshold })}
      />
      <div className="dv-between">
        <strong>评分权重</strong>
        <span className={sum === 100 ? 'dv-good' : 'dv-danger'}>
          合计 {Number.isFinite(sum) ? sum : '—'} / 100
        </span>
      </div>
      <div className="dv-weight-bar">
        {flow.weights.map((v, i) => (
          <i key={i} style={{ width: (Math.max(0, v) || 0) + '%' }} />
        ))}
      </div>
      <div className="dv-pairs">
        {dimensions.map((d, i) => (
          <Numeric
            key={d}
            label={d}
            value={flow.weights[i]}
            max={100}
            change={(v) => change({ weights: flow.weights.map((w, k) => (k === i ? v : w)) })}
          />
        ))}
      </div>
      <small>各项得分按命中情况乘以权重后取整。低于门槛的选题仍可在评分节点查看。</small>
    </>
  )
}
export function Generation({ flow, change }: { flow: Flow; change: (patch: Partial<Flow>) => void }) {
  return (
    <>
      <div className="dv-pairs">
        <Numeric label="生成条数" max={12} value={flow.limit} change={(limit) => change({ limit })} />
        <Numeric
          label="输出 Token 上限"
          min={64}
          max={32768}
          value={flow.budget}
          change={(budget) => change({ budget })}
        />
        <Numeric
          label="超时（毫秒）"
          min={100}
          max={30000}
          value={flow.timeout}
          change={(timeout) => change({ timeout })}
        />
        <Numeric
          label="超时重试次数"
          max={3}
          value={flow.retries}
          change={(retries) => change({ retries })}
        />
      </div>
      <small>
        条数设为 0 时跟随提示词和模型策略，最多 12 条。输出过长会中止本次调试，超时最多重试 3 次。
      </small>
    </>
  )
}
export function Operation({ node, change }: { node: Node; change: (patch: Partial<Node>) => void }) {
  const options = {
    clean: [
      ['normal', '压缩连续空格'],
      ['trim', '只去掉首尾空格'],
    ],
    dedupe: [
      ['loose', '忽略空格、标点及大小写'],
      ['exact', '全文精确匹配'],
    ],
    relate: [
      ['all', '标注匹配词，保留全部'],
      ['strict', '仅保留命中业务词的资料'],
    ],
  }
  if (node.kind === 'filter' || node.kind === 'exclude')
    return (
      <>
        <label className="dv-field">
          关键词
          <textarea
            rows={3}
            maxLength={120}
            value={node.value ?? ''}
            placeholder="尾号，工作号码"
            onChange={(e) => change({ value: e.target.value })}
          />
        </label>
        <small>用逗号、空格或换行分隔。{node.kind === 'exclude' ? '排除' : '保留'}包含任一词的资料。</small>
      </>
    )
  if (node.kind === 'take')
    return (
      <Numeric
        label="保留前几条"
        min={1}
        max={20}
        value={node.value ? Number(node.value) : NaN}
        change={(n) => change({ value: Number.isNaN(n) ? '' : String(n) })}
      />
    )
  if (node.kind !== 'clean' && node.kind !== 'dedupe' && node.kind !== 'relate') return null
  const values = options[node.kind]
  return (
    <label className="dv-field">
      处理方式
      <Select
        value={node.value ?? values[0][0]}
        aria-label="处理方式"
        onChange={(e) => change({ value: e.target.value })}
      >
        {values.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </Select>
    </label>
  )
}
