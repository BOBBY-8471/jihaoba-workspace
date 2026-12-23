import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Check,
  Minus,
  X,
  ChevronDown,
  LoaderCircle,
  ArrowUpRight,
  Download,
  FileText,
  Terminal,
  ArrowRight,
  Clock3,
  Coins,
  Wallet,
  GitCompareArrows,
  CircleAlert,
  ScanLine,
  Braces,
} from 'lucide-react'
import { sectors } from '../model.ts'
import { outputLabel, promptName } from './catalog.ts'
import type { Agent } from './catalog.ts'
import { flowOf, inspect, modelStep, trace } from './engine.ts'
import type { Run, Output } from './engine.ts'
import { defaultFlow, describe, flowUrl, nodeName, labUrl } from './workflow.ts'
import type { Flow } from './workflow.ts'
import { CallDetails, StepDialog, JsonBlock as Code, nodeUrl } from './Trace.tsx'
import { useDev } from './state.tsx'
import { amount, downloadJSON, integer, runUrl, seconds, Select, stamp, StatusTag } from './ui.tsx'

export function Progress({
  run,
  agent,
  detail = false,
  flow,
}: {
  run?: Run
  agent: Agent
  detail?: boolean
  flow?: Flow
}) {
  const { now, resume } = useDev()
  const [params, setParams] = useSearchParams()
  const target = params.has('node') && detail ? Number(params.get('node')) : -1
  const [active, open] = useState(-1)
  const view = run && inspect(run, now)
  const current = run ? flowOf(run) : (flow ?? defaultFlow())
  const steps =
    view?.steps ??
    current.nodes.map((n) => ({
      name: nodeName(n, agent),
      state: '等待',
      count: 0,
      detail: describe(n, current, agent),
      ms: 0,
      reused: false,
      off: n.off,
    }))
  const selected = active >= 0 ? active : target
  function close() {
    open(-1)
    if (detail && params.has('node')) {
      const next = new URLSearchParams(params)
      next.delete('node')
      setParams(next, { replace: true })
    }
  }
  return (
    <section className="dv-panel dv-progress">
      <header className="dv-section">
        <div className="dv-line">
          <h2>执行过程</h2>
          {run && !detail && (
            <Link className="dv-link" to={runUrl(run.id)}>
              {run.id}
              <ArrowUpRight />
            </Link>
          )}
        </div>
        {view ? (
          <StatusTag status={view.status} />
        ) : (
          <span className="dv-status">
            <i />
            等待调试
          </span>
        )}
      </header>
      <small className="dv-node-hint">
        {run ? '点击节点检查输入、输出与处理明细' : '点击节点可进入工作流编排，调整处理方式'}
      </small>
      <ol className="dv-steps">
        {steps.map(({ name, state, count, detail, ms, reused, off }, i) => (
          <li key={i} data-step={state}>
            {run ? (
              <button
                className="dv-step-hit"
                aria-label={'检查节点 ' + (i + 1) + ' ' + name}
                onClick={() => open(i)}
              >
                <ArrowUpRight />
              </button>
            ) : (
              <Link
                className="dv-step-hit"
                aria-label={'配置节点 ' + (i + 1) + ' ' + name}
                to={flowUrl(agent, current.nodes[i].id)}
              >
                <ArrowUpRight />
              </Link>
            )}
            <span>
              {state === '成功' ? (
                <Check />
              ) : state === '失败' ? (
                <X />
              ) : state === '已停止' ? (
                <Minus />
              ) : state === '运行中' ? (
                <LoaderCircle className="dv-spin" />
              ) : (
                i + 1
              )}
            </span>
            <div>
              <strong>
                {name}
                {current.nodes[i].pause && <i className="dv-bp" title="执行后暂停" />}
              </strong>
              <small>
                {reused
                  ? '复用上游快照'
                  : state === '运行中'
                    ? '执行中…'
                    : state === '已停止'
                      ? '本次调试已停止'
                      : detail}
              </small>
            </div>
            <b>{state === '成功' ? (off ? '跳过' : count + ' 条') : state === '失败' ? '失败' : ''}</b>
            <time>{state === '等待' || reused || off ? '—' : ms < 1000 ? ms + ' ms' : seconds(ms)}</time>
          </li>
        ))}
      </ol>
      {run && steps[selected] && <StepDialog run={run} initial={selected} close={close} />}
      {run && view?.status === '已暂停' && (
        <div className="dv-resume">
          <small>已停在第 {run.steps.length} 个节点后</small>
          <button className="dv-btn" onClick={() => resume(run.id, true)}>
            下一步
          </button>
          <button className="dv-btn dv-primary" onClick={() => resume(run.id)}>
            继续运行
          </button>
        </div>
      )}
      {run?.error && view?.status === '失败' && (
        <p className="dv-alert">
          <CircleAlert />
          {run.error}
        </p>
      )}
      <div className="dv-totals">
        <div>
          <small>
            <Clock3 />
            用时
          </small>
          <b>{view ? seconds(view.elapsed) : '—'}</b>
        </div>
        <div>
          <small>
            <Coins />
            预估 Token
          </small>
          <b>{view ? integer(view.tokens) : '—'}</b>
        </div>
        <div>
          <small>
            <Wallet />
            预估费用
          </small>
          <b>{view ? amount(view.cost) : '—'}</b>
        </div>
      </div>
    </section>
  )
}

