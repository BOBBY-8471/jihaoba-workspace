import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Braces,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CodeXml,
  ListFilter,
  RotateCcw,
  Settings2,
} from 'lucide-react'
import { flowOf, inspect, materialAt, modelStep, nodeSnapshot, offset, scored } from './engine.ts'
import type { Run } from './engine.ts'
import { describe, flowUrl, related } from './workflow.ts'
import { amount, CopyValue, Dialog, integer, runUrl, seconds } from './ui.tsx'
import { useDev } from './state.tsx'
import { NodeIcon } from './Controls.tsx'

export function JsonBlock({ title, value }: { title: string; value: unknown }) {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  return (
    <div className="dv-code">
      <div>
        <b>{title}</b>
        <CopyValue value={text} />
      </div>
      <pre>{text}</pre>
    </div>
  )
}
export function Attempts({ run }: { run: Run }) {
  const { now } = useDev()
  const { calls } = inspect(run, now)
  return (
    <div className="dv-attempts">
      {calls.map((c, i) => (
        <div key={c.id}>
          <span>
            <b>第 {i + 1} 次</b>
            <small>{c.id}</small>
          </span>
          <span className={c.error ? 'dv-danger' : 'dv-good'}>{c.error || c.state}</span>
          <span>{c.ms} ms</span>
          <span>
            {integer(c.input)} → {integer(c.output)} Token
          </span>
          <b>{amount(c.cost)}</b>
        </div>
      ))}
    </div>
  )
}
export const nodeUrl = (r: Run, index: number) => runUrl(r.id) + '?node=' + index
export const replayUrl = (r: Run, index: number) =>
  '/dev/debug?from=' + encodeURIComponent(r.id) + '&resume=' + index