function Result({ item, index, run }: { item: Output; index: number; run?: Run }) {
  return (
    <article className="dv-result">
      <div className="dv-result-head">
        <span>{String(index + 1).padStart(2, '0')}</span>
        <h3>{item.title}</h3>
        {item.score != null && <b>{item.score} 分</b>}
      </div>
      <p>{item.content}</p>
      <details>
        <summary>
          <ChevronDown />
          {item.score != null ? '原始资料与评分依据' : '原始资料与制作依据'}
        </summary>
        <div>
          <p>
            <b>{item.origin.source}</b>　{item.origin.text}
          </p>
          {item.reasons.map((s) => (
            <p key={s}>{s}</p>
          ))}
          {run && (
            <Link className="dv-link" to={nodeUrl(run, modelStep(run))}>
              查看模型输入与返回
              <ArrowRight />
            </Link>
          )}
        </div>
      </details>
    </article>
  )
}
function PromptTrace({ run }: { run: Run }) {
  const { now } = useDev()
  const called = inspect(run, now).steps[modelStep(run)].state !== '等待'
  return (
    <>
      <section className="dv-raw">
        <h3>原始输入 · {run.raw.length} 条</h3>
        {run.raw.map((r, i) => (
          <div key={i}>
            <span>{r.source}</span>
            <p>{r.text}</p>
          </div>
        ))}
      </section>
      <Code title={'提示词模板 · ' + promptName(run.params.prompt)} value={run.params.prompt.text} />
      {called ? (
        <Code title="展开后的 Prompt" value={run.request} />
      ) : (
        <p className="dv-note">流程尚未进入模型节点。</p>
      )}
    </>
  )
}
function Calls({ run }: { run: Run }) {
  return (
    <div className="dv-calls">
      <h3>
        <Terminal />
        模拟调用 · {run.params.model.name}
      </h3>
      <CallDetails run={run} />
    </div>
  )
}
function Compare({ run }: { run: Run }) {
  const { visible, runs, now } = useDev()
  const candidates = visible.filter(
    (r) => r.id !== run.id && r.params.agent === run.params.agent && inspect(r, now).status === '成功',
  )
  const previous = runs.find((r) => r.id === run.previous)
  if (previous && !candidates.includes(previous)) candidates.unshift(previous)
  const [selected, pick] = useState(run.previous ?? candidates[0]?.id)
  const other = candidates.find((r) => r.id === selected) ?? candidates[0]
  if (!other) return <p className="dv-muted">暂无同一 Agent 的其他记录。修改参数重新运行后，可在这里对比。</p>
  return (
    <div className="dv-compare">
      <div className="dv-line">
        <GitCompareArrows />
        <b>选择对照记录</b>
        <Select aria-label="选择对照记录" value={other.id} onChange={(e) => pick(e.target.value)}>
          {candidates.map((r) => (
            <option key={r.id} value={r.id}>
              {r.id} · {stamp(r.start)} · {r.params.model.name} · {promptName(r.params.prompt)}
            </option>
          ))}
        </Select>
      </div>
      <div className="dv-compare-grid">
        {[other, run].map((r, i) => {
          const view = inspect(r, now)
          const p = r.params
          return (
            <section key={r.id}>
              <h3>
                {i ? '本次调试' : '对照记录'}
                <Link className="dv-link" to={runUrl(r.id)}>
                  {r.id}
                  <ArrowUpRight />
                </Link>
              </h3>
              <p>
                {sectors[p.sector]} · {p.model.name} · {p.model.style} · Prompt {promptName(p.prompt)}
              </p>
              <p>
                {seconds(view.elapsed)} · {integer(view.tokens)} Token · {amount(view.cost)}
              </p>
              <details>
                <summary>
                  <ChevronDown />
                  查看 Prompt 与输入
                </summary>
                <pre>{view.requested ? r.request : '无新调用'}</pre>
              </details>
              {view.status === '成功' ? (
                r.response.map((item, index) => <Result key={index} item={item} index={index} />)
              ) : (
                <p>{view.status === '失败' ? r.error : view.status}</p>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
const tabs = [
  ['可视化预览', ScanLine],
  ['输入与 Prompt', FileText],
  ['原始 JSON', Braces],
  ['调用日志', Terminal],
  ['对比结果', GitCompareArrows],
] as const
export function Report({ run, detail = false }: { run: Run; detail?: boolean }) {
  const { now } = useDev()
  const [params] = useSearchParams()
  const [tab, choose] = useState(params.get('tab') === 'calls' ? 3 : params.get('tab') === 'compare' ? 4 : 0)
  const view = inspect(run, now)
  const ready = view.status === '成功'
  return (
    <section className="dv-panel dv-output" id="dv-output">
      <header className="dv-section">
        <div className="dv-line">
          <h2>输出结果</h2>
          {!detail && (
            <Link className="dv-link" to={runUrl(run.id)}>
              执行详情
              <ArrowUpRight />
            </Link>
          )}
        </div>
        <div className="dv-actions">
          <Link className="dv-text" to={labUrl(run.params.agent, run.id)}>
            <GitCompareArrows />
            A/B 实验
          </Link>
          <button type="button" className="dv-text" onClick={() => downloadJSON(trace(run, now), run.id)}>
            <Download />
            导出 JSON
          </button>
        </div>
      </header>
      <div className="dv-tabs">
        {tabs.map(([text, Icon], i) => (
          <button key={text} aria-pressed={i === tab} onClick={() => choose(i)}>
            <Icon />
            {text}
          </button>
        ))}
      </div>
      <div className="dv-output-body">
        {tab === 0 ? (
          ready ? (
            <>
              <div className="dv-line">
                <strong>
                  {run.response.length} 条{outputLabel(run.params.agent)}
                </strong>
                <span className="dv-muted">仅保存在调试沙盒</span>
              </div>
              {!run.response.length && (
                <p className="dv-note">
                  本次没有内容达到入选门槛。
                  <Link className="dv-link" to={nodeUrl(run, flowOf(run).nodes.length - 1)}>
                    查看评分与过滤原因
                  </Link>
                </p>
              )}
              {run.response.map((item, i) => (
                <Result key={i} item={item} index={i} run={run} />
              ))}{' '}
            </>
          ) : (
            <div className="dv-result-state">
              {view.status === '运行中' ? (
                <>
                  <LoaderCircle className="dv-spin" />
                  正在执行，完成后将显示结果
                </>
              ) : (
                <>
                  {view.status === '已暂停'
                    ? '断点已暂停，可在执行过程里检查节点并继续。'
                    : view.status === '失败'
                      ? run.error
                      : '调试已停止，未生成完整结果。'}
                  <button className="dv-link" onClick={() => choose(3)}>
                    查看调用日志
                    <ArrowRight />
                  </button>
                </>
              )}
            </div>
          )
        ) : tab === 1 ? (
          <PromptTrace run={run} />
        ) : tab === 2 ? (
          <Code title="执行记录 JSON" value={JSON.stringify(trace(run, now), null, 2)} />
        ) : tab === 3 ? (
          <Calls run={run} />
        ) : (
          <Compare run={run} />
        )}
      </div>
    </section>
  )
}