export function StepDialog({ run, initial, close }: { run: Run; initial: number; close: () => void }) {
  const { now } = useDev()
  const [index, select] = useState(initial)
  const [tab, choose] = useState(0)
  const view = inspect(run, now)
  const f = flowOf(run)
  const n = f.nodes[index]
  const step = view.steps[index]
  const snap = nodeSnapshot(run, index, now)
  const isModel = n.kind === 'generate'
  const last = n.kind === 'review'
  const before = run.steps[index - 1]?.keys ?? run.raw.map((_, k) => k)
  const rows = step.state === '成功' || step.state === '失败' ? before : []
  const ready = step.state === '成功'
  const failed = step.state === '失败'
  const legacy = !run.params.flow
  const canReplay =
    legacy || index === 0 || (!!run.steps[index - 1]?.keys && view.steps[index - 1].state === '成功')
  const results = last && ready ? scored(run) : []
  const callSource = step.reused && run.replay
  const summary =
    step.state === '等待'
      ? '上游节点尚未完成。'
      : step.state === '运行中'
        ? '节点正在执行。'
        : step.state === '已停止'
          ? '执行已停止，没有产生此节点的输出。'
          : null
  return (
    <Dialog title="节点检查器" close={close} wide>
      <div className="dv-node-body">
        <div className="dv-between">
          <div className="dv-line">
            <NodeIcon node={n} />
            <div>
              <small>
                {run.id} · {index + 1} / {f.nodes.length}
              </small>
              <h3>{step.name}</h3>
            </div>
          </div>
          <div className="dv-line">
            <button
              className="dv-icon"
              aria-label="上一节点"
              disabled={!index}
              onClick={() => select(index - 1)}
            >
              <ChevronLeft />
            </button>
            <button
              className="dv-icon"
              aria-label="下一节点"
              disabled={index === f.nodes.length - 1}
              onClick={() => select(index + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
        <div className="dv-waterfall">
          {view.steps.map((s, i) => (
            <button
              key={i}
              title={s.name}
              onClick={() => select(i)}
              aria-pressed={i === index}
              data-step={s.state}
            >
              <span>{s.name}</span>
              <span>
                <i
                  style={{
                    left: (100 * offset(run, i)) / (view.total || 1) + '%',
                    width: (100 * s.ms) / (view.total || 1) + '%',
                  }}
                />
              </span>
              <span>
                {s.reused
                  ? '复用'
                  : s.off
                    ? '跳过'
                    : s.state === '等待'
                      ? '等待'
                      : s.ms >= 1000
                        ? seconds(s.ms)
                        : s.ms + ' ms'}
              </span>
            </button>
          ))}
        </div>
        <div className="dv-tabs">
          {(
            [
              ['处理明细', ListFilter],
              ['输入', CodeXml],
              ['输出', Braces],
              ['参数', Settings2],
            ] as const
          ).map(([label, Icon], i) => (
            <button key={label} aria-pressed={tab === i} onClick={() => choose(i)}>
              <Icon />
              {label}
            </button>
          ))}
        </div>
        <div className="dv-node-content">
          {failed && (
            <p className="dv-alert">
              <CircleAlert />
              {run.error}
            </p>
          )}
          {callSource && (
            <p className="dv-note">
              复用自{' '}
              <Link className="dv-link" to={runUrl(callSource.id) + '?node=' + index} onClick={close}>
                {callSource.id}
              </Link>
              ，没有新增耗时或费用。
            </p>
          )}
          {legacy && (
            <p className="dv-note">
              这是旧版记录，保留了输入、提示词、最终结果和节点统计。载入原参数重新运行，即可生成逐条处理明细。
            </p>
          )}
          {tab === 3 && legacy ? (
            <JsonBlock title="原执行参数" value={run.params} />
          ) : tab === 3 ? (
            <>
              <p>{describe(n, f, run.params.agent)}</p>
              <JsonBlock
                title="节点参数"
                value={{
                  ...n,
                  ...(last
                    ? { threshold: f.threshold, weights: f.weights }
                    : isModel
                      ? {
                          model: run.params.model,
                          prompt: run.params.prompt,
                          limit: f.limit,
                          timeout: f.timeout,
                          retries: f.retries,
                          budget: f.budget,
                          fault: run.params.fault ?? 'none',
                        }
                      : {}),
                }}
              />
            </>
          ) : tab === 1 ? (
            snap?.input ? (
              <JsonBlock title="输入快照" value={snap.input} />
            ) : (
              <p>{summary || '没有保存此节点的输入。'}</p>
            )
          ) : tab === 2 ? (
            snap?.output ? (
              <JsonBlock title={isModel ? '模型原始返回' : '输出快照'} value={snap.output} />
            ) : (
              <p>{summary || '没有可用的输出。'}</p>
            )
          ) : summary ? (
            <p>{summary}</p>
          ) : (
            <>
              <div className="dv-between">
                <b>{step.detail}</b>
                <span className="dv-line">
                  {index ? view.steps[index - 1].count : run.raw.length} 条 <ArrowRight />
                  {step.count} 条
                </span>
              </div>
              {isModel && (
                <>
                  <Attempts run={run} />
                  <JsonBlock title="实际展开的提示词" value={run.request} />
                  {ready && <JsonBlock title="模拟模型返回" value={snap?.output} />}
                </>
              )}
              {legacy &&
                index === 0 &&
                ready &&
                run.raw.map((row, i) => (
                  <div key={i} className="dv-io-row">
                    <small>
                      #{i + 1} · {row.source}
                    </small>
                    <p>{row.text}</p>
                  </div>
                ))}
              {legacy &&
                last &&
                ready &&
                run.response.map((item, i) => (
                  <div key={i} className="dv-io-row">
                    <b>
                      {item.title} {item.score != null ? item.score + ' 分' : ''}
                    </b>
                    <p>{item.origin.text}</p>
                    <div>
                      {item.reasons.map((t) => (
                        <small key={t}>{t}</small>
                      ))}
                    </div>
                  </div>
                ))}
              {!legacy &&
                rows.map((k) => {
                  const drop = snap?.dropped?.find((d) => d.id === k + 1)
                  const source = materialAt(run, index - 1, k)
                  const after = materialAt(run, index, k)
                  const score = results.find((x) => x.row === k)
                  const hit = related(run.params.sector, after.text)
                  return (
                    <div className="dv-io-row" key={k}>
                      <div className="dv-between">
                        <small>
                          #{k + 1} · {source.source}
                        </small>
                        <strong className={drop || failed ? 'dv-danger' : 'dv-good'}>
                          {drop
                            ? drop.reason
                            : failed
                              ? '执行失败'
                              : step.off
                                ? '原样传递'
                                : score?.score != null
                                  ? score.score + ' 分 · 入选'
                                  : n.kind === 'relate'
                                    ? '命中词 · ' + (hit || '无')
                                    : '保留'}
                        </strong>
                      </div>
                      <p>{source.text}</p>
                      {source.text !== after.text && <p className="dv-good">→ {after.text}</p>}
                      {score && (
                        <div>
                          <b>{score.title}</b>
                          {score.reasons.map((reason) => (
                            <small key={reason}>{reason}</small>
                          ))}
                        </div>
                      )}
                    </div>
                  )
                })}
            </>
          )}
        </div>
      </div>
      <footer>
        <Link className="dv-btn" to={flowUrl(run.params.agent, n.id)}>
          <Settings2 />
          编辑工作流
        </Link>
        {canReplay && (
          <Link className="dv-btn dv-primary" to={replayUrl(run, legacy ? 0 : index)} onClick={close}>
            <RotateCcw />
            {legacy ? '载入原参数调试' : '从此节点重跑'}
          </Link>
        )}
      </footer>
    </Dialog>
  )
}
export function CallDetails({ run }: { run: Run }) {
  const { now } = useDev()
  const view = inspect(run, now)
  const m = modelStep(run)
  const model = run.params.model
  const source = run.replay?.id
  if (view.steps[m].reused && source)
    return (
      <p className="dv-note">
        复用已有模型返回，本次没有模型费用。
        <Link className="dv-link" to={runUrl(source) + '?node=' + m}>
          查看原调用
        </Link>
      </p>
    )
  if (!view.requested) return <p>尚未进入模型调用步骤。</p>
  return (
    <>
      <p>
        模型 ID　{model.code}　·　{model.style}模式　·　{seconds(view.steps[m].ms)}
      </p>
      <div className="dv-call-fees">
        <span>
          输入 {integer(view.input)} Token × ¥{model.inputRate} / 百万
        </span>
        <span>
          输出 {integer(view.output)} Token × ¥{model.outputRate} / 百万
        </span>
        <strong>预估 {amount(view.cost)}</strong>
      </div>
      <Attempts run={run} />
      <JsonBlock title="模拟请求" value={run.request} />
      {view.steps[m].state === '成功' ? (
        <JsonBlock title="模拟返回" value={run.generated ?? run.response} />
      ) : (
        <p>{view.status === '失败' ? run.error : '未获取完整返回。'}</p>
      )}
    </>
  )
}
